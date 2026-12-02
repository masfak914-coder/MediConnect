/* global __dirname */
const assert = require('node:assert/strict');
const { readFileSync } = require('node:fs');
const { createRequire } = require('node:module');
const { join } = require('node:path');
const { test } = require('node:test');
const ts = require('typescript');

const functionsRequire = createRequire(join(__dirname, '../functions/package.json'));
const { Timestamp } = functionsRequire('firebase-admin/firestore');
const { outputText } = ts.transpileModule(readFileSync(join(__dirname, '../functions/src/booking.ts'), 'utf8'), {
  compilerOptions: { module: ts.ModuleKind.CommonJS },
});
const compiled = { exports: {} };
new Function('require', 'exports', outputText)(functionsRequire, compiled.exports);
const { appointmentHandlers } = compiled.exports;

const now = Date.parse('2030-01-10T00:10:00Z');
const time = Date.parse('2030-01-10T04:00:00Z');
const later = time + 3_600_000;
const patient = 'patient-a';
const doctor = 'doctor-a';

function populate() {
  const slot = (start, fields = {}) => ({
    doctorId: doctor, startsAt: Timestamp.fromMillis(start), endsAt: Timestamp.fromMillis(start + 1_800_000),
    consultationTypes: ['In-person'], active: true, capacity: 1, remaining: 1, ...fields,
  });
  return {
    'doctors/doctor-a': { name: 'Test physician', specialty: 'Cardiology', hospitalId: 'hospital-a', fee: 2300, isActive: true },
    'doctors/disabled': { name: 'Disabled physician', specialty: 'Cardiology', hospitalId: 'hospital-a', fee: 2300, isActive: false },
    'hospitals/hospital-a': { name: 'Test hospital' },
    'doctorSlots/slot-first': slot(time),
    'doctorSlots/slot-next': slot(later),
    'doctorSlots/slot-last': slot(later + 3_600_000),
    'doctorSlots/slot-online': slot(later + 7_200_000, { consultationTypes: ['Online'] }),
    'doctorSlots/slot-full': slot(later, { remaining: 0 }),
    'doctorSlots/slot-expired': slot(now - 60_000),
    'doctorSlots/slot-inactive': slot(later, { active: false }),
    'doctorSlots/slot-other': slot(later, { doctorId: 'doctor-b' }),
  };
}

function request(requestId, fields = {}) {
  return { doctorId: doctor, slotId: 'slot-first', consultationType: 'In-person', requestId, ...fields };
}

function change(appointmentId, operation, requestId, fields = {}) {
  return { appointmentId, operation, requestId, ...fields };
}

function memoryFirestore(initial) {
  const records = new Map(Object.entries(initial));
  const versions = new Map();
  let serial = 0;
  const snapshot = (path) => ({ exists: records.has(path), data: () => records.get(path) });
  function ref(path) {
    return { path, id: path.split('/').at(-1), get: async () => snapshot(path), collection: (name) => collection(path + '/' + name) };
  }
  function collection(path, conditions = []) {
    return {
      doc: (id = 'auto-' + ++serial) => ref(path + '/' + id),
      where: (field, op, value) => collection(path, [...conditions, [field, op, value]]),
      orderBy: (field) => ({
        async get() {
          const docs = [...records.entries()]
            .filter(([key, data]) => key.startsWith(path + '/') && !key.slice(path.length + 1).includes('/')
              && conditions.every(([name, op, value]) => {
                if (op === '==') return data[name] === value;
                return op === '>' ? data[name].toMillis() > value.toMillis() : data[name].toMillis() <= value.toMillis();
              }))
            .sort(([, a], [, b]) => a[field].toMillis() - b[field].toMillis())
            .map(([key, data]) => ({ id: ref(key).id, data: () => data }));
          return { docs };
        },
      }),
    };
  }
  return {
    collection, records,
    async runTransaction(task) {
      for (let attempt = 0; attempt < 5; attempt++) {
        const reads = new Map();
        const writes = [];
        const tx = {
          async get(document) {
            assert.equal(writes.length, 0, 'all transaction reads must precede writes');
            reads.set(document.path, versions.get(document.path));
            return snapshot(document.path);
          },
          create: (document, data) => writes.push(['create', document.path, data]),
          update: (document, data) => writes.push(['update', document.path, data]),
          delete: (document) => writes.push(['delete', document.path]),
        };
        const result = await task(tx);
        if ([...reads].some(([key, version]) => versions.get(key) !== version)) continue;
        for (const [kind, key] of writes) {
          if (kind === 'create') assert.ok(!records.has(key), 'cannot create an existing document');
          if (kind === 'update') assert.ok(records.has(key), 'cannot update a missing document');
        }
        for (const [kind, key, data] of writes) {
          if (kind === 'delete') records.delete(key);
          else records.set(key, { ...records.get(key), ...data });
          versions.set(key, (versions.get(key) || 0) + 1);
        }
        return result;
      }
      throw Object.assign(new Error('Transaction retries exhausted'), { code: 10 });
    },
  };
}

