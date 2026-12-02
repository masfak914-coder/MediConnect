const { parseArgs } = require('node:util');

const doctors = [
  { id: 'dr-n-perera', name: 'Dr. N. Perera', specialty: 'General Medicine', qualification: 'MBBS · Experienced general practitioner', hospitalId: 'central-medical', hospital: 'Central Medical Centre', fee: 2000, bio: 'A caring general practitioner focused on preventive care and helping patients make confident decisions about their health.', imageKey: 'dr-n-perera' },
  { id: 'dr-a-fernando', name: 'Dr. A. Fernando', specialty: 'Cardiology', qualification: 'MBBS, MD · Consultant cardiologist', hospitalId: 'lakeside-clinic', hospital: 'Lakeside Health Clinic', fee: 3500, bio: 'A cardiology consultant supporting patients with heart health, risk assessment and ongoing care.', imageKey: 'dr-a-fernando' },
  { id: 'dr-s-jayasinghe', name: 'Dr. S. Jayasinghe', specialty: 'Dermatology', qualification: 'MBBS, MD · Specialist dermatologist', hospitalId: 'central-medical', hospital: 'Central Medical Centre', fee: 2800, bio: 'A dermatologist with a patient-first approach to common skin, hair and nail concerns.', imageKey: 'dr-s-jayasinghe' },
  { id: 'dr-r-silva', name: 'Dr. R. Silva', specialty: 'Paediatrics', qualification: 'MBBS, DCH · Child health specialist', hospitalId: 'coastal-family', hospital: 'Coastal Family Clinic', fee: 2400, bio: 'A paediatrician providing friendly, practical care for children and their families.', imageKey: 'dr-r-silva' },
];

const hospitals = [
  { id: 'central-medical', name: 'Central Medical Centre', city: 'Colombo', address: '18 Ward Place, Colombo 07, Sri Lanka', phone: '+94 11 234 5678', services: ['Doctors', 'Lab tests', 'Health packages'], color: '#E5F0FF' },
  { id: 'lakeside-clinic', name: 'Lakeside Health Clinic', city: 'Colombo', address: '42 Gregory Road, Colombo 07, Sri Lanka', phone: '+94 11 245 6789', services: ['General consultations', 'Cardiology', 'Lab tests'], color: '#E6F5F2' },
  { id: 'coastal-family', name: 'Coastal Family Clinic', city: 'Galle', address: '7 Lighthouse Street, Galle, Sri Lanka', phone: '+94 91 223 4567', services: ['Family healthcare', 'Paediatrics', 'Health packages'], color: '#FFF2E5' },
];

const services = [
  { id: 'complete-blood-count', name: 'Complete blood count', category: 'Lab test', price: 1500, description: 'A common blood test that measures cells in your blood.' },
  { id: 'blood-glucose', name: 'Blood glucose test', category: 'Lab test', price: 800, description: 'A test that measures the amount of glucose in your blood.' },
  { id: 'basic-screening', name: 'Basic health screening', category: 'Health package', price: 6000, description: 'A routine health screening package for general wellbeing.' },
];

const healthTips = [
  { id: 'stay-hydrated', title: 'Stay hydrated', copy: 'Drink water regularly throughout the day to support good health.', icon: 'water', featured: true },
  { id: 'small-habits', title: 'Small habits, healthier days', copy: 'Stay active and keep hydrated.', icon: 'heart', featuredOnHome: true },
  { id: 'healthy-eating', title: 'Healthy eating', copy: 'Simple nutrition suggestions', icon: 'leaf' },
  { id: 'exercise-wellbeing', title: 'Exercise and wellbeing', copy: 'Build a healthy daily routine', icon: 'heart-pulse' },
  { id: 'seasonal-awareness', title: 'Seasonal awareness', copy: 'Learn about common health concerns', icon: 'heart' },
];

const faqs = [
  { id: 'booking', question: 'How do I book an appointment?', answer: 'Choose a doctor or service, select a date and time, then review and confirm the booking.' },
  { id: 'reschedule', question: 'Can I reschedule a booking?', answer: 'Yes. Open My appointments, choose Reschedule and select a new available date and time.' },
  { id: 'reminders', question: 'How do reminders work?', answer: 'Enable health reminders in Profile. A blue popup appears every five minutes while MediConnect stays active.' },
];

const catalog = { doctors, hospitals, healthcareServices: services, healthTips, faqs };

function samplePlan() {
  return Object.fromEntries(Object.entries(catalog).map(([name, records]) => [
    name,
    new Map(records.map(({ id, ...data }, index) => [id, { ...data, order: index + 1, isActive: true }])),
  ]));
}

