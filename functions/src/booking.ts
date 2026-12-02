import { createHash } from 'node:crypto';

import { FieldValue, Timestamp, type DocumentData, type Firestore, type Transaction } from 'firebase-admin/firestore';
import { HttpsError } from 'firebase-functions/v2/https';

const clinicZone = 'Asia/Colombo';
const dayMs = 86_400_000;
const availabilityDays = 60;
const clinicDate = new Intl.DateTimeFormat('en-CA', {
  timeZone: clinicZone, year: 'numeric', month: '2-digit', day: '2-digit',
});
const clinicTime = new Intl.DateTimeFormat('en-US', {
  timeZone: clinicZone, hour: '2-digit', minute: '2-digit', hour12: true,
});

type Consultation = 'In-person' | 'Online';

function isConsultation(value: unknown): value is Consultation {
  return value === 'In-person' || value === 'Online';
}

function isId(value: unknown): value is string {
  return typeof value === 'string' && /^[a-zA-Z0-9_-]{1,128}$/.test(value) && !/^__.*__$/.test(value);
}

function id(value: unknown, label: string) {
  if (!isId(value)) throw new HttpsError('invalid-argument', `Choose a valid ${label}.`);
  return value;
}

function input(data: unknown, keys: string[]) {
  if (!data || typeof data !== 'object' || Array.isArray(data) || Object.keys(data).some((key) => !keys.includes(key))) {
    throw new HttpsError('invalid-argument', 'Invalid appointment details.');
  }
  return data as Record<string, unknown>;
}

function hash(...values: string[]) {
  return createHash('sha256').update(JSON.stringify(values)).digest('hex');
}

function dateAndTime(startsAt: Timestamp) {
  const day = startsAt.toDate();
  const part = (name: string) => clinicDate.formatToParts(day).find((item) => item.type === name)?.value;
  return {
    date: `${part('year')}-${part('month')}-${part('day')}`,
    time: clinicTime.format(day).replace(/\s+/g, ' '),
    timeZone: clinicZone,
  };
}

function legacyStart(data: DocumentData) {
  if (typeof data.date !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(data.date) || typeof data.time !== 'string') return NaN;
  const time = /^(0?[1-9]|1[0-2]):([0-5]\d) (AM|PM)$/.exec(data.time);
  const day = new Date(`${data.date}T12:00:00Z`);
  if (!time || !Number.isFinite(day.getTime()) || day.toISOString().slice(0, 10) !== data.date) return NaN;
  const hour = (Number(time[1]) % 12) + (time[3] === 'PM' ? 12 : 0);
  return Date.parse(`${data.date}T${String(hour).padStart(2, '0')}:${time[2]}:00+05:30`);
}

function readSlot(data: DocumentData | undefined, doctorId: string) {
  if (!data || data.doctorId !== doctorId
    || !(data.startsAt instanceof Timestamp) || !(data.endsAt instanceof Timestamp)
    || data.endsAt.toMillis() <= data.startsAt.toMillis()
    || !Number.isSafeInteger(data.capacity) || data.capacity < 1
    || !Number.isSafeInteger(data.remaining) || data.remaining < 0 || data.remaining > data.capacity
    || !Array.isArray(data.consultationTypes) || !data.consultationTypes.length
    || !data.consultationTypes.every(isConsultation)) return null;

  return {
    startsAt: data.startsAt as Timestamp,
    endsAt: data.endsAt as Timestamp,
    consultationTypes: [...new Set<Consultation>(data.consultationTypes)],
    active: data.active === true,
    capacity: data.capacity as number,
    remaining: data.remaining as number,
  };
}

function availableSlot(data: DocumentData | undefined, doctorId: string, now: number, consultation?: Consultation) {
  const slot = readSlot(data, doctorId);
  if (!slot?.active || slot.remaining === 0 || slot.startsAt.toMillis() <= now
    || (consultation && !slot.consultationTypes.includes(consultation))) return null;
  return slot;
}

function requireActiveDoctor(data: DocumentData | undefined) {
  if (!data) throw new HttpsError('not-found', 'Doctor not found.', { reason: 'doctor-not-found' });
  if (data.isActive === false) throw new HttpsError('not-found', 'This doctor is inactive.', { reason: 'doctor-inactive' });
  const { name, specialty, hospitalId, fee } = data;
  if (typeof name !== 'string' || !name.trim() || typeof specialty !== 'string' || !specialty.trim()
    || !isId(hospitalId) || typeof fee !== 'number' || !Number.isFinite(fee) || fee < 0) {
    throw new HttpsError('failed-precondition', 'This doctor’s booking details are incomplete.');
  }
  return { name, specialty, hospitalId, fee };
}