function fixture() {
  const db = memoryFirestore(populate());
  return { db, booking: appointmentHandlers(db, () => now) };
}

const noticeCount = (records) => [...records.keys()].filter((key) => key.startsWith('notifications/')).length;

test('availability shows only supported future times for the selected doctor in Colombo time', async () => {
  const { booking } = fixture();
  await assert.rejects(booking.listDoctorAvailability(undefined, { doctorId: doctor }), { code: 'unauthenticated' });
  await assert.rejects(booking.listDoctorAvailability(patient, { doctorId: 'disabled' }), { code: 'not-found', details: { reason: 'doctor-inactive' } });
  await assert.rejects(booking.listDoctorAvailability(patient, { doctorId: 'missing' }), { code: 'not-found', details: { reason: 'doctor-not-found' } });
  const { slots } = await booking.listDoctorAvailability(patient, { doctorId: doctor });
  assert.deepEqual(slots.map((slot) => slot.id), ['slot-first', 'slot-next', 'slot-last', 'slot-online']);
  assert.equal(slots[0].date, '2030-01-10');
  assert.equal(slots[0].time, '09:30 AM');
  assert.equal(slots[0].timeZone, 'Asia/Colombo');
  assert.equal(slots[0].remaining, undefined);
});

test('booking validates request data and rejects expired, full, inactive, foreign and incompatible slots', async () => {
  const { booking, db } = fixture();
  await assert.rejects(booking.createAppointment(undefined, request('guest')), { code: 'unauthenticated' });
  await assert.rejects(booking.createAppointment(patient, request('forged', { fee: 100, patientId: 'someone-else' })), { code: 'invalid-argument' });
  await assert.rejects(booking.createAppointment(patient, request('bad-id', { slotId: '../slot' })), { code: 'invalid-argument' });
  await assert.rejects(booking.createAppointment(patient, request('reserved-id', { slotId: '__reserved__' })), { code: 'invalid-argument' });
  await assert.rejects(booking.createAppointment(patient, request('bad-type', { consultationType: 'Other' })), { code: 'invalid-argument' });
  await assert.rejects(booking.createAppointment(patient, request('bad-doctor', { doctorId: 'disabled' })), { code: 'not-found' });
  for (const name of ['slot-expired', 'slot-full', 'slot-inactive', 'slot-other', 'slot-online', 'missing']) {
    await assert.rejects(booking.createAppointment(patient, request(name, { slotId: name })), { code: 'failed-precondition' });
  }
  assert.equal(noticeCount(db.records), 0);
});

test('concurrent final-slot requests and duplicate submissions keep capacity and notifications consistent', async () => {
  const { booking, db } = fixture();
  const concurrent = await Promise.allSettled([
    booking.createAppointment(patient, request('same')),
    booking.createAppointment(patient, request('same')),
    booking.createAppointment('patient-b', request('competing')),
  ]);
  const [winner, duplicate, competitor] = concurrent;
  assert.equal(winner.status, 'fulfilled');
  assert.deepEqual(duplicate, winner);
  assert.equal(competitor.reason.code, 'failed-precondition');
  assert.equal(db.records.get('doctorSlots/slot-first').remaining, 0);
  assert.equal(noticeCount(db.records), 1);
  const appointmentId = winner.value.appointmentId;
  const item = db.records.get('appointments/' + appointmentId);
  assert.equal(item.patientId, patient);
  assert.equal(item.fee, 2300);
  assert.equal(item.hospitalId, 'hospital-a');
  assert.equal(item.hospital, 'Test hospital');
  await assert.rejects(booking.createAppointment(patient, request('different-key')), { code: 'already-exists' });
  await assert.rejects(booking.createAppointment(patient, request('same', { slotId: 'slot-next' })), { code: 'invalid-argument' });
});

