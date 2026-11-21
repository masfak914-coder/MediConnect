import { initializeApp } from 'firebase-admin/app';
import { FieldValue, getFirestore } from 'firebase-admin/firestore';
import { HttpsError, onCall } from 'firebase-functions/v2/https';

initializeApp();
const db = getFirestore();

type ConsultationType = 'In-person' | 'Online';

function requirePatient(uid: string | undefined) {
  if (!uid) throw new HttpsError('unauthenticated', 'Sign in to manage appointments.');
  return uid;
}

function validateSchedule(date: unknown, time: unknown): { date: string; time: string } {
  if (
    typeof date !== 'string'
    || !/^\d{4}-\d{2}-\d{2}$/.test(date)
    || typeof time !== 'string'
    || !/^(0[1-9]|1[0-2]):[0-5]\d (AM|PM)$/.test(time)
  ) {
    throw new HttpsError('invalid-argument', 'Choose a valid available date and time.');
  }
  const parsed = new Date(`${date}T12:00:00Z`);
  const today = new Date();
  today.setUTCHours(0, 0, 0, 0);
  if (
    Number.isNaN(parsed.getTime())
    || parsed.toISOString().slice(0, 10) !== date
    || parsed <= today
  ) {
    throw new HttpsError('invalid-argument', 'Appointments must be scheduled for a future date.');
  }
  return { date, time };
}

function slotDocument(resourceType: 'doctor' | 'service', resourceId: string, date: string, time: string) {
  const safeTime = time.replace(':', '').replace(' ', '').toLowerCase();
  return db.collection('appointmentSlots').doc(`${resourceType}_${resourceId}_${date}_${safeTime}`);
}

function isResourceType(value: unknown): value is 'doctor' | 'service' {
  return value === 'doctor' || value === 'service';
}

export const createAppointment = onCall(async (request) => {
  const patientId = requirePatient(request.auth?.uid);
  if (typeof request.data !== 'object' || request.data === null || Array.isArray(request.data)) {
    throw new HttpsError('invalid-argument', 'Provide appointment details.');
  }
  const input = request.data as {
    doctorId?: unknown;
    serviceId?: unknown;
    date?: unknown;
    time?: unknown;
    consultationType?: unknown;
  };
  const { date, time } = validateSchedule(input.date, input.time);
  if (input.consultationType !== 'In-person' && input.consultationType !== 'Online') {
    throw new HttpsError('invalid-argument', 'Choose a consultation type.');
  }
  const isDoctor = typeof input.doctorId === 'string';
  const resourceId = isDoctor ? input.doctorId as string : input.serviceId;
  if (!resourceId || typeof resourceId !== 'string' || (isDoctor && input.serviceId)) {
    throw new HttpsError('invalid-argument', 'Choose one doctor or healthcare service.');
  }
  const resourceType = isDoctor ? 'doctor' : 'service';
  const resourceRef = db.collection(isDoctor ? 'doctors' : 'healthServices').doc(resourceId);
  const slotRef = slotDocument(resourceType, resourceId, date, time);
  const appointmentRef = db.collection('appointments').doc();

  await db.runTransaction(async (transaction) => {
    const [resource, slot] = await Promise.all([
      transaction.get(resourceRef),
      transaction.get(slotRef),
    ]);
    if (!resource.exists) throw new HttpsError('not-found', 'The selected provider is unavailable.');
    const remaining = slot.data()?.remaining;
    if (
      !slot.exists
      || slot.data()?.active !== true
      || typeof remaining !== 'number'
      || !Number.isInteger(remaining)
      || remaining < 1
    ) {
      throw new HttpsError('failed-precondition', 'That appointment slot is no longer available.');
    }
    const data = resource.data() ?? {};
    transaction.update(slotRef, { remaining: FieldValue.increment(-1) });
    transaction.create(appointmentRef, {
      patientId,
      resourceType,
      resourceId,
      doctorId: isDoctor ? resourceId : null,
      serviceId: isDoctor ? null : resourceId,
      doctorName: String(data.name ?? 'Healthcare service'),
      specialty: String(data.specialty ?? data.category ?? 'Healthcare service'),
      hospital: String(data.hospital ?? 'Selected healthcare provider'),
      fee: Number(data.fee ?? data.price ?? 0),
      date,
      time,
      consultationType: input.consultationType as ConsultationType,
      status: 'Confirmed',
      createdAt: new Date().toISOString(),
    });
  });
  return { appointmentId: appointmentRef.id };
});

export const changeAppointment = onCall(async (request) => {
  const patientId = requirePatient(request.auth?.uid);
  if (typeof request.data !== 'object' || request.data === null || Array.isArray(request.data)) {
    throw new HttpsError('invalid-argument', 'Provide appointment details.');
  }
  const input = request.data as {
    appointmentId?: unknown;
    operation?: unknown;
    schedule?: { date?: unknown; time?: unknown };
  };
  if (typeof input.appointmentId !== 'string') {
    throw new HttpsError('invalid-argument', 'Choose an appointment.');
  }
  if (input.operation !== 'cancel' && input.operation !== 'reschedule') {
    throw new HttpsError('invalid-argument', 'Choose a valid appointment action.');
  }
  const appointmentRef = db.collection('appointments').doc(input.appointmentId);

  await db.runTransaction(async (transaction) => {
    const appointment = await transaction.get(appointmentRef);
    if (!appointment.exists || appointment.data()?.patientId !== patientId) {
      throw new HttpsError('not-found', 'This appointment was not found in your account.');
    }
    const data = appointment.data()!;
    if (data.status !== 'Confirmed') {
      throw new HttpsError('failed-precondition', 'Only confirmed appointments can be changed.');
    }
    if (input.operation === 'cancel') {
      if (isResourceType(data.resourceType) && typeof data.resourceId === 'string') {
        const oldSlot = slotDocument(data.resourceType, data.resourceId, data.date, data.time);
        const oldSlotSnapshot = await transaction.get(oldSlot);
        if (oldSlotSnapshot.exists) transaction.update(oldSlot, { remaining: FieldValue.increment(1) });
      }
      transaction.update(appointmentRef, { status: 'Cancelled' });
      return;
    }

    const { date, time } = validateSchedule(input.schedule?.date, input.schedule?.time);
    if (!isResourceType(data.resourceType) || typeof data.resourceId !== 'string') {
      throw new HttpsError('failed-precondition', 'This appointment cannot be rescheduled.');
    }
    const oldSlot = slotDocument(data.resourceType, data.resourceId, data.date, data.time);
    const newSlot = slotDocument(data.resourceType, data.resourceId, date, time);
    const oldSlotSnapshot = await transaction.get(oldSlot);
    if (oldSlot.path !== newSlot.path) {
      const newSlotSnapshot = await transaction.get(newSlot);
      if (!newSlotSnapshot.exists || newSlotSnapshot.data()?.active !== true || (newSlotSnapshot.data()?.remaining ?? 0) < 1) {
        throw new HttpsError('failed-precondition', 'That appointment slot is no longer available.');
      }
      transaction.update(newSlot, { remaining: FieldValue.increment(-1) });
      if (oldSlotSnapshot.exists) transaction.update(oldSlot, { remaining: FieldValue.increment(1) });
    }
    transaction.update(appointmentRef, { date, time });
  });
  return { success: true };
});
