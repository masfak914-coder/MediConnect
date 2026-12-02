import {
  collection,
  doc,
  onSnapshot,
  runTransaction,
  serverTimestamp,
  Timestamp,
  type DocumentData,
} from 'firebase/firestore';

import { isValidScheduleDate, isValidScheduleTime } from '@/data/bookingSchedule';
import {
  getServiceBookingSessionTime,
  getServiceBookingTimestamp,
  isServiceBookingSelectionAllowed,
} from '@/data/serviceBookingSchedule';
import { firebaseAuth, firestore } from '@/firebase/config';
import { matchesSavedBooking, writeBookingNotification } from '@/services/bookingNotifications';
import { readServiceBookingSettings } from '@/services/serviceBookingSettings';
import {
  firestoreRecordError,
  firestoreReadError,
  logFirestoreReadError,
  type FirestoreFieldValidation,
  watchPatientCollection,
  type FirestoreListener,
} from '@/services/firestoreRead';
import type { HealthService, ServiceBooking, ServiceBookingSession, ServiceBookingSettings } from '@/types/models';

type ServiceBookingInput = {
  serviceId: string;
  date: string;
  session: ServiceBookingSession;
  expectedTime: string;
  requestId?: string;
};

function isoDate(value: unknown) {
  return value instanceof Timestamp ? value.toDate().toISOString() : typeof value === 'string' ? value : undefined;
}

function isValidTimezone(value: string) {
  try {
    new Intl.DateTimeFormat('en', { timeZone: value }).format(0);
    return true;
  } catch (error) {
    if (error instanceof RangeError) return false;
    throw error;
  }
}

function readServiceBooking(
  id: string,
  data: DocumentData,
  uid: string,
  reportInvalid?: (validation: FirestoreFieldValidation) => void,
): ServiceBooking | null {
  const invalid = (validation: FirestoreFieldValidation) => {
    reportInvalid?.(validation);
    return null;
  };
  if (typeof data.patientId !== 'string' || data.patientId !== uid) {
    return invalid({ field: 'patientId', expected: 'Authenticated patient UID', actual: data.patientId, reason: 'Booking owner does not match the signed-in patient.' });
  }
  if (typeof data.serviceId !== 'string') {
    return invalid({ field: 'serviceId', expected: 'String', actual: data.serviceId, reason: 'Service ID must be a string.' });
  }
  if (typeof data.serviceName !== 'string') {
    return invalid({ field: 'serviceName', expected: 'String', actual: data.serviceName, reason: 'Service name must be a string.' });
  }
  if (data.serviceCategory !== 'Lab test' && data.serviceCategory !== 'Health package') {
    return invalid({ field: 'serviceCategory', expected: 'Lab test or Health package string', actual: data.serviceCategory, reason: 'Service category is missing or unsupported.' });
  }
  if (data.session !== undefined && data.session !== 'Morning' && data.session !== 'Afternoon') {
    return invalid({ field: 'session', expected: 'Morning or Afternoon String', actual: data.session, reason: 'Booking session is unsupported.' });
  }
  if (typeof data.date !== 'string' || !isValidScheduleDate(data.date)) {
    return invalid({ field: 'date', expected: 'Valid YYYY-MM-DD String', actual: data.date, reason: 'Booking date must be a real calendar date in YYYY-MM-DD format.' });
  }
  if (typeof data.time !== 'string' || !isValidScheduleTime(data.time)) {
    return invalid({ field: 'time', expected: 'HH:mm String', actual: data.time, reason: 'Booking time must use 24-hour HH:mm format.' });
  }
  if (typeof data.timezone !== 'string' || !isValidTimezone(data.timezone)) {
    return invalid({ field: 'timezone', expected: 'Valid IANA timezone String', actual: data.timezone, reason: 'Booking timezone must be a supported IANA timezone.' });
  }
  if (typeof data.price !== 'number' || !Number.isFinite(data.price) || data.price < 0) {
    return invalid({ field: 'price', expected: 'Finite non-negative Number', actual: data.price, reason: 'Booking price must be a finite non-negative number.' });
  }
  if (data.status !== 'Requested' && data.status !== 'Cancelled') {
    return invalid({ field: 'status', expected: 'Requested or Cancelled String', actual: data.status, reason: 'Service booking status is unsupported.' });
  }
  const createdAt = isoDate(data.createdAt);
  if (!createdAt || !Number.isFinite(Date.parse(createdAt))) {
    return invalid({ field: 'createdAt', expected: 'Firestore Timestamp or valid ISO date-time String', actual: data.createdAt, reason: 'Booking creation time is missing or invalid.' });
  }
  const updatedAt = isoDate(data.updatedAt);
  if (!updatedAt || !Number.isFinite(Date.parse(updatedAt))) {
    return invalid({ field: 'updatedAt', expected: 'Firestore Timestamp or valid ISO date-time String', actual: data.updatedAt, reason: 'Booking update time is missing or invalid.' });
  }

  return {
    id,
    patientId: uid,
    serviceId: data.serviceId,
    serviceName: data.serviceName,
    serviceCategory: data.serviceCategory,
    date: data.date,
    time: data.time,
    ...(data.session === undefined ? {} : { session: data.session }),
    timezone: data.timezone,
    price: data.price,
    status: data.status,
    createdAt,
    updatedAt,
  };
}

