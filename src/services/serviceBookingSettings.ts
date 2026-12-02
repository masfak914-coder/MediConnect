import { doc, onSnapshot, type DocumentData } from 'firebase/firestore';

import { isValidScheduleTime } from '@/data/bookingSchedule';
import { firebaseAuth, firestore } from '@/firebase/config';
import {
  firestoreRecordError,
  firestoreReadError,
  type FirestoreFieldValidation,
  type FirestoreListener,
} from '@/services/firestoreRead';
import type { ServiceBookingSettings } from '@/types/models';

export type ServiceBookingSettingsReadResult =
  | { settings: ServiceBookingSettings; validation?: never }
  | { settings: null; validation: FirestoreFieldValidation };

export function readServiceBookingSettings(data: DocumentData): ServiceBookingSettingsReadResult {
  const invalid = (validation: FirestoreFieldValidation): ServiceBookingSettingsReadResult => ({ settings: null, validation });
  if (typeof data.bookingWindowDays !== 'number' || !Number.isSafeInteger(data.bookingWindowDays) || data.bookingWindowDays < 1) {
    return invalid({
      field: 'bookingWindowDays',
      expected: 'Positive integer Number',
      actual: data.bookingWindowDays,
      reason: 'The booking window must be a positive whole number of days.',
    });
  }
  if (typeof data.timezone !== 'string' || !isValidTimezone(data.timezone)) {
    return invalid({ field: 'timezone', expected: 'Valid IANA timezone String', actual: data.timezone, reason: 'The timezone must be a supported IANA timezone.' });
  }
  if (typeof data.active !== 'boolean') {
    return invalid({ field: 'active', expected: 'Boolean', actual: data.active, reason: 'The active setting must be a boolean.' });
  }
  if (typeof data.morningTime !== 'string' || !isValidScheduleTime(data.morningTime)) {
    return invalid({ field: 'morningTime', expected: 'Valid 24-hour HH:mm String', actual: data.morningTime, reason: 'The morning time must use valid 24-hour HH:mm format.' });
  }
  if (typeof data.afternoonTime !== 'string' || !isValidScheduleTime(data.afternoonTime)) {
    return invalid({ field: 'afternoonTime', expected: 'Valid 24-hour HH:mm String', actual: data.afternoonTime, reason: 'The afternoon time must use valid 24-hour HH:mm format.' });
  }
  if (data.morningTime === data.afternoonTime) {
    return invalid({ field: 'afternoonTime', expected: 'A different time from morningTime', actual: data.afternoonTime, reason: 'Morning and afternoon session times must be different.' });
  }

  return {
    settings: {
      bookingWindowDays: data.bookingWindowDays,
      timezone: data.timezone,
      active: data.active,
      morningTime: data.morningTime,
      afternoonTime: data.afternoonTime,
    },
  };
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

export function watchServiceBookingSettings(): FirestoreListener<ServiceBookingSettings> {
  return (receive, fail) => {
    if (!firestore || !firebaseAuth) {
      fail(firestoreReadError('not-configured', 'Firebase is unavailable for service booking settings.'));
      return () => undefined;
    }
    const auth = firebaseAuth;
    if (!auth.currentUser) {
      fail(firestoreReadError('unauthenticated', 'Sign in to load service booking settings.'));
      return () => undefined;
    }

    return onSnapshot(doc(firestore, 'bookingSettings', 'services'), { includeMetadataChanges: true }, (snapshot) => {
      if (!auth.currentUser) return;
      if (!snapshot.exists()) {
        fail(firestoreRecordError('bookingSettings', 'services', {
          field: 'document',
          expected: 'Existing settings document',
          actual: undefined,
          reason: 'The required service booking settings document does not exist.',
        }, 'Service booking settings are unavailable.'));
        return;
      }

      const { settings, validation } = readServiceBookingSettings(snapshot.data());
      if (!settings) {
        fail(firestoreRecordError('bookingSettings', 'services', validation, 'Service booking settings are invalid.'));
        return;
      }
      receive(settings, snapshot.metadata.fromCache);
    }, (error) => {
      if (auth.currentUser) fail(error);
    });
  };
}
