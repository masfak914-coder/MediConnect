/* global __dirname */
const assert = require('node:assert/strict');
const { execFileSync, spawnSync } = require('node:child_process');
const { readFileSync } = require('node:fs');
const { join } = require('node:path');
const { test } = require('node:test');
const ts = require('typescript');

const projectRoot = join(__dirname, '..');

function setup(configured = true) {
  const listeners = new Set();
  const auth = { currentUser: null };
  const sdk = {
    Timestamp: class Timestamp {
      constructor(date) { this.date = date; }
      static fromMillis(value) { return new this(new Date(value)); }
      toDate() { return this.date; }
      toMillis() { return this.date.getTime(); }
    },
    collection: (_, ...path) => ({ name: path.join('/') }),
    doc: (_, name, id) => ({ name, id }),
    where: (field, operator, value) => ({ field, operator, value }),
    orderBy: (field) => ({ orderBy: field }),
    query: (ref, ...constraints) => ({ ...ref, constraints }),
    onSnapshot: (ref, options, next, error) => {
      assert.equal(options.includeMetadataChanges, true);
      const listener = { ref, next, error };
      listeners.add(listener);
      return () => listeners.delete(listener);
    },
  };
  const modules = new Map();
  function load(id) {
    if (id === 'firebase/firestore') return sdk;
    if (id === '@/firebase/config') return { firestore: configured ? sdk : null, firebaseAuth: configured ? auth : null };
    if (!modules.has(id)) {
      const source = readFileSync(join(projectRoot, 'src', `${id.slice(2)}.ts`), 'utf8');
      const { outputText } = ts.transpileModule(source, { compilerOptions: { module: ts.ModuleKind.CommonJS } });
      const module = { exports: {} };
      new Function('require', 'module', 'exports', outputText)(load, module, module.exports);
      modules.set(id, module.exports);
    }
    return modules.get(id);
  }
  function emit(name, records, fromCache = false) {
    const docs = Object.entries(records).map(([id, data]) => ({ id, exists: () => true, data: () => data }));
    const metadata = { fromCache };
    for (const { ref, next } of listeners) {
      if (ref.name !== name) continue;
      if (ref.id) {
        const match = docs.find(({ id }) => id === ref.id);
        next(match ? { ...match, metadata } : { exists: () => false, metadata });
      } else {
        const matched = docs.filter((entry) => ref.constraints.every(({ field, operator, value }) => {
          assert.equal(operator, '==');
          return entry.data()[field] === value;
        }));
        next({ docs: matched, size: matched.length, metadata });
      }
    }
  }
  return { load, emit, listeners, auth, Timestamp: sdk.Timestamp };
}

function recordValues(watch) {
  const values = [];
  const stop = watch((value, fromCache) => values.push({ value, fromCache }), assert.fail);
  return { values, stop, latest: () => values.at(-1)?.value };
}

test('doctor list, detail and hospital query reflect live updates and unsubscribe', () => {
  const { load, emit, listeners } = setup();
  const { watchDoctors, watchDoctor, watchHospitalDoctors, resolveDoctorHospitals } = load('@/services/doctors');
  const all = recordValues(watchDoctors);
  const selected = recordValues(watchDoctor('doctor-a'));
  const associated = recordValues(watchHospitalDoctors('hospital-a'));
  const first = { name: 'Test doctor', specialty: 'Cardiology', hospitalId: 'hospital-a', fee: 2100, profileImageKey: 'portrait-a', id: 'ignored' };
  const other = { ...first, hospitalId: 'hospital-b', fee: 2300, order: 1 };
  emit('doctors', { 'doctor-a': first, 'doctor-b': other }, true);
  assert.equal(all.values.at(-1).fromCache, true);
  assert.deepEqual(all.latest().map(({ id }) => id), ['doctor-b', 'doctor-a']);
  assert.equal(selected.latest().imageKey, 'portrait-a');
  assert.deepEqual(associated.latest().map(({ id }) => id), ['doctor-a']);
  assert.equal(resolveDoctorHospitals(associated.latest(), [{ id: 'hospital-a', name: 'Renamed hospital' }])[0].hospital, 'Renamed hospital');

  emit('doctors', { 'doctor-a': { ...first, fee: 2900 }, 'doctor-b': other });
  assert.equal(selected.latest().fee, 2900);
  assert.equal(associated.latest()[0].fee, 2900);
  emit('doctors', { 'doctor-a': { ...first, isActive: false } });
  assert.equal(selected.latest(), null);
  assert.deepEqual(all.latest(), []);
  assert.deepEqual(associated.latest(), []);
  [all, selected, associated].forEach(({ stop }) => stop());
  assert.equal(listeners.size, 0);
});

