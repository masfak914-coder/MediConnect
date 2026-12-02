const assert = require('node:assert/strict');
const { test } = require('node:test');
const { initializeApp: initializeAdmin, deleteApp: deleteAdmin } = require('firebase-admin/app');
const { getFirestore: getAdminFirestore, Timestamp } = require('firebase-admin/firestore');
const { initializeApp, deleteApp } = require('firebase/app');
const { connectAuthEmulator, getAuth, createUserWithEmailAndPassword, signInWithEmailAndPassword } = require('firebase/auth');
const { collection, connectFirestoreEmulator, deleteDoc, doc, getDocFromServer, getDocsFromServer, getFirestore,
  query, setDoc, updateDoc, where } = require('firebase/firestore');
const { connectFunctionsEmulator, getFunctions, httpsCallable } = require('firebase/functions');

const projectId = 'demo-mediconnect';
const hub = process.env.FIREBASE_EMULATOR_HUB;
const authAddress = process.env.FIREBASE_AUTH_EMULATOR_HOST;
const firestoreAddress = process.env.FIRESTORE_EMULATOR_HOST;

test('emulated callables persist bookings, enforce capacity and privacy, and deliver alerts', {
  timeout: 90_000,
  skip: !hub || !authAddress || !firestoreAddress ? 'Requires Firebase emulators:exec with auth, firestore and functions.' : false,
}, async (context) => {
  const isLoopback = (address) => /^(127\.0\.0\.1|localhost):[0-9]+$/.test(address);
  assert.ok(isLoopback(hub) && isLoopback(authAddress) && isLoopback(firestoreAddress));
  assert.equal(process.env.GCLOUD_PROJECT, projectId);
  const response = await fetch('http://' + hub + '/emulators', { signal: AbortSignal.timeout(3000) });
  assert.equal(response.status, 200);
  const { functions } = await response.json();
  if (!functions) {
    context.skip('Functions emulator is not running.');
    return;
  }
  assert.ok(isLoopback(functions.host + ':' + functions.port));

  const [host, port] = firestoreAddress.split(':');
  const adminApp = initializeAdmin({ projectId }, 'booking-tests');
  const admin = getAdminFirestore(adminApp);
  const clients = [];
  const run = Date.now().toString(36);
  function client(label) {
    const app = initializeApp({ projectId, apiKey: 'local-emulator-key' }, 'booking-' + label);
    clients.push(app);
    const auth = getAuth(app);
    const db = getFirestore(app);
    const endpoint = getFunctions(app);
    connectAuthEmulator(auth, 'http://' + authAddress, { disableWarnings: true });
    connectFirestoreEmulator(db, host, Number(port));
    connectFunctionsEmulator(endpoint, functions.host, functions.port);
    const call = async (name, data) => (await httpsCallable(endpoint, name, { timeout: 20_000 })(data)).data;
    return { auth, db, call };
  }

  try {
    const a = client('a');
    const b = client('b');
    const guest = client('guest');
    const emailA = 'bookings-a-' + run + '@example.test';
    const emailB = 'bookings-b-' + run + '@example.test';
    const password = 'Fixture-only-auth-314!';
    const [{ user: patientA }, { user: patientB }] = await Promise.all([
      createUserWithEmailAndPassword(a.auth, emailA, password), createUserWithEmailAndPassword(b.auth, emailB, password),
    ]);
    const doctorId = 'booking-doctor-' + run;
    const hospitalId = 'booking-hospital-' + run;
    const firstId = 'booking-first-' + run;
    const nextId = 'booking-next-' + run;
    const startsAt = Math.floor(Date.now() / 60_000) * 60_000 + 3_600_000;
    const newStart = startsAt + 3_600_000;
    const slot = (start) => ({
      doctorId, startsAt: Timestamp.fromMillis(start), endsAt: Timestamp.fromMillis(start + 1_800_000),
      consultationTypes: ['In-person'], active: true, capacity: 1, remaining: 1,
    });
    await Promise.all([
      admin.doc('doctors/' + doctorId).set({ name: 'Booking clinician', hospitalId, specialty: 'General Medicine', fee: 3100, isActive: true }),
      admin.doc('hospitals/' + hospitalId).set({ name: 'Booking hospital', city: 'Colombo', isActive: true }),
      admin.doc('doctorSlots/' + firstId).set(slot(startsAt)),
      admin.doc('doctorSlots/' + nextId).set(slot(newStart)),
    ]);
    const endpoint = 'listDoctorAvailability';
    await assert.rejects(guest.call(endpoint, { doctorId }), { code: 'functions/unauthenticated' });
    const availability = await a.call(endpoint, { doctorId });
    assert.deepEqual(availability.slots.map(({ id }) => id), [firstId, nextId]);

    const request = { doctorId, slotId: firstId, consultationType: 'In-person', requestId: 'initial-booking' };
    await assert.rejects(guest.call('createAppointment', request), { code: 'functions/unauthenticated' });
    const tries = await Promise.allSettled([a.call('createAppointment', request), b.call('createAppointment', request)]);
    const index = tries.findIndex((result) => result.status === 'fulfilled');
    assert.notEqual(index, -1);
    assert.equal(tries[1 - index].reason.code, 'functions/failed-precondition');
    const winner = index === 0 ? a : b;
    const other = index === 0 ? b : a;
    const uid = index === 0 ? patientA.uid : patientB.uid;
    const { appointmentId } = tries[index].value;
    assert.deepEqual(await winner.call('createAppointment', request), { appointmentId });
    const reservation = doc(winner.db, 'appointments', appointmentId);
    const saved = await getDocFromServer(reservation);
    assert.equal(saved.data().patientId, uid);
    assert.equal(saved.data().hospitalId, hospitalId);
    assert.equal(saved.data().fee, 3100);
    assert.equal(saved.data().startsAt.toMillis(), startsAt);

    const restarted = client('restart');
    await signInWithEmailAndPassword(restarted.auth, index === 0 ? emailA : emailB, password);
    const ownerList = (db, name) => query(collection(db, name), where('patientId', '==', uid));
    assert.equal((await getDocsFromServer(ownerList(restarted.db, 'appointments'))).size, 1);
    await assert.rejects(getDocFromServer(doc(other.db, 'appointments', appointmentId)), { code: 'permission-denied' });
    await assert.rejects(getDocsFromServer(ownerList(other.db, 'notifications')), { code: 'permission-denied' });
    const notes = await getDocsFromServer(ownerList(winner.db, 'notifications'));
    assert.equal(notes.size, 1);
    await assert.rejects(getDocFromServer(doc(other.db, 'notifications', notes.docs[0].id)), { code: 'permission-denied' });
    await assert.rejects(updateDoc(reservation, { status: 'Cancelled' }), { code: 'permission-denied' });
    await assert.rejects(setDoc(doc(winner.db, 'appointments', 'direct-' + run), { patientId: uid }), { code: 'permission-denied' });
    await assert.rejects(updateDoc(doc(winner.db, 'doctorSlots', firstId), { remaining: 5 }), { code: 'permission-denied' });
    await assert.rejects(getDocFromServer(doc(winner.db, 'doctorSlots', firstId)), { code: 'permission-denied' });
    await assert.rejects(updateDoc(doc(winner.db, 'doctors', doctorId), { fee: 1 }), { code: 'permission-denied' });

    const cancel = { operation: 'cancel', appointmentId, requestId: 'cancel-booking' };
    await assert.rejects(other.call('changeAppointment', cancel), { code: 'functions/not-found' });
    const move = { operation: 'reschedule', appointmentId, slotId: nextId, expectedStartsAt: startsAt, requestId: 'move-booking' };
    assert.deepEqual(await winner.call('changeAppointment', move), { appointmentId });
    assert.equal((await admin.doc('doctorSlots/' + firstId).get()).data().remaining, 1);
    assert.equal((await admin.doc('doctorSlots/' + nextId).get()).data().remaining, 0);
    assert.equal((await getDocFromServer(reservation)).data().startsAt.toMillis(), newStart);
    await winner.call('changeAppointment', cancel);
    await winner.call('changeAppointment', { ...cancel, requestId: 'cancel-booking-again' });
    assert.equal((await admin.doc('doctorSlots/' + nextId).get()).data().remaining, 1);
    assert.equal((await getDocFromServer(reservation)).data().status, 'Cancelled');
    const notices = await getDocsFromServer(ownerList(winner.db, 'notifications'));
    assert.deepEqual(notices.docs.map((entry) => entry.data().title).sort(), [
      'Appointment cancelled', 'Appointment rescheduled', 'Booking confirmed',
    ]);
    const confirmation = notices.docs.find((entry) => entry.data().title === 'Booking confirmed');
    await deleteDoc(confirmation.ref);
    assert.deepEqual(await winner.call('createAppointment', request), { appointmentId });
    assert.equal((await admin.doc(confirmation.ref.path).get()).exists, false);
    assert.equal((await getDocsFromServer(ownerList(restarted.db, 'notifications'))).size, 2);
    assert.equal((await getDocFromServer(reservation)).data().status, 'Cancelled');
  } finally {
    await Promise.all(clients.map((app) => deleteApp(app)));
    await admin.terminate();
    await deleteAdmin(adminApp);
  }
});