test('rescheduling releases the original slot once, cancellation restores capacity once, and notices are owned', async () => {
  const { booking, db } = fixture();
  const { appointmentId } = await booking.createAppointment(patient, request('book'));
  const next = { slotId: 'slot-next', expectedStartsAt: time };
  await assert.rejects(booking.changeAppointment('patient-b', change(appointmentId, 'cancel', 'foreign')), { code: 'not-found' });
  await assert.rejects(booking.changeAppointment(patient, change(appointmentId, 'reschedule', 'wrong-type', {
    ...next, slotId: 'slot-online',
  })), { code: 'failed-precondition' });
  const moved = await booking.changeAppointment(patient, change(appointmentId, 'reschedule', 'move', next));
  assert.deepEqual(await booking.changeAppointment(patient, change(appointmentId, 'reschedule', 'move', next)), moved);
  assert.equal(db.records.get('doctorSlots/slot-first').remaining, 1);
  assert.equal(db.records.get('doctorSlots/slot-next').remaining, 0);
  assert.equal(db.records.get('appointments/' + appointmentId).startsAt.toMillis(), later);
  await assert.rejects(booking.changeAppointment(patient, change(appointmentId, 'reschedule', 'stale', {
    ...next, slotId: 'slot-last',
  })), { code: 'failed-precondition' });

  await Promise.all([
    booking.changeAppointment(patient, change(appointmentId, 'cancel', 'cancel-a')),
    booking.changeAppointment(patient, change(appointmentId, 'cancel', 'cancel-b')),
  ]);
  assert.equal(db.records.get('doctorSlots/slot-next').remaining, 1);
  const cancelled = db.records.get('appointments/' + appointmentId);
  assert.equal(cancelled.status, 'Cancelled');
  assert.ok(cancelled.cancelledAt);
  const notices = [...db.records].filter(([key]) => key.startsWith('notifications/')).map(([, data]) => data);
  assert.deepEqual(notices.map((notice) => notice.title), ['Booking confirmed', 'Appointment rescheduled', 'Appointment cancelled']);
  assert.ok(notices.every((notice) => notice.patientId === patient && notice.appointmentId === appointmentId && notice.isRead === false));
});

test('legacy reservations release the legacy slot once when moved onto a doctor slot', async () => {
  const { booking, db } = fixture();
  db.records.set('appointmentSlots/doctor_doctor-a_2030-01-10_0930am', { remaining: 0 });
  db.records.set('appointments/old', {
    patientId: patient, resourceType: 'doctor', resourceId: doctor, doctorName: 'Test physician', date: '2030-01-10',
    time: '09:30 AM', consultationType: 'In-person', status: 'Confirmed', fee: 1600,
  });
  await booking.changeAppointment(patient, change('old', 'reschedule', 'legacy-move', { slotId: 'slot-next', expectedStartsAt: time }));
  assert.equal(db.records.get('appointmentSlots/doctor_doctor-a_2030-01-10_0930am').remaining, 1);
  assert.equal(db.records.get('appointments/old').fee, 1600);
  await booking.changeAppointment(patient, change('old', 'cancel', 'legacy-cancel'));
  assert.equal(db.records.get('doctorSlots/slot-next').remaining, 1);
});

test('server maps transaction timeouts to an uncertain result without returning an appointment ID', async () => {
  const db = memoryFirestore(populate());
  db.runTransaction = async () => { throw Object.assign(new Error('Deadline'), { code: 4 }); };
  const booking = appointmentHandlers(db, () => now);
  await assert.rejects(booking.createAppointment(patient, request('timeout')), { code: 'deadline-exceeded' });
  assert.equal(noticeCount(db.records), 0);
});
