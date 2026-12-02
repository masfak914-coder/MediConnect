/* global __dirname */
const assert = require('node:assert/strict');
const { readFileSync } = require('node:fs');
const { join } = require('node:path');
const { test } = require('node:test');
const ts = require('typescript');

const root = join(__dirname, '..');

class Timestamp {
  constructor(value) { this.value = value; }
  static fromMillis(value) { return new Timestamp(value); }
  toDate() { return new Date(this.value); }
}

function setup() {
  const records = new Map([
    ['healthcareServices/blood-test', {
      name: 'Blood test',
      category: 'Lab test',
      price: 2500,
      isActive: true,
    }],
    ['bookingSettings/services', {
      bookingWindowDays: 7,
      timezone: 'Asia/Colombo',
      active: true,
      morningTime: '09:00',
      afternoonTime: '23:59',
    }],
  ]);
  const auth = { currentUser: { uid: 'patient-a' } };
  const listeners = new Set();
  let nextId = 0;
  const db = {
    async runTransaction(work) {
      const writes = [];
      const transaction = {
        async get(ref) {
          const value = records.get(ref.path);
          return { exists: () => value !== undefined, data: () => value };
        },
        set(ref, value) { writes.push(['set', ref.path, value]); },
        update(ref, value) { writes.push(['update', ref.path, value]); },
      };
      const result = await work(transaction);
      for (const [operation, path, value] of writes) {
        if (operation === 'set') records.set(path, value);
        else records.set(path, { ...records.get(path), ...value });
      }
      return result;
    },
  };
  const firestoreSdk = {
    Timestamp,
    collection: (_db, name) => ({ path: name }),
    doc: (target, ...parts) => {
      if (parts.length === 0) return { path: `${target.path}/booking-${++nextId}`, id: `booking-${nextId}` };
      const path = [parts[0], ...parts.slice(1)].join('/');
      return { path, id: parts.at(-1) };
    },
    onSnapshot: (ref, _options, next, error) => {
      const listener = { ref, next, error };
      listeners.add(listener);
      return () => listeners.delete(listener);
    },
    runTransaction: (database, work) => database.runTransaction(work),
    serverTimestamp: () => new Timestamp(Date.now()),
    query: (ref, ...constraints) => ({ ...ref, constraints }),
    where: (field, operator, value) => ({ field, operator, value }),
  };
  const cache = new Map();
  function load(id) {
    if (id === 'firebase/firestore') return firestoreSdk;
    if (id === '@/firebase/config') return { firestore: db, firebaseAuth: auth };
    if (cache.has(id)) return cache.get(id);
    const sourcePath = join(root, 'src', `${id.slice(2)}.ts`);
    const source = readFileSync(sourcePath, 'utf8');
    const { outputText } = ts.transpileModule(source, {
      compilerOptions: { module: ts.ModuleKind.CommonJS },
    });
    const module = { exports: {} };
    new Function('require', 'module', 'exports', outputText)((dependency) => load(dependency), module, module.exports);
    cache.set(id, module.exports);
    return module.exports;
  }
  function emitSettings() {
    const data = records.get('bookingSettings/services');
    for (const listener of listeners) {
      if (listener.ref.path !== 'bookingSettings/services') continue;
      listener.next({
        exists: () => data !== undefined,
        data: () => data,
        metadata: { fromCache: false },
      });
    }
  }
  function emitCollection(name, documents) {
    for (const listener of listeners) {
      if (listener.ref.path !== name) continue;
      const docs = Object.entries(documents).map(([id, data]) => ({ id, data: () => data }));
      listener.next({ docs, size: docs.length, metadata: { fromCache: false } });
    }
  }
  return { records, auth, load, listeners, emitSettings, emitCollection };
}

const colomboDateParts = new Intl.DateTimeFormat('en', {
  timeZone: 'Asia/Colombo',
  year: 'numeric',
  month: '2-digit',
  day: '2-digit',
}).formatToParts(new Date());
const colomboToday = ['year', 'month', 'day']
  .map((type) => colomboDateParts.find((part) => part.type === type).value)
  .join('-');
