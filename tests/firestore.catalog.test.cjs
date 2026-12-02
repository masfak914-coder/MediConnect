/* global __dirname */
const assert = require('node:assert/strict');
const { execFileSync } = require('node:child_process');
const { join } = require('node:path');
const { test } = require('node:test');
const { initializeApp: initializeAdminApp, deleteApp: deleteAdminApp } = require('firebase-admin/app');
const { getFirestore: getAdminFirestore } = require('firebase-admin/firestore');
const { initializeApp, deleteApp } = require('firebase/app');
const { connectAuthEmulator, createUserWithEmailAndPassword, getAuth } = require('firebase/auth');
const {
  collection, connectFirestoreEmulator, deleteDoc, doc, getDocFromServer, getDocsFromServer,
  getFirestore, onSnapshot, query, setDoc, updateDoc, where,
} = require('firebase/firestore');

const projectId = 'demo-mediconnect';
const config = { projectId, apiKey: 'local-emulator-key' };
const firestoreAddress = process.env.FIRESTORE_EMULATOR_HOST;
const authAddress = process.env.FIREBASE_AUTH_EMULATOR_HOST;
const catalogCollections = ['doctors', 'hospitals', 'healthcareServices', 'healthTips', 'faqs'];

function runSeed(args) {
  return execFileSync(process.execPath, [join(__dirname, '../scripts/seedFirestore.js'), ...args], {
    encoding: 'utf8',
    timeout: 30_000,
  });
}

function observe(ref, check, change) {
  return new Promise((resolve, reject) => {
    let started = false;
    const deadline = setTimeout(() => {
      stop();
      reject(new Error('Timed out waiting for a Firestore catalog update.'));
    }, 10_000);
    function finish(error) {
      clearTimeout(deadline);
      stop();
      if (error) reject(error);
      else resolve();
    }
    const stop = onSnapshot(ref, { includeMetadataChanges: true }, (snapshot) => {
      if (snapshot.metadata.fromCache) return;
      if (!started) {
        started = true;
        void change(snapshot).catch(finish);
      } else if (check(snapshot)) finish();
    }, finish);
  });
}

