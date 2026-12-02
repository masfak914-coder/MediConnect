import {
  collection,
  doc,
  getDoc,
  onSnapshot,
  runTransaction,
  serverTimestamp,
  Timestamp,
  type DocumentData,
} from 'firebase/firestore';

import { doctorAppointmentDurationMs, getAppointmentStart, getAvailableTimes, getReservationId, isValidScheduleDate, isValidScheduleTime, supportedConsultationTypes } from '@/data/bookingSchedule';
import { firebaseAuth, firestore } from '@/firebase/config';
import { matchesSavedBooking, writeBookingNotification } from '@/services/bookingNotifications';
import { readDoctorScheduleResult } from '@/services/doctorSchedules';
import {
  describeFirestoreReadError,
  firestoreRecordError,
  firestoreReadError,
  logFirestoreReadError,
  type FirestoreFieldValidation,
  watchPatientCollection,
  type FirestoreListener,
} from '@/services/firestoreRead';
import type { Appointment, ConsultationType } from '@/types/models';

function isoDate(value: unknown) {
  return value instanceof Timestamp ? value.toDate().toISOString() : typeof value === 'string' ? value : undefined;
}

function readAppointment(
  id: string,
  data: DocumentData,
  uid: string,
  reportInvalid?: (validation: FirestoreFieldValidation) => void,
): Appointment | null {
  const { doctorName, date, time, status, consultationType, fee } = data;
  const invalid = (validation: FirestoreFieldValidation) => {
    reportInvalid?.(validation);
    return null;
  };
  if (typeof doctorName !== 'string') return invalid({ field: 'doctorName', expected: 'String', actual: doctorName, reason: 'Required doctor name must be a string.' });
  if (typeof date !== 'string') return invalid({ field: 'date', expected: 'String', actual: date, reason: 'Required appointment date must be a string.' });
  if (typeof time !== 'string') return invalid({ field: 'time', expected: 'String', actual: time, reason: 'Required appointment time must be a string.' });
  if (status !== 'Confirmed' && status !== 'Cancelled' && status !== 'Completed') {
    return invalid({ field: 'status', expected: 'Confirmed, Cancelled, or Completed string', actual: status, reason: 'Appointment status is missing or unsupported.' });
  }
  if (consultationType !== 'In-person' && consultationType !== 'Online') {
    return invalid({ field: 'consultationType', expected: 'In-person or Online string', actual: consultationType, reason: 'Consultation type is missing or unsupported.' });
  }
  if (typeof fee !== 'number' || !Number.isFinite(fee)) {
    return invalid({ field: 'fee', expected: 'Finite Number', actual: fee, reason: 'Appointment fee must be a finite number.' });
  }

  const { doctorId, serviceId, resourceId, resourceType, specialty, hospital, hospitalId, slotId, reservationId, timeZone } = data;
  return {
    id,
    patientId: uid,
    doctorName,
    date,
    time,
    status,
    consultationType,
    fee,
    doctorId: typeof doctorId === 'string' ? doctorId : resourceType === 'doctor' && typeof resourceId === 'string' ? resourceId : undefined,
    serviceId: typeof serviceId === 'string' ? serviceId : resourceType === 'service' && typeof resourceId === 'string' ? resourceId : undefined,
    hospitalId: typeof hospitalId === 'string' ? hospitalId : undefined,
    slotId: typeof slotId === 'string' ? slotId : undefined,
    reservationId: typeof reservationId === 'string' ? reservationId : undefined,
    timeZone: typeof timeZone === 'string' ? timeZone : undefined,
    startsAt: data.startsAt instanceof Timestamp ? data.startsAt.toMillis() : undefined,
    endsAt: data.endsAt instanceof Timestamp ? data.endsAt.toMillis() : undefined,
    hiddenFromHistoryAt: data.hiddenFromHistoryAt instanceof Timestamp ? isoDate(data.hiddenFromHistoryAt) : undefined,
    specialty: typeof specialty === 'string' ? specialty : '',
    hospital: typeof hospital === 'string' ? hospital : '',
    createdAt: isoDate(data.createdAt) ?? '',
    updatedAt: isoDate(data.updatedAt),
    cancelledAt: isoDate(data.cancelledAt),
  };
}

export function watchPatientAppointments(uid: string) {
  return watchPatientCollection<Appointment>('appointments', uid, (id, data, reportInvalid) => readAppointment(id, data, uid, reportInvalid));
}

