/* global __dirname */
const { spawnSync } = require('node:child_process');
const { readFileSync } = require('node:fs');
const { join } = require('node:path');
const { parseArgs } = require('node:util');
const { deleteApp, initializeApp } = require('firebase/app');
const { collection, getDocs, getFirestore, limit, query, setLogLevel, where } = require('firebase/firestore/lite');

const sampleLimit = 50;
const textFields = (data, ...fields) => fields.every((field) => typeof data[field] === 'string');
const validPrice = (value) => typeof value === 'number' && Number.isFinite(value) && value >= 0;

const collections = [
  ['doctors', (data) => textFields(data, 'name', 'specialty', 'hospitalId') && validPrice(data.fee)],
  ['hospitals', (data) => textFields(data, 'name', 'city')],
  ['healthcareServices', (data) => textFields(data, 'name') && validPrice(data.price)
    && (data.category === 'Lab test' || data.category === 'Health package')],
  ['healthTips', (data) => textFields(data, 'title', 'copy')],
  ['faqs', (data) => textFields(data, 'question', 'answer')],
  ['healthServices'],
  ['healthcarePackages'],
];

async function withDeadline(operation) {
  let timer;
  try {
    const timeout = new Promise((_, reject) => {
      timer = setTimeout(() => reject(Object.assign(new Error(), { code: 'deadline-exceeded' })), 12_000);
    });
    return await Promise.race([operation, timeout]);
  } finally {
    clearTimeout(timer);
  }
}

function errorCode(error) {
  return typeof error?.code === 'string' && /^[a-z-]+(?:\/[a-z-]+)?$/.test(error.code) ? error.code : 'unknown';
}

async function inspect(db, name, valid, uid) {
  try {
    const path = collection(db, name);
    // Match the app's owner-scoped query, without Admin privileges or a date order.
    const target = uid ? query(path, where('patientId', '==', uid)) : query(path, limit(sampleLimit + 1));
    const snapshot = await withDeadline(getDocs(target));
    if (uid) return `${name}: ${snapshot.size} document(s) for the signed-in patient${snapshot.empty ? ' (empty)' : ''}`;
    const docs = snapshot.docs.slice(0, sampleLimit);
    const count = snapshot.size > sampleLimit ? `first ${sampleLimit} of more` : `${docs.length}`;
    if (!valid) return `${name} (legacy): ${count} document(s) read`;

    const active = docs.map((doc) => doc.data()).filter((data) => data.isActive !== false);
    const eligible = active.filter(valid).length;
    return `${name}: ${count} document(s) read; ${eligible} valid and active, ${docs.length - active.length} inactive, ${active.length - eligible} active with invalid fields`;
  } catch (error) {
    process.exitCode = 1;
    return `${name}: ${errorCode(error)}`;
  }
}

async function inspectPatient(app) {
  if (process.stdin.isTTY) throw Object.assign(new Error(), { code: 'missing-test-credentials' });
  const [email, password] = readFileSync(0, 'utf8').split('\n');
  if (!email?.trim() || !password) throw Object.assign(new Error(), { code: 'missing-test-credentials' });

  const { initializeAuth, inMemoryPersistence, signInWithEmailAndPassword } = require('firebase/auth');
  const auth = initializeAuth(app, { persistence: inMemoryPersistence });
  const { user } = await withDeadline(signInWithEmailAndPassword(auth, email.trim(), password));
  const db = getFirestore(app);
  const results = await Promise.all(['appointments', 'notifications'].map((name) => inspect(db, name, undefined, user.uid)));
  results.forEach((result) => console.log(result));
}

async function compareRules(projectId) {
  const { applicationDefault, deleteApp: deleteAdminApp, initializeApp: initializeAdminApp } = require('firebase-admin/app');
  const { getSecurityRules } = require('firebase-admin/security-rules');
  const app = initializeAdminApp({ projectId, credential: applicationDefault() });
  try {
    const ruleset = await withDeadline(getSecurityRules(app).getFirestoreRuleset());
    const [source] = ruleset.source;
    if (ruleset.source.length !== 1) throw Object.assign(new Error(), { code: 'multiple-rules-sources' });
    const local = join(__dirname, '..', 'firestore.rules');
    console.log(`Deployed ruleset: ${ruleset.name}`);
    const diff = spawnSync('diff', ['-u', '-L', 'local/firestore.rules', '-L', 'deployed/firestore.rules', local, '-'], {
      input: source.content, encoding: 'utf8',
    });
    if (diff.status === 0) console.log('Deployed rules exactly match local firestore.rules.');
    else if (diff.status === 1) process.stdout.write(diff.stdout);
    else throw Object.assign(new Error(), { code: 'rules-comparison-failed' });
  } finally {
    await deleteAdminApp(app);
  }
}

async function main() {
  const { values } = parseArgs({
    args: process.argv.slice(2),
    options: { rules: { type: 'boolean' }, patient: { type: 'boolean' } },
  });
  if (values.rules && values.patient) throw Object.assign(new Error(), { code: 'choose-one-check' });
  const projectId = process.env.EXPO_PUBLIC_FIREBASE_PROJECT_ID;
  if (!projectId || !/^[a-z][a-z0-9-]+$/.test(projectId)) {
    throw Object.assign(new Error(), { code: 'missing-project-id' });
  }
  if (values.rules) {
    console.log(`Project ${projectId} · (default) · deployed rules comparison`);
    await compareRules(projectId);
    return;
  }

  const apiKey = process.env.EXPO_PUBLIC_FIREBASE_API_KEY;
  const authDomain = process.env.EXPO_PUBLIC_FIREBASE_AUTH_DOMAIN;
  const appId = process.env.EXPO_PUBLIC_FIREBASE_APP_ID;
  if (!apiKey || !authDomain || !appId) throw Object.assign(new Error(), { code: 'incomplete-client-configuration' });

  setLogLevel('silent');
  const app = initializeApp({ apiKey, authDomain, projectId, appId });
  try {
    if (values.patient) {
      console.log(`Project ${projectId} · (default) · signed-in patient check`);
      await inspectPatient(app);
      return;
    }
    const db = getFirestore(app);
    console.log('Signed-out catalog check for the configured project. No writes or document contents.');
    const results = await Promise.all(collections.map(([name, valid]) => inspect(db, name, valid)));
    results.forEach((result) => console.log(result));
  } finally {
    await deleteApp(app);
  }
}

main().catch((error) => {
  console.error(`Firestore check failed: ${errorCode(error)}`);
  process.exitCode = 1;
});
