/* global __dirname */
const assert = require('node:assert/strict');
const { readFileSync } = require('node:fs');
const { join } = require('node:path');
const { test } = require('node:test');
const ts = require('typescript');
const { initializeApp: initializeAdmin, deleteApp: deleteAdmin } = require('firebase-admin/app');
const { getFirestore: getAdminFirestore } = require('firebase-admin/firestore');
const { initializeApp, deleteApp } = require('firebase/app');
const { connectAuthEmulator, createUserWithEmailAndPassword, getAuth, signInWithEmailAndPassword } = require('firebase/auth');
const firestore = require('firebase/firestore');

const projectId = 'demo-mediconnect';
const authAddress = process.env.FIREBASE_AUTH_EMULATOR_HOST;
const firestoreAddress = process.env.FIRESTORE_EMULATOR_HOST;
const permissionDenied = { code: 'permission-denied' };
const compiled = new Map();

function loadServices(db, auth) {
  const modules = new Map();
  function load(id) {
    if (id === '@/firebase/config') return { firestore: db, firebaseAuth: auth };
    if (!id.startsWith('@/')) return require(id);
    if (!modules.has(id)) {
      if (!compiled.has(id)) {
        const source = readFileSync(join(__dirname, '../src', id.slice(2) + '.ts'), 'utf8');
        compiled.set(id, ts.transpileModule(source, { compilerOptions: { module: ts.ModuleKind.CommonJS } }).outputText);
      }
      const module = { exports: {} };
      new Function('require', 'module', 'exports', compiled.get(id))(load, module, module.exports);
      modules.set(id, module.exports);
    }
    return modules.get(id);
  }
  return load;
}

function alertsQuery(db, patientId) {
  return firestore.query(firestore.collection(db, 'notifications'), firestore.where('patientId', '==', patientId));
}

function observeAlert(watch, uid, id) {
  return observeFromServer(watch, uid, (items) => items.find((alert) => alert.id === id));
}

function observeFromServer(watch, uid, select) {
  return new Promise((resolve, reject) => {
    const timer = setTimeout(() => finish(Error('The Firestore listener did not receive the expected server data.')), 5_000);
    function finish(error, value) {
      clearTimeout(timer);
      unsubscribe();
      if (error) reject(error);
      else resolve(value);
    }
    const unsubscribe = watch(uid)((items, fromCache) => {
      const value = select(items);
      if (!fromCache && value !== undefined) finish(null, value);
    }, finish);
  });
}