export function watchPatientAppointment(id: string, uid: string): FirestoreListener<Appointment | null> {
  return (receive, fail) => {
    if (!firestore || !firebaseAuth) throw firestoreReadError('not-configured', 'Firebase is unavailable.');
    const auth = firebaseAuth;
    if (auth.currentUser?.uid !== uid) throw firestoreReadError('unauthenticated', 'The active account changed.');
    if (id.includes('/')) {
      receive(null, false);
      return () => undefined;
    }
    return onSnapshot(doc(firestore, 'appointments', id), { includeMetadataChanges: true }, (snapshot) => {
      if (auth.currentUser?.uid !== uid) return;
      const data = snapshot.exists() ? snapshot.data() : undefined;
      let validation: FirestoreFieldValidation | undefined;
      const appointment = data?.patientId === uid
        ? readAppointment(id, data, uid, (issue) => { validation ??= issue; })
        : null;
      if (!snapshot.metadata.fromCache && data?.patientId === uid && !appointment) {
        fail(firestoreRecordError('appointments', id, validation ?? {
          field: 'record',
          expected: 'Valid appointment fields',
          actual: data,
          reason: 'Record validation failed without a field-specific result.',
        }, 'The appointment record is incomplete.'));
        return;
      }
      receive(appointment, snapshot.metadata.fromCache);
    }, (error) => {
      if (auth.currentUser?.uid === uid) fail(error);
    });
  };
}

export function appointmentStartsAt(appointment: Appointment) {
  const fromClinicLabels = getAppointmentStart(appointment.date, appointment.time);
  return Number.isFinite(fromClinicLabels) ? fromClinicLabels : appointment.startsAt ?? NaN;
}

export function canHideAppointmentFromHistory(appointment: Appointment, now = Date.now()) {
  if (appointment.status === 'Cancelled' || appointment.status === 'Completed') return true;
  const startsAt = appointmentStartsAt(appointment);
  const endsAt = appointment.startsAt === startsAt && appointment.endsAt !== undefined && appointment.endsAt > startsAt
    ? appointment.endsAt : startsAt + doctorAppointmentDurationMs;
  return Number.isFinite(endsAt) && endsAt <= now;
}

export type BookingInput = {
  doctorId: string;
  date: string;
  time: string;
  consultationType: ConsultationType;
  requestId?: string;
};

function activePatient() {
  if (!firestore || !firebaseAuth) throw firestoreReadError('not-configured', 'Firebase booking is unavailable.');
  const uid = firebaseAuth.currentUser?.uid;
  if (!uid) throw firestoreReadError('unauthenticated', 'Sign in to book an appointment.');
  return { db: firestore, uid };
}

export async function hideAppointmentFromHistory(id: string) {
  const { db, uid } = activePatient();
  const ref = doc(db, 'appointments', id);
  await runTransaction(db, async (transaction) => {
    const data = (await transaction.get(ref)).data();
    if (data?.patientId !== uid || firebaseAuth?.currentUser?.uid !== uid) {
      throw firestoreReadError('permission-denied', 'Only the appointment owner can hide it.');
    }
    if (data.hiddenFromHistoryAt instanceof Timestamp) return;
    const appointment = readAppointment(id, data, uid);
    if (!appointment || !canHideAppointmentFromHistory(appointment)) {
      throw firestoreReadError('failed-precondition', 'Only a past appointment can be removed from history.');
    }
    transaction.update(ref, { hiddenFromHistoryAt: serverTimestamp() });
  });
}

function invalidBookingRecord(collection: string, documentId: string, validation: FirestoreFieldValidation, message: string) {
  const error = firestoreRecordError(collection, documentId, validation, message);
  logFirestoreReadError('booking', error);
  return error;
}

function validateBookingInput(input: BookingInput) {
  if (!supportedConsultationTypes.includes(input.consultationType)) {
    throw firestoreReadError('invalid-argument', 'Choose a supported consultation type.');
  }
  if (!isValidScheduleDate(input.date) || !isValidScheduleTime(input.time)
    || getAppointmentStart(input.date, input.time) <= Date.now()) {
    throw firestoreReadError('failed-precondition', 'Choose a future date and time from the displayed schedule.');
  }
}

export async function isTimeReserved(doctorId: string, date: string, time: string) {
  const { db } = activePatient();
  const reservation = await getDoc(doc(db, 'appointmentReservations', getReservationId(doctorId, date, time)));
  return reservation.exists();
}

export async function createAppointment(input: BookingInput) {
  return saveAppointment(input);
}

export async function rescheduleAppointment(appointmentId: string, input: BookingInput) {
  return saveAppointment(input, appointmentId);
}

