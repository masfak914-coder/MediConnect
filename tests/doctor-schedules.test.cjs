/* global __dirname */
const assert = require('node:assert/strict');
const { readFileSync } = require('node:fs');
const { join } = require('node:path');
const { test } = require('node:test');
const ts = require('typescript');

const projectRoot = join(__dirname, '..');

function setup(configured = true, signedIn = true) {
  const listeners = new Set();
  const auth = { currentUser: signedIn ? { uid: 'patient-a' } : null };
  const sdk = {
    doc: (_, collection, id) => ({ collection, id }),
    onSnapshot: (ref, options, next, error) => {
      const listener = { ref, options, next, error };
      listeners.add(listener);
      return () => listeners.delete(listener);
    },
  };
  const modules = new Map();
  function load(id) {
    if (id === 'firebase/firestore') return sdk;
    if (id === '@/firebase/config') return {
      firestore: configured ? sdk : null,
      firebaseAuth: configured ? auth : null,
    };
    if (!modules.has(id)) {
      const source = readFileSync(join(projectRoot, 'src', `${id.slice(2)}.ts`), 'utf8');
      const { outputText } = ts.transpileModule(source, { compilerOptions: { module: ts.ModuleKind.CommonJS } });
      const module = { exports: {} };
      new Function('require', 'module', 'exports', outputText)(load, module, module.exports);
      modules.set(id, module.exports);
    }
    return modules.get(id);
  }
  return { auth, listeners, load };
}

function schedule(date = '2026-12-01', times = ['09:00', '10:30', '14:00']) {
  return {
    doctorId: 'dr-n-perera',
    active: true,
    schedule: { [date]: times },
  };
}

function snapshot(data, exists = true, fromCache = false) {
  return {
    exists: () => exists,
    data: () => data,
    metadata: { fromCache },
  };
}

test('doctor schedule listener reads the doctor-ID document and emits live updates', () => {
  const { load, listeners } = setup();
  const { watchDoctorSchedule } = load('@/services/doctorSchedules');
  const updates = [];
  const stop = watchDoctorSchedule('dr-n-perera')((value, fromCache) => updates.push({ value, fromCache }), assert.fail);
  const [listener] = listeners;

  assert.deepEqual(listener.ref, { collection: 'doctorSchedules', id: 'dr-n-perera' });
  assert.equal(listener.options.includeMetadataChanges, true);
  listener.next(snapshot(schedule()));
  listener.next(snapshot(schedule('2026-12-02', ['09:30', '11:00', '15:00'])));

  assert.deepEqual(updates.map(({ value }) => value.schedule), [
    { '2026-12-01': ['09:00', '10:30', '14:00'] },
    { '2026-12-02': ['09:30', '11:00', '15:00'] },
  ]);
  stop();
  assert.equal(listeners.size, 0);
});

test('doctor schedule accepts any count of valid time strings in date-keyed arrays', () => {
  const { load } = setup();
  const { readDoctorSchedule } = load('@/services/doctorSchedules');
  const result = readDoctorSchedule('dr-n-perera', {
    doctorId: 'dr-n-perera',
    active: true,
    schedule: {
      '2026-12-01': ['09:00'],
      '2026-12-02': ['09:00', '10:00', '11:00', '13:00', '14:00'],
    },
  });

  assert.deepEqual(result.schedule, {
    '2026-12-01': ['09:00'],
    '2026-12-02': ['09:00', '10:00', '11:00', '13:00', '14:00'],
  });
});

test('doctor schedule parses every configured date array without changing its values', () => {
  const { load } = setup();
  const { readDoctorSchedule } = load('@/services/doctorSchedules');
  const scheduleByDate = {
    '2026-12-01': ['09:00', '10:30', '14:00', '16:00'],
    '2026-12-02': ['09:30', '11:00', '15:00'],
    '2026-12-03': ['10:00', '11:30', '14:30'],
    '2026-12-04': ['09:00', '11:00', '14:00'],
    '2026-12-05': ['09:30', '10:30', '15:30', '16:00'],
    '2026-12-06': ['10:00', '13:00', '14:30'],
    '2026-12-07': ['09:00', '11:30', '15:00', '16:00'],
  };
  const result = readDoctorSchedule('dr-n-perera', {
    doctorId: 'dr-n-perera',
    active: true,
    schedule: scheduleByDate,
  });

  assert.deepEqual(result.schedule, scheduleByDate);
});

test('schedule validator identifies a period where the HH:mm separator is required', () => {
  const { load } = setup();
  const { readDoctorScheduleResult } = load('@/services/doctorSchedules');
  const result = readDoctorScheduleResult('dr-n-perera', {
    doctorId: 'dr-n-perera',
    active: true,
    schedule: { '2026-12-07': ['09.00', '11:30', '15:00'] },
  });

  assert.equal(result.schedule, null);
  assert.deepEqual(result.validation, {
    field: 'schedule.2026-12-07[0]',
    expected: 'String formatted as a valid 24-hour time (HH:mm)',
    actual: '09.00',
    reason: 'Every array item must be a valid time string.',
  });
});

test('missing schedules are empty and malformed schedule documents surface an error', () => {
  const { load, listeners } = setup();
  const { watchDoctorSchedule } = load('@/services/doctorSchedules');
  const values = [];
  watchDoctorSchedule('dr-n-perera')((value) => values.push(value), assert.fail);
  const [listener] = listeners;
  listener.next(snapshot(undefined, false));
  assert.deepEqual(values, [null]);

  const errors = [];
  watchDoctorSchedule('dr-n-perera')(() => assert.fail(), (error) => errors.push(error));
  const invalidListener = [...listeners][1];
  invalidListener.next(snapshot({ ...schedule('2026-12-01', ['09:00', 'bad', '14:00']) }));
  assert.equal(errors[0].code, 'invalid-data');
  assert.deepEqual(errors[0].diagnostic, {
    collection: 'doctorSchedules',
    documentId: 'dr-n-perera',
    field: 'schedule.2026-12-01[1]',
    expected: 'String formatted as a valid 24-hour time (HH:mm)',
    actual: 'String',
    reason: 'Every array item must be a valid time string.',
  });

  watchDoctorSchedule('dr-n-perera')(() => assert.fail(), (error) => errors.push(error));
  const invalidShapeListener = [...listeners][2];
  invalidShapeListener.next(snapshot({
    doctorId: 'dr-n-perera',
    active: true,
    schedule: { '2026-12-01': '09:00' },
  }));
  assert.deepEqual(errors[1].diagnostic, {
    collection: 'doctorSchedules',
    documentId: 'dr-n-perera',
    field: 'schedule.2026-12-01',
    expected: 'Array of strings',
    actual: 'String',
    reason: 'Each schedule date must contain an array of times.',
  });
});

test('schedule reads require Firebase configuration and an authenticated patient', () => {
  const unconfigured = setup(false);
  const failUnconfigured = [];
  unconfigured.load('@/services/doctorSchedules').watchDoctorSchedule('dr-n-perera')(
    assert.fail,
    (error) => failUnconfigured.push(error),
  );
  assert.equal(failUnconfigured[0].code, 'not-configured');

  const signedOut = setup(true, false);
  const failSignedOut = [];
  signedOut.load('@/services/doctorSchedules').watchDoctorSchedule('dr-n-perera')(
    assert.fail,
    (error) => failSignedOut.push(error),
  );
  assert.equal(failSignedOut[0].code, 'unauthenticated');
});