const requestDate = new Date(`${colomboToday}T12:00:00Z`);
requestDate.setUTCDate(requestDate.getUTCDate() + 1);
const requestDateString = requestDate.toISOString().slice(0, 10);

test('service booking settings require an explicit valid Firestore document', () => {
  const { readServiceBookingSettings } = setup().load('@/services/serviceBookingSettings');
  const valid = {
    bookingWindowDays: 14,
    timezone: 'Asia/Colombo',
    active: true,
    morningTime: '09:00',
    afternoonTime: '14:00',
  };
  assert.deepEqual(readServiceBookingSettings(valid).settings, valid);
  assert.equal(readServiceBookingSettings({ ...valid, bookingWindowDays: '14' }).validation.field, 'bookingWindowDays');
  assert.equal(readServiceBookingSettings({ ...valid, timezone: 'Not/A_Timezone' }).validation.field, 'timezone');
  assert.equal(readServiceBookingSettings({ ...valid, active: undefined }).validation.field, 'active');
  assert.equal(readServiceBookingSettings({ ...valid, morningTime: '09.00' }).validation.field, 'morningTime');
  assert.equal(readServiceBookingSettings({ ...valid, afternoonTime: '09:00' }).validation.field, 'afternoonTime');
});

test('service booking settings listener refreshes session times from Firestore updates', () => {
  const { records, load, listeners, emitSettings } = setup();
  const { watchServiceBookingSettings } = load('@/services/serviceBookingSettings');
  const values = [];
  const stop = watchServiceBookingSettings()((settings) => values.push(settings), assert.fail);
  emitSettings();
  assert.equal(values[0].morningTime, '09:00');
  assert.equal(values[0].afternoonTime, '23:59');

  records.get('bookingSettings/services').morningTime = '10:00';
  emitSettings();
  assert.equal(values[1].morningTime, '10:00');
  stop();
  assert.equal(listeners.size, 0);
});

test('pre-session service bookings remain readable with their saved time', () => {
  const { load, auth, emitCollection } = setup();
  const { watchPatientServiceBookings } = load('@/services/serviceBookings');
  const values = [];
  const stop = watchPatientServiceBookings('patient-a')((bookings) => values.push(bookings), assert.fail);
  auth.currentUser = { uid: 'patient-a' };
  const timestamp = Timestamp.fromMillis(Date.now());
  emitCollection('serviceBookings', {
    old: {
      patientId: 'patient-a',
      serviceId: 'blood-test',
      serviceName: 'Blood test',
      serviceCategory: 'Lab test',
      date: requestDateString,
      time: '10:30',
      timezone: 'Asia/Colombo',
      price: 2500,
      status: 'Requested',
      createdAt: timestamp,
      updatedAt: timestamp,
    },
  });
  assert.equal(values[0][0].session, undefined);
  assert.equal(values[0][0].time, '10:30');
  stop();
});

test('service booking create, reschedule and cancel use live service and settings data', async () => {
  const { records, load } = setup();
  const { createServiceBooking, rescheduleServiceBooking, cancelServiceBooking } = load('@/services/serviceBookings');
  const date = requestDateString;
  const id = await createServiceBooking({
    serviceId: 'blood-test',
    date,
    session: 'Afternoon',
    expectedTime: '23:59',
  });
  const path = `serviceBookings/${id}`;
  const saved = records.get(path);
  assert.deepEqual({
    patientId: saved.patientId,
    serviceId: saved.serviceId,
    serviceName: saved.serviceName,
    serviceCategory: saved.serviceCategory,
    date: saved.date,
    time: saved.time,
    session: saved.session,
    timezone: saved.timezone,
    price: saved.price,
    status: saved.status,
  }, {
    patientId: 'patient-a',
    serviceId: 'blood-test',
    serviceName: 'Blood test',
    serviceCategory: 'Lab test',
    date,
    time: '23:59',
    session: 'Afternoon',
    timezone: 'Asia/Colombo',
    price: 2500,
    status: 'Requested',
  });

  records.get('bookingSettings/services').timezone = 'America/New_York';
  records.get('bookingSettings/services').afternoonTime = '22:30';
  const newZoneParts = new Intl.DateTimeFormat('en', {
    timeZone: 'America/New_York',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  }).formatToParts(new Date(Date.now() + 86_400_000));
  const newZoneDate = ['year', 'month', 'day']
    .map((type) => newZoneParts.find((part) => part.type === type).value)
    .join('-');
  await assert.rejects(
    rescheduleServiceBooking(id, newZoneDate, 'Afternoon', '23:59'),
    { code: 'failed-precondition' },
  );
  await rescheduleServiceBooking(id, newZoneDate, 'Afternoon', '22:30');
  assert.equal(records.get(path).time, '22:30');
  assert.equal(records.get(path).session, 'Afternoon');
  assert.equal(records.get(path).timezone, 'America/New_York');
  await cancelServiceBooking(id);
  assert.equal(records.get(path).status, 'Cancelled');
});