async function saveAppointment(input: BookingInput, existingAppointmentId?: string) {
  validateBookingInput(input);
  const { db, uid } = activePatient();
  const appointmentId = existingAppointmentId ?? input.requestId;
  const appointmentRef = appointmentId ? doc(db, 'appointments', appointmentId) : doc(collection(db, 'appointments'));
  const doctorRef = doc(db, 'doctors', input.doctorId);
  const scheduleRef = doc(db, 'doctorSchedules', input.doctorId);
  const reservationId = getReservationId(input.doctorId, input.date, input.time);
  const newReservationRef = doc(db, 'appointmentReservations', reservationId);

  await runTransaction(db, async (transaction) => {
    const appointmentSnapshot = existingAppointmentId ? await transaction.get(appointmentRef) : null;
    const doctorSnapshot = await transaction.get(doctorRef);
    if (!doctorSnapshot.exists()) throw firestoreReadError('not-found', 'This doctor is no longer available.');
    const doctor = doctorSnapshot.data();
    if (doctor.isActive === false) throw firestoreReadError('not-found', 'This doctor is no longer accepting appointments.');
    if (typeof doctor.name !== 'string') {
      throw invalidBookingRecord('doctors', input.doctorId, {
        field: 'name', expected: 'String', actual: doctor.name, reason: 'Required doctor name must be a string.',
      }, 'The doctor profile is missing booking details.');
    }
    if (typeof doctor.specialty !== 'string') {
      throw invalidBookingRecord('doctors', input.doctorId, {
        field: 'specialty', expected: 'String', actual: doctor.specialty, reason: 'Required doctor specialty must be a string.',
      }, 'The doctor profile is missing booking details.');
    }
    if (typeof doctor.hospitalId !== 'string') {
      throw invalidBookingRecord('doctors', input.doctorId, {
        field: 'hospitalId', expected: 'String', actual: doctor.hospitalId, reason: 'Required hospital ID must be a string.',
      }, 'The doctor profile is missing booking details.');
    }
    if (typeof doctor.fee !== 'number' || !Number.isFinite(doctor.fee) || doctor.fee < 0) {
      throw invalidBookingRecord('doctors', input.doctorId, {
        field: 'fee', expected: 'Finite non-negative Number', actual: doctor.fee, reason: 'Required doctor fee must be a finite non-negative number.',
      }, 'The doctor profile is missing booking details.');
    }

    const scheduleSnapshot = await transaction.get(scheduleRef);
    const scheduleResult = scheduleSnapshot.exists()
      ? readDoctorScheduleResult(input.doctorId, scheduleSnapshot.data())
      : null;
    if (scheduleResult?.validation) {
      throw invalidBookingRecord(
        'doctorSchedules',
        input.doctorId,
        scheduleResult.validation,
        'The doctor schedule document has invalid fields.',
      );
    }
    const schedule = scheduleResult?.schedule ?? null;
    if (!schedule?.active || !getAvailableTimes(schedule, input.date).includes(input.time)
      || getAppointmentStart(input.date, input.time) <= Date.now()) {
      throw firestoreReadError('failed-precondition', 'This time is no longer available in the doctor’s Firestore schedule.');
    }

    const hospitalRef = doc(db, 'hospitals', doctor.hospitalId);
    const hospitalSnapshot = await transaction.get(hospitalRef);
    const hospital = hospitalSnapshot.data();
    if (!hospitalSnapshot.exists() || !hospital || hospital.isActive === false) {
      throw firestoreReadError('failed-precondition', 'The doctor’s hospital is unavailable.');
    }
    if (typeof hospital?.name !== 'string') {
      throw invalidBookingRecord('hospitals', doctor.hospitalId, {
        field: 'name', expected: 'String', actual: hospital?.name, reason: 'Required hospital name must be a string.',
      }, 'The doctor’s hospital is unavailable.');
    }
    const hospitalName = hospital.name;

    const newReservationSnapshot = await transaction.get(newReservationRef);
    let oldReservationRef: ReturnType<typeof doc> | undefined;
    let oldReservationExists = false;
    let appointmentData: DocumentData | undefined;

    if (existingAppointmentId) {
      if (!appointmentSnapshot?.exists()) throw firestoreReadError('not-found', 'This appointment is no longer available.');
      appointmentData = appointmentSnapshot.data();
      if (appointmentData.patientId !== uid) throw firestoreReadError('not-found', 'This appointment is no longer available.');
      if (appointmentData.status !== 'Confirmed') throw firestoreReadError('failed-precondition', 'Only confirmed appointments can be rescheduled.');
      if (appointmentData.doctorId !== input.doctorId) throw firestoreReadError('invalid-argument', 'The appointment doctor cannot be changed.');

      if (typeof appointmentData.reservationId === 'string') {
        oldReservationRef = doc(db, 'appointmentReservations', appointmentData.reservationId);
        const oldReservationSnapshot = await transaction.get(oldReservationRef);
        oldReservationExists = oldReservationSnapshot.exists();
        if (oldReservationExists && oldReservationSnapshot.data()?.appointmentId !== appointmentRef.id) {
          throw firestoreReadError('failed-precondition', 'The previous reservation could not be verified.');
        }
      }

      if (reservationId === appointmentData.reservationId && newReservationSnapshot.exists()) return;
    }

    if (newReservationSnapshot.exists()) {
      throw firestoreReadError('already-exists', 'This appointment time has already been reserved. Choose another time.');
    }

    const reservationData = {
      appointmentId: appointmentRef.id,
      doctorId: input.doctorId,
      date: input.date,
      time: input.time,
      createdAt: serverTimestamp(),
    };
    transaction.set(newReservationRef, reservationData);

    if (!existingAppointmentId) {
      transaction.set(appointmentRef, {
        patientId: uid,
        doctorId: input.doctorId,
        doctorName: doctor.name,
        specialty: doctor.specialty,
        hospital: hospitalName,
        hospitalId: doctor.hospitalId,
        date: input.date,
        time: input.time,
        consultationType: input.consultationType,
        fee: doctor.fee,
        status: 'Confirmed',
        reservationId,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
      writeBookingNotification(transaction, db, 'appointment', appointmentRef.id, uid, {
        name: doctor.name,
        date: input.date,
        time: input.time,
      });
      return;
    }

    transaction.update(appointmentRef, {
      doctorName: doctor.name,
      specialty: doctor.specialty,
      hospital: hospitalName,
      hospitalId: doctor.hospitalId,
      date: input.date,
      time: input.time,
      consultationType: input.consultationType,
      fee: doctor.fee,
      reservationId,
      updatedAt: serverTimestamp(),
    });

    if (oldReservationRef && oldReservationExists) transaction.delete(oldReservationRef);
  }).catch(async (error: unknown) => {
    // A retry can follow a successful commit whose acknowledgement was lost.
    if (existingAppointmentId || !input.requestId || !await matchesSavedBooking(appointmentRef, {
      patientId: uid,
      doctorId: input.doctorId,
      date: input.date,
      time: input.time,
      consultationType: input.consultationType,
      status: 'Confirmed',
    })) throw error;
  });

  if (firebaseAuth?.currentUser?.uid !== uid) throw firestoreReadError('unauthenticated', 'The active account changed.');
  return appointmentRef.id;
}

export async function cancelAppointment(appointmentId: string) {
  const { db, uid } = activePatient();
  const appointmentRef = doc(db, 'appointments', appointmentId);

  await runTransaction(db, async (transaction) => {
    const appointmentSnapshot = await transaction.get(appointmentRef);
    if (!appointmentSnapshot.exists() || appointmentSnapshot.data().patientId !== uid) {
      throw firestoreReadError('not-found', 'This appointment is no longer available.');
    }
    const appointment = appointmentSnapshot.data();
    if (appointment.status === 'Cancelled') return;
    if (appointment.status !== 'Confirmed') throw firestoreReadError('failed-precondition', 'Only confirmed appointments can be cancelled.');

    const reservationRef = typeof appointment.reservationId === 'string'
      ? doc(db, 'appointmentReservations', appointment.reservationId)
      : undefined;
    const reservationSnapshot = reservationRef ? await transaction.get(reservationRef) : undefined;
    if (reservationSnapshot?.exists() && reservationSnapshot.data().appointmentId !== appointmentRef.id) {
      throw firestoreReadError('failed-precondition', 'The appointment reservation could not be verified.');
    }

    transaction.update(appointmentRef, {
      status: 'Cancelled',
      updatedAt: serverTimestamp(),
      cancelledAt: serverTimestamp(),
    });
    if (reservationRef && reservationSnapshot?.exists()) transaction.delete(reservationRef);
  });

  if (firebaseAuth?.currentUser?.uid !== uid) throw firestoreReadError('unauthenticated', 'The active account changed.');
}

export function describeBookingFailure(error: unknown) {
  const { code, feedback } = describeFirestoreReadError(error);
  switch (code) {
    case 'failed-precondition':
      return error instanceof Error ? error.message : 'Choose a future time and try again.';
    case 'already-exists':
      return error instanceof Error ? error.message : 'This appointment time has already been reserved. Choose another time.';
    case 'aborted':
      return 'The schedule changed during your request. Try again.';
    case 'invalid-argument':
      return error instanceof Error ? error.message : 'The booking details could not be accepted.';
    case 'not-found':
      return error instanceof Error ? error.message : 'This doctor or appointment is no longer available.';
    case 'permission-denied':
      return 'Firestore rules denied this booking change. Confirm that the signed-in patient owns the appointment.';
    case 'unavailable':
    case 'deadline-exceeded':
      return 'Firestore could not confirm the change. Check My Appointments before trying again.';
    default:
      return feedback;
  }
}