test('hospital, service, tip and FAQ watchers deliver validated, ordered data', () => {
  const { load, emit } = setup();
  const { watchHospitals, watchHospital } = load('@/services/hospitals');
  const { watchHealthcareServices, watchHealthcareService } = load('@/services/healthcareServices');
  const { watchHealthTips, watchFaqs } = load('@/services/content');
  const hospitals = recordValues(watchHospitals);
  const hospital = recordValues(watchHospital('new-hospital'));
  const services = recordValues(watchHealthcareServices);
  const service = recordValues(watchHealthcareService('screening'));
  const tips = recordValues(watchHealthTips);
  const faqs = recordValues(watchFaqs);
  emit('hospitals', {});
  assert.deepEqual(hospitals.latest(), []);
  emit('hospitals', { 'new-hospital': { name: 'New hospital', city: 'Galle', services: [false, 'Lab tests'] } });
  assert.equal(hospitals.latest()[0].city, 'Galle');
  assert.deepEqual(hospital.latest().services, ['Lab tests']);
  emit('healthcareServices', { screening: { name: 'Screening', category: 'Health package', price: 4900, description: 'A sample package' } });
  assert.equal(services.latest()[0].price, 4900);
  assert.equal(service.latest().description, 'A sample package');
  emit('healthTips', { first: { title: 'First', copy: 'Explore tips', featuredOnHome: true } });
  assert.equal(tips.latest()[0].featuredOnHome, true);
  emit('faqs', { second: { question: 'Second?', answer: 'Yes', order: 2 }, first: { question: 'First?', answer: 'Yes', order: 1 } });
  assert.deepEqual(faqs.latest().map(({ id }) => id), ['first', 'second']);
  emit('faqs', { second: { question: 'Second?', answer: 'Updated', order: 0 }, first: { question: 'First?', answer: 'Yes', order: 1 } });
  assert.equal(faqs.latest()[0].answer, 'Updated');
  [hospitals, hospital, services, service, tips, faqs].forEach(({ stop }) => stop());
});

test('listener errors and missing Firebase configuration reach the caller', () => {
  const { load, listeners } = setup();
  const errors = [];
  const stop = load('@/services/doctors').watchDoctors(assert.fail, (error) => errors.push(error.message));
  for (const listener of listeners) listener.error(new Error('Disconnected'));
  stop();
  const offline = setup(false);
  offline.load('@/services/doctors').watchDoctors(assert.fail, (error) => errors.push(error.message))();
  assert.deepEqual(errors, ['Disconnected', 'Firebase is not configured for the catalog.']);
  assert.equal(offline.listeners.size, 0);
});

test('doctor and hospital profile errors identify the invalid field and received type', () => {
  const { load, emit } = setup();
  const errors = [];
  load('@/services/doctors').watchDoctor('dr-n-perera')(assert.fail, (error) => errors.push(error));
  emit('doctors', {
    'dr-n-perera': {
      name: 'Dr. N. Perera',
      specialty: 'General Medicine',
      hospitalId: 'central-medical',
      fee: '2000',
    },
  });
  assert.deepEqual(errors[0].diagnostic, {
    collection: 'doctors',
    documentId: 'dr-n-perera',
    field: 'fee',
    expected: 'Finite non-negative Number',
    actual: 'String',
    reason: 'Required fee must be a finite non-negative number.',
  });

  load('@/services/hospitals').watchHospital('central-medical')(assert.fail, (error) => errors.push(error));
  emit('hospitals', { 'central-medical': { name: 'Central Medical Centre', city: 7 } });
  assert.deepEqual(errors[1].diagnostic, {
    collection: 'hospitals',
    documentId: 'central-medical',
    field: 'city',
    expected: 'String',
    actual: 'Number',
    reason: 'Required hospital city must be a string.',
  });
});