export function watchPatientServiceBookings(uid: string): FirestoreListener<ServiceBooking[]> {
  return watchPatientCollection<ServiceBooking>(
    'serviceBookings',
    uid,
    (id, data, reportInvalid) => readServiceBooking(id, data, uid, reportInvalid),
    (left, right) => getServiceBookingTimestamp(left.date, left.time, left.timezone)
      - getServiceBookingTimestamp(right.date, right.time, right.timezone),
  );
}

export function watchPatientServiceBooking(id: string, uid: string): FirestoreListener<ServiceBooking | null> {
  return (receive, fail) => {
    if (!firestore || !firebaseAuth) {
      fail(firestoreReadError('not-configured', 'Firebase is unavailable for service bookings.'));
      return () => undefined;
    }
    const auth = firebaseAuth;
    if (!uid || auth.currentUser?.uid !== uid) {
      fail(firestoreReadError('unauthenticated', 'Sign in to load this service booking.'));
      return () => undefined;
    }
    if (id.includes('/')) {
      receive(null, false);
      return () => undefined;
    }

    return onSnapshot(doc(firestore, 'serviceBookings', id), { includeMetadataChanges: true }, (snapshot) => {
      if (auth.currentUser?.uid !== uid) return;
      const data = snapshot.exists() ? snapshot.data() : undefined;
      if (!data || data.patientId !== uid) {
        receive(null, snapshot.metadata.fromCache);
        return;
      }

      let validation: FirestoreFieldValidation | undefined;
      const booking = readServiceBooking(id, data, uid, (issue) => { validation ??= issue; });
      if (!booking && !snapshot.metadata.fromCache) {
        fail(firestoreRecordError('serviceBookings', id, validation ?? {
          field: 'record',
          expected: 'Valid service booking',
          actual: data,
          reason: 'Service booking validation failed.',
        }));
        return;
      }
      receive(booking, snapshot.metadata.fromCache);
    }, (error) => {
      if (auth.currentUser?.uid === uid) fail(error);
    });
  };
}

function activePatient() {
  if (!firestore || !firebaseAuth) throw firestoreReadError('not-configured', 'Firebase service booking is unavailable.');
  const uid = firebaseAuth.currentUser?.uid;
  if (!uid) throw firestoreReadError('unauthenticated', 'Sign in to request a service booking.');
  return { db: firestore, uid };
}

function readSettings(data: DocumentData | undefined): ServiceBookingSettings {
  if (!data) {
    const error = firestoreRecordError('bookingSettings', 'services', {
      field: 'document',
      expected: 'Existing settings document',
      actual: undefined,
      reason: 'The service booking settings document does not exist.',
    }, 'Service booking settings are unavailable.');
    logFirestoreReadError('service booking', error);
    throw error;
  }
  const result = readServiceBookingSettings(data);
  if (!result.settings) {
    const error = firestoreRecordError('bookingSettings', 'services', result.validation, 'Service booking settings are invalid.');
    logFirestoreReadError('service booking', error);
    throw error;
  }
  return result.settings;
}

function assertSelection(date: string, session: ServiceBookingSession, expectedTime: string, settings: ServiceBookingSettings) {
  if (!settings.active) throw firestoreReadError('failed-precondition', 'Service bookings are currently unavailable.');
  const time = getServiceBookingSessionTime(session, settings);
  if (!time || time !== expectedTime || !isServiceBookingSelectionAllowed(date, session, settings)) {
    throw firestoreReadError('failed-precondition', 'Choose a future date and valid time within the configured booking window.');
  }
  return time;
}

