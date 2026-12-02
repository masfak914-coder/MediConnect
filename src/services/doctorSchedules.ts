import { doc, onSnapshot, type DocumentData } from 'firebase/firestore';

import { isValidScheduleDate, isValidScheduleTime } from '@/data/bookingSchedule';
import { firebaseAuth, firestore } from '@/firebase/config';
import {
  firestoreRecordError,
  firestoreReadError,
  type FirestoreFieldValidation,
  type FirestoreListener,
} from '@/services/firestoreRead';
import type { DoctorSchedule } from '@/types/models';

type DoctorScheduleReadResult =
  | { schedule: DoctorSchedule; validation?: never }
  | { schedule: null; validation: FirestoreFieldValidation };

export function readDoctorScheduleResult(doctorId: string, data: DocumentData): DoctorScheduleReadResult {
  const invalid = (validation: FirestoreFieldValidation): DoctorScheduleReadResult => ({ schedule: null, validation });
  if (typeof data.doctorId !== 'string' || data.doctorId !== doctorId) {
    return invalid({
      field: 'doctorId',
      expected: `String matching document ID "${doctorId}"`,
      actual: data.doctorId,
      reason: 'The doctorId field must match the doctorSchedules document ID.',
    });
  }
  if (typeof data.active !== 'boolean') {
    return invalid({ field: 'active', expected: 'Boolean', actual: data.active, reason: 'The active field must be a boolean.' });
  }
  if (!data.schedule || typeof data.schedule !== 'object' || Array.isArray(data.schedule)) {
    return invalid({ field: 'schedule', expected: 'Map of date keys to arrays of time strings', actual: data.schedule, reason: 'The schedule field must be a map.' });
  }

  const schedule: Record<string, string[]> = {};
  for (const [date, times] of Object.entries(data.schedule)) {
    if (!isValidScheduleDate(date)) {
      return invalid({ field: `schedule.${date}`, expected: 'Date key in YYYY-MM-DD format', actual: date, reason: 'The schedule map key is not a valid calendar date.' });
    }
    if (!Array.isArray(times)) {
      return invalid({ field: `schedule.${date}`, expected: 'Array of strings', actual: times, reason: 'Each schedule date must contain an array of times.' });
    }
    const invalidTimeIndex = times.findIndex((time) => typeof time !== 'string' || !isValidScheduleTime(time));
    if (invalidTimeIndex !== -1) {
      return invalid({
        field: `schedule.${date}[${invalidTimeIndex}]`,
        expected: 'String formatted as a valid 24-hour time (HH:mm)',
        actual: times[invalidTimeIndex],
        reason: 'Every array item must be a valid time string.',
      });
    }
    if (new Set(times).size !== times.length) {
      return invalid({ field: `schedule.${date}`, expected: 'Array of unique time strings', actual: times, reason: 'A date cannot contain duplicate appointment times.' });
    }
    schedule[date] = [...times];
  }

  return { schedule: { doctorId, active: data.active, schedule } };
}

export function readDoctorSchedule(doctorId: string, data: DocumentData): DoctorSchedule | null {
  return readDoctorScheduleResult(doctorId, data).schedule;
}

export function watchDoctorSchedule(doctorId: string): FirestoreListener<DoctorSchedule | null> {
  return (receive, fail) => {
    if (!firestore || !firebaseAuth) {
      fail(firestoreReadError('not-configured', 'Firebase is unavailable for doctor schedules.'));
      return () => undefined;
    }
    const auth = firebaseAuth;
    if (!auth.currentUser) {
      fail(firestoreReadError('unauthenticated', 'Sign in to view doctor availability.'));
      return () => undefined;
    }

    return onSnapshot(doc(firestore, 'doctorSchedules', doctorId), { includeMetadataChanges: true }, (snapshot) => {
      if (!auth.currentUser) return;
      if (!snapshot.exists()) {
        receive(null, snapshot.metadata.fromCache);
        return;
      }
      const { schedule, validation } = readDoctorScheduleResult(doctorId, snapshot.data());
      if (!schedule) {
        fail(firestoreRecordError('doctorSchedules', doctorId, validation, 'The doctor schedule document has invalid fields.'));
        return;
      }
      receive(schedule, snapshot.metadata.fromCache);
    }, (error) => {
      if (auth.currentUser) fail(error);
    });
  };
}