test('bookings create verified patient alerts and preserve existing Alerts history', {
  skip: !authAddress && !firestoreAddress ? 'Requires local Auth and Firestore emulators.' : false,
  timeout: 60_000,
}, async (context) => {
  const loopback = /^(127\.0\.0\.1|localhost):[0-9]+$/;
  assert.match(authAddress ?? '', loopback);
  assert.match(firestoreAddress ?? '', loopback);
  assert.equal(process.env.GCLOUD_PROJECT, projectId);
  const [host, port] = firestoreAddress.split(':');
  const prefix = 'notification-' + Date.now().toString(36);
  const clients = [];
  function client(label) {
    const app = initializeApp({ projectId, apiKey: 'local-emulator-key' }, prefix + '-' + label);
    clients.push(app);
    const auth = getAuth(app);
    const db = firestore.getFirestore(app);
    connectAuthEmulator(auth, 'http://' + authAddress, { disableWarnings: true });
    firestore.connectFirestoreEmulator(db, host, Number(port));
    return { auth, db, load: loadServices(db, auth) };
  }
  const adminApp = initializeAdmin({ projectId }, prefix);
  const admin = getAdminFirestore(adminApp);
  context.after(async () => {
    await Promise.all(clients.map(deleteApp));
    await admin.terminate();
    await deleteAdmin(adminApp);
  });

  const a = client('a');
  const b = client('b');
  const guest = client('guest');
  await Promise.all([a, b].map((client, index) =>
    createUserWithEmailAndPassword(client.auth, `${prefix}-${index}@example.test`, 'Fixture-only-testing-371!'),
  ));
  const uid = a.auth.currentUser.uid;
  const otherUid = b.auth.currentUser.uid;
  const date = new Date(Date.now() + 2 * 86_400_000).toISOString().slice(0, 10);
  const doctorId = prefix + '-doctor';
  const hospitalId = prefix + '-hospital';
  const labId = prefix + '-lab';
  const packageId = prefix + '-package';
  await Promise.all([
    admin.doc('doctors/' + doctorId).create({ name: 'Dr. Fixture', specialty: 'General Medicine', hospitalId, fee: 2700, isActive: true }),
    admin.doc('hospitals/' + hospitalId).create({ name: 'Fixture Hospital', city: 'Colombo', isActive: true }),
    admin.doc('doctorSchedules/' + doctorId).create({ doctorId, active: true, schedule: { [date]: ['09:00', '10:00'] } }),
    admin.doc('healthcareServices/' + labId).create({ name: 'Fixture Lab Test', category: 'Lab test', price: 1500, isActive: true }),
    admin.doc('healthcareServices/' + packageId).create({ name: 'Fixture Health Package', category: 'Health package', price: 5000, isActive: true }),
    admin.doc('bookingSettings/services').create({
      active: true, bookingWindowDays: 7, timezone: 'Asia/Colombo', morningTime: '09:00', afternoonTime: '14:00',
    }),
  ]);

  const { createBookingRequestId, readBookingNotification } = a.load('@/services/bookingNotifications');
  const { watchNotifications } = a.load('@/services/notifications');
  const appointments = a.load('@/services/appointments');
  const labAndPackage = a.load('@/services/serviceBookings');
  const requestId = createBookingRequestId();
  const input = { doctorId, date, time: '09:00', consultationType: 'In-person', requestId };
  const alertId = 'appointment_' + requestId;
  const alertRef = (client) => firestore.doc(client.db, 'notifications', alertId);

  await context.test('successful doctor booking appears in Alerts, while retries and failed bookings create no extras', async () => {
    assert.equal(await appointments.createAppointment(input), requestId);
    const alert = await observeAlert(watchNotifications, uid, alertId);
    assert.equal(alert.title, 'Appointment Confirmed');
    assert.equal(alert.message, `Your appointment with Dr. Fixture is confirmed for ${date} at 09:00 (Sri Lanka time).`);
    assert.deepEqual(await readBookingNotification('appointment', requestId, uid), {
      id: alertId, title: alert.title, body: alert.message,
    });
    assert.equal(await appointments.createAppointment(input), requestId);
    const competingService = b.load('@/services/appointments');
    await assert.rejects(competingService.createAppointment({ ...input, requestId: undefined }), { code: 'already-exists' });
    await assert.rejects(appointments.createAppointment({ ...input, time: '11:30', requestId: createBookingRequestId() }), { code: 'failed-precondition' });
    assert.equal((await firestore.getDocsFromServer(alertsQuery(b.db, otherUid))).size, 0);
    assert.equal((await firestore.getDocsFromServer(alertsQuery(a.db, uid))).size, 1);
  });

  await context.test('rules deny cross-patient and guest reads, mutation and independently written alerts', async () => {
    for (const outsider of [b, guest]) {
      await assert.rejects(firestore.getDocFromServer(alertRef(outsider)), permissionDenied);
      await assert.rejects(firestore.getDocsFromServer(alertsQuery(outsider.db, uid)), permissionDenied);
    }
    const data = (await firestore.getDocFromServer(alertRef(a))).data();
    await assert.rejects(firestore.updateDoc(alertRef(a), { isRead: true }), permissionDenied);
    const unsavedId = createBookingRequestId();
    await assert.rejects(firestore.setDoc(firestore.doc(a.db, 'notifications', 'appointment_' + unsavedId), {
      ...data, bookingId: unsavedId, createdAt: firestore.serverTimestamp(),
    }), permissionDenied);
    await assert.rejects(firestore.setDoc(firestore.doc(a.db, 'notifications', 'unapproved-' + alertId), {
      ...data, createdAt: firestore.serverTimestamp(),
    }), permissionDenied);
  });

  await context.test('lab and health package use Requested wording and repeated submission preserves one alert', async () => {
    for (const [serviceId, name] of [[labId, 'Fixture Lab Test'], [packageId, 'Fixture Health Package']]) {
      const id = createBookingRequestId();
      const request = { serviceId, date, session: 'Morning', expectedTime: '09:00', requestId: id };
      assert.equal(await labAndPackage.createServiceBooking(request), id);
      assert.equal(await labAndPackage.createServiceBooking(request), id);
      const record = await firestore.getDocFromServer(firestore.doc(a.db, 'serviceBookings', id));
      assert.equal(record.data().status, 'Requested');
      const alert = await readBookingNotification('service', id, uid);
      assert.equal(alert.title, 'Booking Request Submitted');
      assert.equal(alert.body, `Your request for ${name} on ${date} at 09:00 was submitted. Facility confirmation is pending.`);
      await assert.rejects(firestore.getDocFromServer(firestore.doc(b.db, 'notifications', alert.id)), permissionDenied);
      await labAndPackage.rescheduleServiceBooking(id, date, 'Afternoon', '14:00');
      await labAndPackage.cancelServiceBooking(id);
    }
    assert.equal((await firestore.getDocsFromServer(alertsQuery(a.db, uid))).size, 3);
  });

  await context.test('rules reject an incorrectly worded service alert and roll back the booking', async () => {
    const id = createBookingRequestId();
    const batch = firestore.writeBatch(a.db);
    const stamp = firestore.serverTimestamp();
    batch.set(firestore.doc(a.db, 'serviceBookings', id), {
      patientId: uid, serviceId: labId, serviceName: 'Fixture Lab Test', serviceCategory: 'Lab test',
      date, time: '09:00', session: 'Morning', timezone: 'Asia/Colombo', price: 1500,
      status: 'Requested', createdAt: stamp, updatedAt: stamp,
    });
    batch.set(firestore.doc(a.db, 'notifications', 'service_' + id), {
      patientId: uid, bookingId: id, bookingType: 'service', title: 'Appointment Confirmed',
      message: 'Facility has confirmed the booking.', icon: 'calendar-check', isRead: false, createdAt: stamp,
    });
    await assert.rejects(batch.commit(), permissionDenied);
    assert.equal((await admin.doc('serviceBookings/' + id).get()).exists, false);
    assert.equal((await admin.doc('notifications/service_' + id).get()).exists, false);
  });

  await context.test('doctor rescheduling and cancellation retain the original notice without adding new ones', async () => {
    assert.equal(await appointments.rescheduleAppointment(requestId, { ...input, time: '10:00' }), requestId);
    assert.equal(await appointments.isTimeReserved(doctorId, date, '09:00'), false);
    await appointments.cancelAppointment(requestId);
    assert.equal(await appointments.isTimeReserved(doctorId, date, '10:00'), false);
    assert.equal((await firestore.getDocsFromServer(alertsQuery(a.db, uid))).size, 3);
  });

  await context.test('previous health reminders still appear in Alerts for their owner', async () => {
    const historicId = prefix + '-historic-reminder';
    await admin.doc('notifications/' + historicId).create({
      patientId: uid, title: 'Health Reminder', message: 'Remember to stay hydrated and take care of your health.',
      icon: 'bell', isRead: false, createdAt: new Date(),
    });
    const reopened = client('reopened');
    await signInWithEmailAndPassword(reopened.auth, a.auth.currentUser.email, 'Fixture-only-testing-371!');
    assert.equal((await firestore.getDocsFromServer(alertsQuery(reopened.db, uid))).size, 4);
    const viewed = await observeAlert(reopened.load('@/services/notifications').watchNotifications, uid, historicId);
    assert.equal(viewed.message, 'Remember to stay hydrated and take care of your health.');
    for (const outsider of [b, guest]) {
      await assert.rejects(firestore.getDocFromServer(firestore.doc(outsider.db, 'notifications', historicId)), permissionDenied);
      await assert.rejects(firestore.getDocsFromServer(alertsQuery(outsider.db, uid)), permissionDenied);
    }
  });

  await context.test('the obsolete health reminder write is denied', async () => {
    const window = Math.floor(Date.now() / 300_000);
    await assert.rejects(firestore.setDoc(firestore.doc(b.db, 'notifications', 'health_' + otherUid + '_' + window), {
      patientId: otherUid,
      title: 'Health Reminder',
      message: 'Remember to stay hydrated and take care of your health.',
      icon: 'bell',
      isRead: false,
      createdAt: firestore.serverTimestamp(),
    }), permissionDenied);
    assert.equal((await firestore.getDocsFromServer(alertsQuery(b.db, otherUid))).size, 0);
  });

  await context.test('owners permanently delete every alert type without changing the linked bookings', async () => {
    const { deleteNotification } = a.load('@/services/notifications');
    const docs = (await firestore.getDocsFromServer(alertsQuery(a.db, uid))).docs;
    const linkedBookings = await Promise.all(docs.flatMap((item) => {
      const { bookingId, bookingType } = item.data();
      if (!bookingId) return [];
      const collection = bookingType === 'appointment' ? 'appointments' : 'serviceBookings';
      return admin.doc(collection + '/' + bookingId).get();
    }));
    assert.equal(linkedBookings.length, 3);

    for (const outsider of [b, guest]) {
      await assert.rejects(firestore.deleteDoc(alertRef(outsider)), permissionDenied);
    }
    await assert.rejects(b.load('@/services/notifications').deleteNotification(alertId), permissionDenied);
    await assert.rejects(guest.load('@/services/notifications').deleteNotification(alertId), { code: 'unauthenticated' });
    await assert.rejects(firestore.updateDoc(alertRef(a), { dismissedAt: firestore.serverTimestamp() }), permissionDenied);
    const before = await observeFromServer(watchNotifications, uid, (items) => items.length === 4 ? items : undefined);
    assert.deepEqual(new Set(before.map(({ title }) => title)), new Set(['Appointment Confirmed', 'Booking Request Submitted', 'Health Reminder']));

    for (const item of docs) {
      await deleteNotification(item.id);
      assert.equal((await admin.doc(item.ref.path).get()).exists, false);
    }
    assert.equal(await observeFromServer(watchNotifications, uid, (items) => items.length), 0);
    for (const booking of linkedBookings) {
      assert.ok(booking.exists);
      assert.deepEqual((await booking.ref.get()).data(), booking.data());
    }

    const restarted = client('after-delete');
    await signInWithEmailAndPassword(restarted.auth, a.auth.currentUser.email, 'Fixture-only-testing-371!');
    assert.equal(await observeFromServer(restarted.load('@/services/notifications').watchNotifications, uid, (items) => items.length), 0);
    assert.equal((await firestore.getDocsFromServer(alertsQuery(restarted.db, uid))).size, 0);
  });

  await context.test('booking retries and independent writes cannot recreate a deleted booking alert', async () => {
    const { deleteNotification } = a.load('@/services/notifications');
    const doctorRequest = { ...input, requestId: createBookingRequestId() };
    const serviceRequest = { serviceId: labId, date, session: 'Morning', expectedTime: '09:00', requestId: createBookingRequestId() };
    for (const [kind, request, create] of [
      ['appointment', doctorRequest, appointments.createAppointment],
      ['service', serviceRequest, labAndPackage.createServiceBooking],
    ]) {
      const id = await create(request);
      const notice = firestore.doc(a.db, 'notifications', kind + '_' + id);
      const data = (await firestore.getDocFromServer(notice)).data();
      await deleteNotification(notice.id);
      assert.equal(await create(request), id);
      await assert.rejects(firestore.setDoc(notice, { ...data, createdAt: firestore.serverTimestamp() }), permissionDenied);
      assert.equal(await readBookingNotification(kind, id, uid), undefined);
      assert.equal((await admin.doc(notice.path).get()).exists, false);
    }
    assert.equal(await appointments.isTimeReserved(doctorId, date, '09:00'), true);
  });

  await context.test('notifications hidden before the upgrade remain hidden after restarting', async () => {
    const old = admin.doc('notifications/' + prefix + '-previously-dismissed');
    await old.create({ patientId: uid, title: 'Health Reminder', message: 'Legacy alert', createdAt: new Date(), dismissedAt: new Date() });
    const restarted = client('legacy-dismissal');
    await signInWithEmailAndPassword(restarted.auth, a.auth.currentUser.email, 'Fixture-only-testing-371!');
    assert.equal(await observeFromServer(restarted.load('@/services/notifications').watchNotifications, uid, (items) => items.length), 0);
    assert.equal((await old.get()).exists, true);
    assert.equal((await firestore.getDocsFromServer(alertsQuery(restarted.db, uid))).size, 1);
  });

  await context.test('history removal only adds a timestamp to the owner’s past booking and preserves availability', async () => {
    const oldDate = new Date(Date.now() - 2 * 86_400_000).toISOString().slice(0, 10);
    const pastId = prefix + '-past';
    const time = '02:30';
    const slotId = prefix + '-slot';
    const reservationId = doctorId + '_' + oldDate + '_' + time;
    const saved = {
      patientId: uid, doctorId, doctorName: 'Dr. Fixture', date: oldDate, time,
      consultationType: 'In-person', fee: 2700, status: 'Confirmed', reservationId, slotId,
    };
    const reservation = { appointmentId: pastId, doctorId, date: oldDate, time };
    const slot = { doctorId, capacity: 1, bookedCount: 1 };
    const reservationDoc = admin.doc('appointmentReservations/' + reservationId);
    const slotDoc = admin.doc('doctorSlots/' + slotId);
    const medicalDoc = admin.doc('medicalRecords/' + prefix);
    const medicalRecord = { patientId: uid, title: 'Fixture history', category: 'Clinical notes', details: 'Fixture record', updatedAt: '2026-12-01' };
    await Promise.all([
      admin.doc('appointments/' + pastId).create(saved),
      reservationDoc.create(reservation),
      slotDoc.create(slot),
      medicalDoc.create(medicalRecord),
    ]);
    const appointmentRef = (client, id = pastId) => firestore.doc(client.db, 'appointments', id);
    const archive = () => ({ hiddenFromHistoryAt: firestore.serverTimestamp() });
    for (const outsider of [b, guest]) {
      await assert.rejects(firestore.updateDoc(appointmentRef(outsider), archive()), permissionDenied);
    }
    await assert.rejects(firestore.updateDoc(appointmentRef(a), { ...archive(), status: 'Completed' }), permissionDenied);
    await assert.rejects(firestore.updateDoc(appointmentRef(a), { hiddenFromHistoryAt: new Date(0) }), permissionDenied);
    await assert.rejects(firestore.deleteDoc(appointmentRef(a)), permissionDenied);
    assert.equal(await appointments.isTimeReserved(doctorId, oldDate, time), true);
    await appointments.hideAppointmentFromHistory(pastId);
    await appointments.hideAppointmentFromHistory(pastId);
    const { hiddenFromHistoryAt, ...original } = (await firestore.getDocFromServer(appointmentRef(a))).data();
    assert.ok(hiddenFromHistoryAt instanceof firestore.Timestamp);
    assert.deepEqual(original, saved);
    assert.deepEqual((await reservationDoc.get()).data(), reservation);
    assert.deepEqual((await slotDoc.get()).data(), slot);
    assert.deepEqual((await medicalDoc.get()).data(), medicalRecord);
    assert.equal(await appointments.isTimeReserved(doctorId, oldDate, time), true);
    await assert.rejects(firestore.updateDoc(appointmentRef(a), { hiddenFromHistoryAt: firestore.deleteField() }), permissionDenied);

    const restarted = client('after-archive');
    await signInWithEmailAndPassword(restarted.auth, a.auth.currentUser.email, 'Fixture-only-testing-371!');
    const { watchPatientAppointments } = restarted.load('@/services/appointments');
    const reopened = await observeFromServer(watchPatientAppointments, uid, (items) => items.find(({ id }) => id === pastId));
    assert.equal(reopened.hiddenFromHistoryAt, hiddenFromHistoryAt.toDate().toISOString());

    const justStarted = new Date(Date.now() + (330 - 5) * 60_000).toISOString();
    const cases = [
      ['upcoming', { date, time: '09:00' }, false],
      ['started-recently', { date: justStarted.slice(0, 10), time: justStarted.slice(11, 16) }, false],
      ['explicit-end-pending', { time: 'legacy', startsAt: new Date(Date.now() - 31 * 60_000), endsAt: new Date(Date.now() + 30 * 60_000) }, false],
      ['legacy-label', { time: '12:30 PM' }, true],
      ['completed', { date, status: 'Completed' }, true],
    ];
    for (const [name, fields, canHide] of cases) {
      const id = prefix + '-' + name;
      await admin.doc('appointments/' + id).create({ ...saved, ...fields });
      await assert.rejects(firestore.deleteDoc(appointmentRef(a, id)), permissionDenied);
      if (canHide) {
        await appointments.hideAppointmentFromHistory(id);
        assert.ok((await firestore.getDocFromServer(appointmentRef(a, id))).data().hiddenFromHistoryAt instanceof firestore.Timestamp);
      } else {
        await assert.rejects(appointments.hideAppointmentFromHistory(id), { code: 'failed-precondition' });
        await assert.rejects(firestore.updateDoc(appointmentRef(a, id), archive()), permissionDenied);
      }
    }
    await assert.rejects(firestore.deleteDoc(appointmentRef(a, requestId)), permissionDenied);
    await appointments.hideAppointmentFromHistory(requestId);
    assert.equal((await firestore.getDocFromServer(appointmentRef(a, requestId))).data().status, 'Cancelled');
  });
});