function readService(id: string, data: DocumentData | undefined): HealthService {
  if (!data || data.isActive === false) throw firestoreReadError('not-found', 'This service is no longer available.');
  if (typeof data.name !== 'string') {
    throw firestoreRecordError('healthcareServices', id, {
      field: 'name', expected: 'String', actual: data.name, reason: 'Service name must be a string.',
    }, 'The selected service has invalid details.');
  }
  if (data.category !== 'Lab test' && data.category !== 'Health package') {
    throw firestoreRecordError('healthcareServices', id, {
      field: 'category', expected: 'Lab test or Health package String', actual: data.category, reason: 'Service category is missing or unsupported.',
    }, 'The selected service has invalid details.');
  }
  if (typeof data.price !== 'number' || !Number.isFinite(data.price) || data.price < 0) {
    throw firestoreRecordError('healthcareServices', id, {
      field: 'price', expected: 'Finite non-negative Number', actual: data.price, reason: 'Service price must be a finite non-negative number.',
    }, 'The selected service has invalid details.');
  }
  return { id, name: data.name, category: data.category, price: data.price, description: typeof data.description === 'string' ? data.description : '', isActive: true };
}

export async function createServiceBooking(input: ServiceBookingInput) {
  const { db, uid } = activePatient();
  const bookingRef = input.requestId ? doc(db, 'serviceBookings', input.requestId) : doc(collection(db, 'serviceBookings'));
  const serviceRef = doc(db, 'healthcareServices', input.serviceId);
  const settingsRef = doc(db, 'bookingSettings', 'services');

  await runTransaction(db, async (transaction) => {
    const [serviceSnapshot, settingsSnapshot] = await Promise.all([
      transaction.get(serviceRef),
      transaction.get(settingsRef),
    ]);
    const settings = readSettings(settingsSnapshot.exists() ? settingsSnapshot.data() : undefined);
    const time = assertSelection(input.date, input.session, input.expectedTime, settings);
    const service = readService(input.serviceId, serviceSnapshot.exists() ? serviceSnapshot.data() : undefined);
    transaction.set(bookingRef, {
      patientId: uid,
      serviceId: service.id,
      serviceName: service.name,
      serviceCategory: service.category,
      date: input.date,
      session: input.session,
      time,
      timezone: settings.timezone,
      price: service.price,
      status: 'Requested',
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
    writeBookingNotification(transaction, db, 'service', bookingRef.id, uid, {
      name: service.name,
      date: input.date,
      time,
    });
  }).catch(async (error: unknown) => {
    if (!input.requestId || !await matchesSavedBooking(bookingRef, {
      patientId: uid,
      serviceId: input.serviceId,
      date: input.date,
      time: input.expectedTime,
      session: input.session,
      status: 'Requested',
    })) throw error;
  });

  if (firebaseAuth?.currentUser?.uid !== uid) throw firestoreReadError('unauthenticated', 'The active account changed.');
  return bookingRef.id;
}

export async function rescheduleServiceBooking(
  id: string,
  date: string,
  session: ServiceBookingSession,
  expectedTime: string,
) {
  const { db, uid } = activePatient();
  const bookingRef = doc(db, 'serviceBookings', id);
  const settingsRef = doc(db, 'bookingSettings', 'services');

  await runTransaction(db, async (transaction) => {
    const [bookingSnapshot, settingsSnapshot] = await Promise.all([
      transaction.get(bookingRef),
      transaction.get(settingsRef),
    ]);
    if (!bookingSnapshot.exists() || bookingSnapshot.data().patientId !== uid) {
      throw firestoreReadError('not-found', 'This service booking is no longer available.');
    }
    const booking = bookingSnapshot.data();
    if (booking.status !== 'Requested') {
      throw firestoreReadError('failed-precondition', 'Only requested service bookings can be rescheduled.');
    }
    const settings = readSettings(settingsSnapshot.exists() ? settingsSnapshot.data() : undefined);
    const time = assertSelection(date, session, expectedTime, settings);
    transaction.update(bookingRef, { date, session, time, timezone: settings.timezone, updatedAt: serverTimestamp() });
  });

  if (firebaseAuth?.currentUser?.uid !== uid) throw firestoreReadError('unauthenticated', 'The active account changed.');
}

export async function cancelServiceBooking(id: string) {
  const { db, uid } = activePatient();
  const bookingRef = doc(db, 'serviceBookings', id);

  await runTransaction(db, async (transaction) => {
    const bookingSnapshot = await transaction.get(bookingRef);
    if (!bookingSnapshot.exists() || bookingSnapshot.data().patientId !== uid) {
      throw firestoreReadError('not-found', 'This service booking is no longer available.');
    }
    if (bookingSnapshot.data().status !== 'Requested') {
      throw firestoreReadError('failed-precondition', 'Only requested service bookings can be cancelled.');
    }
    transaction.update(bookingRef, { status: 'Cancelled', updatedAt: serverTimestamp() });
  });

  if (firebaseAuth?.currentUser?.uid !== uid) throw firestoreReadError('unauthenticated', 'The active account changed.');
}