test('emulator preserves existing seed data, streams catalog reads, and denies patient writes', {
  timeout: 60_000,
  skip: !firestoreAddress && !authAddress ? 'Run under Firebase emulators:exec to exercise rules.' : false,
}, async () => {
  const loopback = /^(?:localhost|127\.0\.0\.1):[0-9]+$/;
  assert.ok(loopback.test(firestoreAddress ?? '') && loopback.test(authAddress ?? ''),
    'Run this suite with the Firestore and Auth emulators on loopback and --project demo-mediconnect.');

  const [host, port] = firestoreAddress.split(':');
  const adminApp = initializeAdminApp({ projectId });
  const admin = getAdminFirestore(adminApp);
  const guestApp = initializeApp(config, 'catalog-guest');
  const patientApp = initializeApp(config, 'catalog-patient');
  const guest = getFirestore(guestApp);
  const patient = getFirestore(patientApp);
  connectFirestoreEmulator(guest, host, Number(port));
  connectFirestoreEmulator(patient, host, Number(port));

  try {
    await admin.doc('healthServices/blood-glucose').set({ name: 'Legacy glucose test', price: 925, description: 'Existing service' });
    await admin.doc('doctors/dr-n-perera').set({ name: 'Existing doctor', specialty: 'General Medicine', fee: 2750, hospitalId: 'central-medical' });
    const preview = runSeed(['--dry-run', '--check-existing', '--project', projectId]);
    assert.match(preview, /Skip existing doctors\/dr-n-perera/);
    assert.equal((await admin.doc('healthcareServices/blood-glucose').get()).exists, false);
    const applied = runSeed(['--apply', '--project', projectId, '--confirm-project', projectId]);
    assert.match(applied, /Total: 0 planned, 17 created, 1 skipped, 0 failed/);
    const repeated = runSeed(['--apply', '--project', projectId, '--confirm-project', projectId]);
    assert.match(repeated, /Total: 0 planned, 0 created, 18 skipped, 0 failed/);
    assert.equal((await admin.doc('healthcareServices/blood-glucose').get()).data().price, 925);
    assert.equal((await admin.doc('doctors/dr-n-perera').get()).data().fee, 2750);

    const auth = getAuth(patientApp);
    connectAuthEmulator(auth, `http://${authAddress}`, { disableWarnings: true });
    const registration = await createUserWithEmailAndPassword(auth, `catalog-${Date.now()}@example.test`, 'Local-Catalog-Pass-456!');
    assert.ok(registration.user.uid);

    const clinicDate = new Date(Date.now() + 7 * 86_400_000).toISOString().slice(0, 10);
    const slotStart = Date.parse(`${clinicDate}T09:00:00+05:30`);
    const slotId = `dr-n-perera_${slotStart / 1000}`;
    const seedSlot = () => execFileSync(process.execPath, [join(__dirname, '../scripts/doctorSlots.cjs'),
      '--apply', '--project', projectId, '--confirm-project', projectId, '--publish-schedule',
      '--date', clinicDate, '--slot', 'dr-n-perera@09:00'], { encoding: 'utf8', timeout: 30_000 });
    assert.match(seedSlot(), /1 schedule entries published, 0 skipped/);
    assert.match(seedSlot(), /0 schedule entries published, 1 skipped/);
    const schedulePath = 'doctors/dr-n-perera/publishedDoctorSlots';
    const published = await getDocsFromServer(collection(patient, schedulePath));
    assert.deepEqual(published.docs.map((entry) => entry.id), [slotId]);
    const slot = published.docs[0].data();
    assert.deepEqual(Object.keys(slot).sort(), ['consultationTypes', 'endsAt', 'startsAt']);
    assert.equal(slot.startsAt.toMillis(), slotStart);
    await assert.rejects(getDocFromServer(doc(patient, 'doctorSlots', slotId)), { code: 'permission-denied' });
    await assert.rejects(getDocsFromServer(collection(guest, schedulePath)), { code: 'permission-denied' });
    await assert.rejects(updateDoc(doc(patient, schedulePath, slotId), { remaining: 2 }), { code: 'permission-denied' });

    for (const name of ['appointments', 'notifications']) {
      const own = query(collection(patient, name), where('patientId', '==', registration.user.uid));
      const other = query(collection(patient, name), where('patientId', '==', 'different-test-patient'));
      const signedOut = query(collection(guest, name), where('patientId', '==', registration.user.uid));
      assert.equal((await getDocsFromServer(own)).empty, true);
      await assert.rejects(getDocsFromServer(other), { code: 'permission-denied' });
      await assert.rejects(getDocsFromServer(signedOut), { code: 'permission-denied' });
      await assert.rejects(getDocsFromServer(collection(patient, name)), { code: 'permission-denied' });
      await assert.rejects(setDoc(doc(patient, name, 'denied-write'), { patientId: registration.user.uid }), { code: 'permission-denied' });
    }

    for (const name of catalogCollections) {
      const listings = await getDocsFromServer(collection(guest, name));
      assert.ok(!listings.empty, `${name} should allow a guest listing`);
      const ref = doc(patient, name, listings.docs[0].id);
      assert.equal((await getDocFromServer(ref)).exists(), true);
      await assert.rejects(setDoc(doc(guest, name, 'denied-guest-write'), { isActive: true }), { code: 'permission-denied' });
      await assert.rejects(setDoc(doc(patient, name, 'denied-write'), { isActive: true }), { code: 'permission-denied' });
      await assert.rejects(updateDoc(ref, { isActive: false }), { code: 'permission-denied' });
      await assert.rejects(deleteDoc(ref), { code: 'permission-denied' });
    }
    await assert.rejects(getDocFromServer(doc(patient, 'private-catalog', 'hidden')), { code: 'permission-denied' });

    await observe(doc(patient, 'doctors', 'dr-n-perera'),
      (snapshot) => snapshot.data()?.fee === 3200,
      async (initial) => {
        assert.equal(initial.data().fee, 2750);
        await admin.doc('doctors/dr-n-perera').update({ fee: 3200 });
      });
    await observe(doc(patient, 'doctors', 'dr-n-perera'),
      (snapshot) => snapshot.data()?.isActive === false,
      async () => { await admin.doc('doctors/dr-n-perera').update({ isActive: false }); });
    await observe(collection(patient, 'hospitals'),
      (snapshot) => snapshot.docs.some((entry) => entry.id === 'new-test-hospital'),
      async () => { await admin.doc('hospitals/new-test-hospital').create({ name: 'New test hospital', city: 'Galle', isActive: true }); });
  } finally {
    await Promise.all([deleteApp(guestApp), deleteApp(patientApp), admin.terminate()]);
    await deleteAdminApp(adminApp);
  }
});