function requirePatient(uid: string | undefined) {
  if (!uid) throw new HttpsError('unauthenticated', 'Sign in to manage appointments.');
  return uid;
}

async function runTransaction<T>(db: Firestore, update: (transaction: Transaction) => Promise<T>) {
  try {
    return await db.runTransaction(update);
  } catch (error) {
    if (error instanceof HttpsError) throw error;
    const code = typeof error === 'object' && error && 'code' in error ? error.code : undefined;
    if (code === 10) throw new HttpsError('aborted', 'The schedule changed. Try again.');
    if (code === 14) throw new HttpsError('unavailable', 'The booking service is temporarily unavailable. Try again.');
    if (code === 4) throw new HttpsError('deadline-exceeded', 'The booking request timed out. Retry to check its result.');
    throw error;
  }
}

function availabilityError(error: unknown): never {
  if (typeof error === 'object' && error && 'code' in error) {
    if (error.code === 7) throw new HttpsError('permission-denied', 'Firebase denied access to doctor availability.');
    if (error.code === 9) throw new HttpsError('failed-precondition', 'The doctor availability index is missing or still building.');
    if (error.code === 14) throw new HttpsError('unavailable', 'Doctor availability is temporarily unavailable.');
    if (error.code === 4) throw new HttpsError('deadline-exceeded', 'Doctor availability timed out.');
  }
  throw error;
}