test('private listeners subscribe only for the authenticated patient and stop delivering after an account switch', () => {
  const { load, emit, auth, listeners } = setup();
  const { watchPatientAppointments } = load('@/services/appointments');
  const { watchNotifications } = load('@/services/notifications');
  const errors = [];
  const onError = (error) => errors.push(error.code);
  watchPatientAppointments('patient-a')(assert.fail, onError)();
  auth.currentUser = { uid: 'patient-b' };
  watchNotifications('patient-a')(assert.fail, onError)();
  assert.deepEqual(errors, ['unauthenticated', 'unauthenticated']);
  assert.equal(listeners.size, 0);

  auth.currentUser = { uid: 'patient-a' };
  const appointments = recordValues(watchPatientAppointments('patient-a'));
  const notices = recordValues(watchNotifications('patient-a'));
  assert.deepEqual([...listeners].map(({ ref }) => ref), ['appointments', 'notifications'].map((name) => ({
    name, constraints: [{ field: 'patientId', operator: '==', value: 'patient-a' }],
  })));
  emit('appointments', {});
  assert.deepEqual(appointments.latest(), []);
  const appointment = {
    patientId: 'patient-a', doctorName: 'Test provider', date: '2026-12-10', time: '10:30 AM',
    status: 'Confirmed', consultationType: 'In-person', fee: 2000, resourceType: 'doctor', resourceId: 'provider',
  };
  emit('appointments', { first: { ...appointment, id: 'ignored' }, other: { ...appointment, patientId: 'patient-b' } });
  assert.deepEqual(appointments.latest().map(({ id, doctorId }) => [id, doctorId]), [['first', 'provider']]);
  const { Timestamp } = load('firebase/firestore');
  const notice = { patientId: 'patient-a', title: 'Test alert', message: 'A fixture', read: true };
  emit('notifications', {
    old: { ...notice, createdAt: '2026-11-24T00:00:00.000Z' },
    latest: { ...notice, createdAt: new Timestamp(new Date('2026-11-25T00:00:00.000Z')) },
    other: { ...notice, patientId: 'patient-b' },
  });
  assert.deepEqual(notices.latest().map(({ id, isRead }) => [id, isRead]), [['latest', true], ['old', true]]);
  auth.currentUser = null;
  emit('appointments', {});
  emit('notifications', {});
  assert.equal(appointments.values.length, 2);
  assert.equal(notices.values.length, 1);
  appointments.stop();
  notices.stop();
  assert.equal(listeners.size, 0);
});

test('invalid records and Firestore errors have distinct feedback', () => {
  const { load, emit, listeners } = setup();
  const { describeFirestoreReadError, firestoreReadError } = load('@/services/firestoreRead');
  const errors = [];
  const stop = load('@/services/healthcareServices').watchHealthcareServices(assert.fail, (error) => errors.push(error.code));
  emit('healthcareServices', { wrong: { name: 'Test service', category: 'Packages', price: '2000' } });
  listeners.values().next().value.error(firestoreReadError('permission-denied', 'Missing or insufficient permissions.'));
  stop();
  assert.deepEqual(errors, ['invalid-data', 'permission-denied']);

  const feedback = (code, message) => describeFirestoreReadError(firestoreReadError(code, message)).feedback;
  assert.match(feedback('firestore/permission-denied', 'Denied'), /rules denied/);
  assert.match(feedback('failed-precondition', 'The query requires an index.'), /index is missing/);
  assert.doesNotMatch(feedback('failed-precondition', 'Generic precondition'), /index/);
  assert.match(feedback('unavailable', 'Offline'), /connection/);
  assert.match(feedback('deadline-exceeded', 'Timed out'), /connection/);
});

test('appointment confirmation reads only the signed-in patient’s saved document', () => {
  const { load, emit, auth, listeners } = setup();
  const { watchPatientAppointment } = load('@/services/appointments');
  const { Timestamp } = load('firebase/firestore');
  auth.currentUser = { uid: 'patient-a' };
  const selected = recordValues(watchPatientAppointment('booking-id', 'patient-a'));
  emit('appointments', {});
  assert.equal(selected.latest(), null);
  const startsAt = new Date('2030-05-12T03:30:00.000Z');
  const record = { patientId: 'patient-b', doctorId: 'provider', doctorName: 'Test provider', hospitalId: 'hospital',
    slotId: 'slot-1', date: '2030-05-12', time: '09:00 AM', startsAt: new Timestamp(startsAt),
    fee: 2300, status: 'Confirmed', consultationType: 'Online', createdAt: new Timestamp(startsAt) };
  emit('appointments', { 'booking-id': record });
  assert.equal(selected.latest(), null);
  emit('appointments', { 'booking-id': { ...record, patientId: 'patient-a' } });
  assert.equal(selected.latest().id, 'booking-id');
  assert.equal(selected.latest().slotId, 'slot-1');
  assert.equal(selected.latest().startsAt, startsAt.getTime());
  assert.equal(selected.latest().createdAt, startsAt.toISOString());
  auth.currentUser = { uid: 'patient-b' };
  emit('appointments', { 'booking-id': record });
  assert.equal(selected.values.length, 3);
  selected.stop();
  assert.equal(listeners.size, 0);
});