async function addLegacyServices(db, records) {
  const imported = new Set();
  const failures = [];
  const legacyCollections = [
    ['healthServices', 'Lab test'],
    ['healthcarePackages', 'Health package'],
  ];

  for (const [collection, defaultCategory] of legacyCollections) {
    const snapshot = await db.collection(collection).get();
    for (const document of snapshot.docs) {
      const { id } = document;
      if (imported.has(id)) {
        console.log(`Duplicate legacy ID skipped: ${collection}/${id}`);
        continue;
      }

      const { name, category, price, description, order, isActive } = document.data();
      if (typeof name !== 'string' || typeof price !== 'number' || !Number.isFinite(price) || price < 0) {
        failures.push(`${collection}/${id}`);
        records.delete(id);
        console.error(`Invalid legacy service: ${collection}/${id}`);
        continue;
      }

      const sample = records.get(id);
      const position = typeof order === 'number' && Number.isFinite(order) ? order : sample?.order;
      records.set(id, {
        name,
        category: category === 'Lab test' || category === 'Health package' ? category : defaultCategory,
        price,
        description: typeof description === 'string' ? description : sample?.description ?? '',
        isActive: isActive !== false,
        ...(position === undefined ? {} : { order: position }),
      });
      imported.add(id);
    }
  }
  return failures;
}

async function main() {
  const { values } = parseArgs({
    args: process.argv.slice(2),
    options: {
      'dry-run': { type: 'boolean' },
      'check-existing': { type: 'boolean' },
      'catalog-only': { type: 'boolean' },
      apply: { type: 'boolean' },
      project: { type: 'string' },
      'confirm-project': { type: 'string' },
    },
  });
  const projectId = values.project ?? process.env.FIREBASE_PROJECT_ID;
  const apply = values.apply === true;
  const online = apply || values['check-existing'] === true;
  if (apply && values['dry-run']) throw new Error('Choose either --apply or --dry-run.');
  if (online && !projectId) throw new Error('Specify the Firebase project ID with --project.');
  if (apply && (!values.project || values['confirm-project'] !== values.project)) {
    throw new Error('Writes require --apply --project PROJECT_ID --confirm-project PROJECT_ID with matching project IDs.');
  }
  if (process.env.FIRESTORE_EMULATOR_HOST && online && !projectId.startsWith('demo-')) {
    throw new Error('Use a demo- project ID when FIRESTORE_EMULATOR_HOST is set.');
  }

  console.log(`Target: ${projectId ?? 'none selected'}`);
  console.log(apply ? 'Mode: create missing documents' : online ? 'Mode: read-only preview' : 'Mode: offline preview');
  const plan = samplePlan();
  let db;
  let adminApp;
  try {
    if (online) {
      const { initializeApp, applicationDefault } = require('firebase-admin/app');
      const { getFirestore } = require('firebase-admin/firestore');
      adminApp = initializeApp({ projectId, credential: applicationDefault() });
      db = getFirestore(adminApp);
    }
    const migrationFailures = db && !values['catalog-only'] ? await addLegacyServices(db, plan.healthcareServices) : [];
    const total = { planned: 0, created: 0, skipped: 0, failed: 0 };

    for (const [collection, records] of Object.entries(plan)) {
      const count = { planned: 0, created: 0, skipped: 0, failed: 0 };
      if (collection === 'healthcareServices') count.failed += migrationFailures.length;
      for (const [id, data] of records) {
        const path = `${collection}/${id}`;
        try {
          const document = db?.collection(collection).doc(id);
          if (apply) {
            await document.create(data);
            count.created++;
            console.log(`Created ${path}`);
          } else if (document && (await document.get()).exists) {
            count.skipped++;
            console.log(`Skip existing ${path}`);
          } else {
            count.planned++;
            console.log(`${online ? 'Would create' : 'Candidate'} ${path}`);
          }
        } catch (error) {
          if (apply && (error.code === 6 || error.code === 'already-exists')) {
            count.skipped++;
            console.log(`Skipped existing ${path}`);
          } else {
            count.failed++;
            console.error(`Failed ${path}: ${error.code ?? 'unknown error'}`);
          }
        }
      }
      console.log(`${collection}: ${count.planned} planned, ${count.created} created, ${count.skipped} skipped, ${count.failed} failed`);
      for (const key of Object.keys(total)) total[key] += count[key];
    }

    console.log(`Total: ${total.planned} planned, ${total.created} created, ${total.skipped} skipped, ${total.failed} failed`);
    if (total.failed) process.exitCode = 1;
  } finally {
    if (db) await db.terminate();
    if (adminApp) await require('firebase-admin/app').deleteApp(adminApp);
  }
}

main().catch((error) => {
  console.error('Firestore seed failed:', error.message);
  process.exitCode = 1;
});