export function appointmentHandlers(db: Firestore, now = Date.now) {
  const operations = db.collection('appointmentOperations');
  const appointments = db.collection('appointments');
  const slots = db.collection('doctorSlots');
  const doctors = db.collection('doctors');

  function operationRef(patientId: string, requestId: unknown) {
    return operations.doc(hash(patientId, id(requestId, 'booking request')));
  }

  async function runOperation(patientId: string, requestId: unknown, fingerprint: string, apply: (
    transaction: Transaction, operationId: string,
  ) => Promise<string>) {
    const operation = operationRef(patientId, requestId);
    return runTransaction(db, async (transaction) => {
      const previous = (await transaction.get(operation)).data();
      if (previous) {
        if (previous.fingerprint !== fingerprint) throw new HttpsError('invalid-argument', 'Use a new request for different booking details.');
        return { appointmentId: previous.appointmentId as string };
      }
      const appointmentId = await apply(transaction, operation.id);
      transaction.create(operation, { fingerprint, appointmentId, createdAt: FieldValue.serverTimestamp() });
      return { appointmentId };
    });
  }

  function notice(transaction: Transaction, operationId: string, patientId: string, appointmentId: string,
    event: 'confirmed' | 'rescheduled' | 'cancelled', doctorName: string, date: string, time: string) {
    const title = event === 'confirmed' ? 'Booking confirmed' : event === 'rescheduled' ? 'Appointment rescheduled' : 'Appointment cancelled';
    transaction.create(db.collection('notifications').doc(operationId), {
      patientId, appointmentId, title, message: `${doctorName} · ${date} at ${time} (Sri Lanka time)`,
      icon: 'calendar-check', isRead: false, createdAt: FieldValue.serverTimestamp(),
    });
  }

  async function listDoctorAvailability(uid: string | undefined, data: unknown) {
    requirePatient(uid);
    const doctorId = id(input(data, ['doctorId']).doctorId, 'doctor');
    requireActiveDoctor((await doctors.doc(doctorId).get().catch(availabilityError)).data());
    const from = now();
    const candidates = await slots.where('doctorId', '==', doctorId)
      .where('startsAt', '>', Timestamp.fromMillis(from))
      .where('startsAt', '<=', Timestamp.fromMillis(from + availabilityDays * dayMs))
      .orderBy('startsAt').get().catch(availabilityError);
    const asOf = now();
    return { slots: candidates.docs.flatMap((document) => {
      const slot = availableSlot(document.data(), doctorId, asOf);
      return slot ? [{
        id: document.id, ...dateAndTime(slot.startsAt), startsAt: slot.startsAt.toMillis(),
        endsAt: slot.endsAt.toMillis(), consultationTypes: slot.consultationTypes,
      }] : [];
    }) };
  }

  async function createAppointment(uid: string | undefined, data: unknown) {
    const patientId = requirePatient(uid);
    const request = input(data, ['doctorId', 'slotId', 'consultationType', 'requestId']);
    const doctorId = id(request.doctorId, 'doctor');
    const slotId = id(request.slotId, 'appointment time');
    const consultationType = request.consultationType;
    if (!isConsultation(consultationType)) throw new HttpsError('invalid-argument', 'Choose a consultation type.');

    const appointment = appointments.doc();
    const slotRef = slots.doc(slotId);
    const reservation = slotRef.collection('reservations').doc(hash(patientId));
    return runOperation(patientId, request.requestId, hash('create', doctorId, slotId, consultationType), async (tx, operationId) => {
      const [doctorDoc, slotDoc, reservationDoc] = await Promise.all([
        tx.get(doctors.doc(doctorId)), tx.get(slotRef), tx.get(reservation),
      ]);
      if (reservationDoc.exists) throw new HttpsError('already-exists', 'You already have a booking for this time.');
      const doctor = requireActiveDoctor(doctorDoc.data());
      const slot = availableSlot(slotDoc.data(), doctorId, now(), consultationType);
      if (!slot) throw new HttpsError('failed-precondition', 'This appointment time is no longer available.');
      const hospital = (await tx.get(db.collection('hospitals').doc(doctor.hospitalId))).data();
      if (!hospital || hospital.isActive === false || typeof hospital.name !== 'string' || !hospital.name.trim()) {
        throw new HttpsError('failed-precondition', 'The doctor’s hospital is unavailable.');
      }
      if (slot.startsAt.toMillis() <= now()) throw new HttpsError('failed-precondition', 'This appointment time has already started.');
      const schedule = dateAndTime(slot.startsAt);
      tx.update(slotRef, { remaining: slot.remaining - 1 });
      tx.create(reservation, { appointmentId: appointment.id });
      tx.create(appointment, {
        patientId, doctorId, resourceType: 'doctor', resourceId: doctorId, doctorName: doctor.name,
        specialty: doctor.specialty, hospitalId: doctor.hospitalId, hospital: hospital.name, fee: doctor.fee,
        startsAt: slot.startsAt, endsAt: slot.endsAt, slotId, ...schedule, consultationType, status: 'Confirmed',
        createdAt: FieldValue.serverTimestamp(), updatedAt: FieldValue.serverTimestamp(),
      });
      notice(tx, operationId, patientId, appointment.id, 'confirmed', doctor.name, schedule.date, schedule.time);
      return appointment.id;
    });
  }

  async function changeAppointment(uid: string | undefined, data: unknown) {
    const patientId = requirePatient(uid);
    const request = input(data, ['appointmentId', 'operation', 'slotId', 'requestId', 'expectedStartsAt']);
    const appointmentId = id(request.appointmentId, 'appointment');
    const operation = request.operation;
    if (operation !== 'reschedule' && operation !== 'cancel') throw new HttpsError('invalid-argument', 'Choose an appointment action.');
    if (operation === 'cancel' && (request.slotId !== undefined || request.expectedStartsAt !== undefined)) {
      throw new HttpsError('invalid-argument', 'Cancellation does not take an appointment time.');
    }
    const nextSlotId = operation === 'reschedule' ? id(request.slotId, 'appointment time') : undefined;
    const expectedStartsAt = request.expectedStartsAt;
    if (nextSlotId && (typeof expectedStartsAt !== 'number' || !Number.isSafeInteger(expectedStartsAt))) {
      throw new HttpsError('invalid-argument', 'Refresh the current appointment before rescheduling.');
    }
    const appointmentRef = appointments.doc(appointmentId);
    const fingerprint = hash(operation, appointmentId, nextSlotId ?? '', String(expectedStartsAt ?? ''));
    return runOperation(patientId, request.requestId, fingerprint, async (tx, operationId) => {
      const appointment = (await tx.get(appointmentRef)).data();
      if (!appointment || appointment.patientId !== patientId) throw new HttpsError('not-found', 'This appointment was not found in your account.');
      if (operation === 'cancel' && appointment.status === 'Cancelled') return appointmentId;
      const startsAt = appointment.startsAt instanceof Timestamp ? appointment.startsAt.toMillis() : legacyStart(appointment);
      if (appointment.status !== 'Confirmed' || !(startsAt > now())) {
        throw new HttpsError('failed-precondition', 'Only confirmed appointments that have yet to start can be changed.');
      }
      const doctorId = isId(appointment.doctorId) ? appointment.doctorId
        : appointment.resourceType === 'doctor' && isId(appointment.resourceId) ? appointment.resourceId : undefined;

      if (nextSlotId && !doctorId) throw new HttpsError('failed-precondition', 'Only doctor appointments can be rescheduled.');
      if (nextSlotId && (nextSlotId === appointment.slotId || startsAt !== expectedStartsAt)) {
        throw new HttpsError('failed-precondition', 'Choose a different time from the current appointment.');
      }

      const release = await prepareRelease(tx, appointment, appointmentId, patientId, doctorId);
      let next;
      if (nextSlotId && doctorId) {
        const slotRef = slots.doc(nextSlotId);
        const reservation = slotRef.collection('reservations').doc(hash(patientId));
        const [slotDoc, reservationDoc, doctorDoc] = await Promise.all([
          tx.get(slotRef), tx.get(reservation), tx.get(doctors.doc(doctorId)),
        ]);
        requireActiveDoctor(doctorDoc.data());
        if (reservationDoc.exists) throw new HttpsError('already-exists', 'You already have a booking for this time.');
        const consultation = appointment.consultationType;
        const slot = isConsultation(consultation) ? availableSlot(slotDoc.data(), doctorId, now(), consultation) : null;
        if (!slot || slot.startsAt.toMillis() === startsAt) throw new HttpsError('failed-precondition', 'Choose a different available time.');
        next = { slotRef, reservation, slot, schedule: dateAndTime(slot.startsAt) };
      }

      if (!(startsAt > now())) throw new HttpsError('failed-precondition', 'This appointment has already started.');
      release();
      const updatedAt = FieldValue.serverTimestamp();
      if (next) {
        tx.update(next.slotRef, { remaining: next.slot.remaining - 1 });
        tx.create(next.reservation, { appointmentId });
        tx.update(appointmentRef, {
          doctorId, ...next.schedule, slotId: nextSlotId,
          startsAt: next.slot.startsAt, endsAt: next.slot.endsAt, updatedAt,
        });
        notice(tx, operationId, patientId, appointmentId, 'rescheduled', appointment.doctorName, next.schedule.date, next.schedule.time);
      } else {
        tx.update(appointmentRef, { status: 'Cancelled', cancelledAt: updatedAt, updatedAt });
        notice(tx, operationId, patientId, appointmentId, 'cancelled', appointment.doctorName, appointment.date, appointment.time);
      }
      return appointmentId;
    });
  }

  async function prepareRelease(tx: Transaction, appointment: DocumentData, appointmentId: string, patientId: string, doctorId?: string) {
    if (isId(appointment.slotId) && doctorId) {
      const slotRef = slots.doc(appointment.slotId);
      const reservation = slotRef.collection('reservations').doc(hash(patientId));
      const [slotDoc, reservationDoc] = await Promise.all([tx.get(slotRef), tx.get(reservation)]);
      const slot = readSlot(slotDoc.data(), doctorId);
      if (!slot || slot.remaining >= slot.capacity || reservationDoc.data()?.appointmentId !== appointmentId) {
        throw new HttpsError('failed-precondition', 'The stored reservation needs review before this appointment can be changed.');
      }
      return () => {
        tx.update(slotRef, { remaining: slot.remaining + 1 });
        tx.delete(reservation);
      };
    }
    // Existing bookings predate doctorSlots and point to a deterministic legacy slot.
    const { resourceType, resourceId, date, time } = appointment;
    if ((resourceType !== 'doctor' && resourceType !== 'service') || !isId(resourceId) || !Number.isFinite(legacyStart(appointment))) {
      throw new HttpsError('failed-precondition', 'The previous reservation could not be found.');
    }
    const slotRef = db.collection('appointmentSlots').doc(`${resourceType}_${resourceId}_${date}_${time.replace(/[: ]/g, '').toLowerCase()}`);
    const previous = (await tx.get(slotRef)).data();
    const remaining = previous?.remaining;
    if (!Number.isSafeInteger(remaining) || remaining < 0
      || (previous?.capacity !== undefined && (!Number.isSafeInteger(previous.capacity) || remaining >= previous.capacity))) {
      throw new HttpsError('failed-precondition', 'The previous reservation could not be released.');
    }
    return () => tx.update(slotRef, { remaining: remaining + 1 });
  }

  return { listDoctorAvailability, createAppointment, changeAppointment };
}