test('create and reschedule reject dates outside the current Firestore booking window', async () => {
  const fixedNow = Date.parse('2026-11-26T04:00:00.000Z');
  const originalNow = Date.now;
  Date.now = () => fixedNow;
  try {
    const { records, load } = setup();
    records.get('bookingSettings/services').bookingWindowDays = 30;
    const { addCalendarDays, getDateInTimezone } = load('@/data/serviceBookingSchedule');
    const { createServiceBooking, rescheduleServiceBooking } = load('@/services/serviceBookings');
    const today = getDateInTimezone(fixedNow, 'Asia/Colombo');
    const yesterday = addCalendarDays(today, -1);
    const tomorrow = addCalendarDays(today, 1);
    const finalDate = addCalendarDays(today, 29);
    const outsideWindow = addCalendarDays(finalDate, 1);

    await assert.rejects(createServiceBooking({
      serviceId: 'blood-test',
      date: yesterday,
      session: 'Afternoon',
      expectedTime: '23:59',
    }), { code: 'failed-precondition' });
    await assert.rejects(createServiceBooking({
      serviceId: 'blood-test',
      date: outsideWindow,
      session: 'Afternoon',
      expectedTime: '23:59',
    }), { code: 'failed-precondition' });
    await assert.rejects(createServiceBooking({
      serviceId: 'blood-test',
      date: today,
      session: 'Morning',
      expectedTime: '09:00',
    }), { code: 'failed-precondition' });

    const id = await createServiceBooking({
      serviceId: 'blood-test',
      date: tomorrow,
      session: 'Afternoon',
      expectedTime: '23:59',
    });
    await assert.rejects(
      rescheduleServiceBooking(id, yesterday, 'Afternoon', '23:59'),
      { code: 'failed-precondition' },
    );
    await assert.rejects(
      rescheduleServiceBooking(id, outsideWindow, 'Afternoon', '23:59'),
      { code: 'failed-precondition' },
    );
    assert.equal(records.get(`serviceBookings/${id}`).date, tomorrow);
  } finally {
    Date.now = originalNow;
  }
});

test('service booking rejects invalid selections, unavailable services, and another patient', async () => {
  const { records, auth, load } = setup();
  const { createServiceBooking, cancelServiceBooking } = load('@/services/serviceBookings');

  await assert.rejects(createServiceBooking({
    serviceId: 'blood-test',
    date: requestDateString,
    session: 'Evening',
    expectedTime: '23:59',
  }), { code: 'failed-precondition' });
  await assert.rejects(createServiceBooking({
    serviceId: 'blood-test',
    date: requestDateString,
    session: 'Afternoon',
    expectedTime: '22:30',
  }), { code: 'failed-precondition' });
  await assert.rejects(createServiceBooking({
    serviceId: 'missing-service',
    date: requestDateString,
    session: 'Afternoon',
    expectedTime: '23:59',
  }), { code: 'not-found' });
  assert.equal([...records.keys()].some((path) => path.startsWith('serviceBookings/')), false);

  const id = await createServiceBooking({
    serviceId: 'blood-test',
    date: requestDateString,
    session: 'Afternoon',
    expectedTime: '23:59',
  });
  auth.currentUser = { uid: 'patient-b' };
  await assert.rejects(cancelServiceBooking(id), { code: 'not-found' });
  assert.equal(records.get(`serviceBookings/${id}`).status, 'Requested');
});