test('invalid saved appointments report the first required field and its received type', () => {
  const { load, emit, auth } = setup();
  const errors = [];
  auth.currentUser = { uid: 'patient-a' };
  load('@/services/appointments').watchPatientAppointment('booking-id', 'patient-a')(
    assert.fail,
    (error) => errors.push(error),
  );
  emit('appointments', {
    'booking-id': {
      patientId: 'patient-a',
      doctorName: 'Test provider',
      date: '2026-12-10',
      time: '10:30 AM',
      status: 'Confirmed',
      consultationType: 'In-person',
      fee: '2000',
    },
  });
  assert.deepEqual(errors[0].diagnostic, {
    collection: 'appointments',
    documentId: 'booking-id',
    field: 'fee',
    expected: 'Finite Number',
    actual: 'String',
    reason: 'Appointment fee must be a finite number.',
  });
});

test('seed previews stable IDs offline and requires an explicit matching project before writes', () => {
  const seed = join(projectRoot, 'scripts/seedFirestore.js');
  const output = execFileSync(process.execPath, [seed, '--dry-run'], { encoding: 'utf8' });
  assert.match(output, /Candidate healthcareServices\/basic-screening/);
  assert.match(output, /Total: 18 planned, 0 created, 0 skipped, 0 failed/);
  const rejected = spawnSync(process.execPath, [seed, '--apply', '--project', 'demo-one', '--confirm-project', 'demo-two'], { encoding: 'utf8' });
  assert.equal(rejected.status, 1);
  assert.match(rejected.stderr, /matching project IDs/);
});

test('seed keeps canonical records and copies legacy prices with create-only writes', async () => {
  const source = readFileSync(join(projectRoot, 'scripts/seedFirestore.js'), 'utf8');
  const run = new Function('require', 'process', 'console', source.replace(/^main\(\).catch/m, 'return main().catch'));
  const records = new Map([
    ['healthServices/blood-glucose', { name: 'Legacy glucose test', price: 925, description: 'Existing service' }],
    ['healthcareServices/basic-screening', { name: 'Already configured', price: 7100 }],
  ]);
  let legacyReads = 0;
  const database = {
    collection(name) {
      return {
        async get() {
          if (name === 'healthServices' || name === 'healthcarePackages') legacyReads++;
          return { docs: [...records].filter(([path]) => path.startsWith(`${name}/`)).map(([path, data]) => ({
            id: path.split('/')[1], data: () => data,
          })) };
        },
        doc(id) {
          const path = `${name}/${id}`;
          return {
            get: async () => ({ exists: records.has(path) }),
            async create(data) {
              if (records.has(path)) throw Object.assign(new Error('Already exists'), { code: 6 });
              records.set(path, data);
            },
          };
        },
      };
    },
    terminate: async () => undefined,
  };
  function load(id) {
    if (id === 'firebase-admin/app') return {
      initializeApp: ({ projectId }) => assert.equal(projectId, 'demo-catalog'),
      applicationDefault: () => undefined,
    };
    if (id === 'firebase-admin/firestore') return { getFirestore: () => database };
    return require(id);
  }
  async function invoke(...args) {
    const lines = [];
    const processStub = { argv: ['node', 'seedFirestore.js', ...args], env: {} };
    await run(load, processStub, { log: (line) => lines.push(line), error: assert.fail });
    assert.equal(processStub.exitCode, undefined);
    return lines.join('\n');
  }
  const catalogOnlyPreview = await invoke('--dry-run', '--check-existing', '--catalog-only', '--project', 'demo-catalog');
  assert.match(catalogOnlyPreview, /Total: 17 planned, 0 created, 1 skipped, 0 failed/);
  assert.equal(legacyReads, 0);

  const preview = await invoke('--dry-run', '--check-existing', '--project', 'demo-catalog');
  assert.match(preview, /Skip existing healthcareServices\/basic-screening/);
  assert.equal(records.size, 2);
  const apply = ['--apply', '--project', 'demo-catalog', '--confirm-project', 'demo-catalog'];
  assert.match(await invoke(...apply), /17 created, 1 skipped, 0 failed/);
  assert.equal(records.get('healthcareServices/basic-screening').price, 7100);
  assert.equal(records.get('healthcareServices/blood-glucose').price, 925);
  assert.equal(records.get('healthcareServices/blood-glucose').category, 'Lab test');
  assert.match(await invoke(...apply), /0 created, 18 skipped, 0 failed/);
});
