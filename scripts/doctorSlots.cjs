const { parseArgs } = require('node:util');

const clinicOffset = '+05:30';
const minute = 60_000;
const day = 24 * 60 * minute;
const consultationTypes = ['In-person', 'Online'];

function integer(value, label) {
  const number = Number(value);
  if (!/^\d+$/.test(value) || !Number.isSafeInteger(number) || number < 1) throw new Error(`Use a valid ${label}.`);
  return number;
}

function planSlots({ date, slot, duration, capacity, consultation }) {
  const clinicDay = Date.parse(`${date}T00:00:00${clinicOffset}`);
  const dateCheck = new Date(`${date}T12:00:00Z`);
  if (!/^\d{4}-\d{2}-\d{2}$/.test(date) || !Number.isFinite(clinicDay)
    || !Number.isFinite(dateCheck.getTime()) || dateCheck.toISOString().slice(0, 10) !== date) {
    throw new Error('Use --date YYYY-MM-DD for a Sri Lanka clinic date.');
  }
  if (!slot?.length || slot.length > 40) throw new Error('Pass between 1 and 40 --slot DOCTOR_ID@HH:mm values.');
  const minutes = integer(duration, 'duration in minutes');
  const places = integer(capacity, 'capacity');
  const types = [...new Set(consultation ?? ['In-person'])];
  if (!types.every((type) => consultationTypes.includes(type))) {
    throw new Error('Consultations must be In-person or Online.');
  }
  const now = Date.now();
  const planned = [];
  for (const entry of slot) {
    const match = /^([A-Za-z0-9_-]{1,100})@((?:[01]\d|2[0-3]):[0-5]\d)$/.exec(entry);
    if (!match || /^__.*__$/.test(match[1])) throw new Error('Use --slot DOCTOR_ID@HH:mm with 24-hour Sri Lanka time.');
    const [, doctorId, time] = match;
    const start = Date.parse(`${date}T${time}:00${clinicOffset}`);
    const end = start + minutes * minute;
    if (start <= now || start > now + 60 * day || !Number.isFinite(new Date(end).getTime())) {
      throw new Error('Choose future slots within 60 days with a valid duration.');
    }
    if (planned.some((other) => other.doctorId === doctorId && other.start < end && other.end > start)) {
      throw new Error('Two requested slots overlap for the same doctor.');
    }
    planned.push({ id: `${doctorId}_${start / 1000}`, doctorId, start, end, consultationTypes: types, capacity: places });
  }
  return { clinicDay, planned };
}

async function main() {
  const { values } = parseArgs({ options: {
    project: { type: 'string' }, date: { type: 'string', default: '' },
    slot: { type: 'string', multiple: true }, duration: { type: 'string', default: '30' },
    capacity: { type: 'string', default: '1' }, consultation: { type: 'string', multiple: true },
    'dry-run': { type: 'boolean' }, 'check-existing': { type: 'boolean' },
    apply: { type: 'boolean' }, 'confirm-project': { type: 'string' }, 'publish-schedule': { type: 'boolean' },
  } });
  const { project, apply } = values;
  const checkExisting = values['check-existing'];
  const publish = values['publish-schedule'];
  if (!project || !/^[a-z][a-z0-9-]{4,29}$/.test(project)) throw new Error('Pass the Firebase project ID with --project.');
  if (apply && (values['dry-run'] || checkExisting || values['confirm-project'] !== project)) {
    throw new Error('Writes require --apply and a --confirm-project matching --project.');
  }
  if ((apply || checkExisting) && process.env.FIRESTORE_EMULATOR_HOST
    && (!project.startsWith('demo-') || !/^(?:127\.0\.0\.1|localhost):\d+$/.test(process.env.FIRESTORE_EMULATOR_HOST))) {
    throw new Error('Use a demo project and a loopback Firestore emulator.');
  }
  if ((apply || checkExisting) && project.startsWith('demo-') && !process.env.FIRESTORE_EMULATOR_HOST) {
    throw new Error('Demo projects require a loopback Firestore emulator.');
  }

  const { clinicDay, planned } = planSlots(values);
  const schedulePath = ({ doctorId, id }) => `doctors/${doctorId}/publishedDoctorSlots/${id}`;
  console.log(`Target ${project}/(default). Clinic date ${values.date} (Asia/Colombo). Mode: ${apply ? 'create-only' : 'read-only preview'}.`);
  for (const { id, doctorId, start, end, consultationTypes: types, capacity } of planned) {
    console.log(`doctorSlots/${id} ${JSON.stringify({
      doctorId, startsAt: new Date(start).toISOString(), endsAt: new Date(end).toISOString(),
      consultationTypes: types, capacity, remaining: capacity, active: true,
    })}`);
  }
  if (publish) {
    for (const slot of planned) console.log(`Published schedule candidate ${schedulePath(slot)}`);
  }
  if (!apply && !checkExisting) return;

  const { applicationDefault, initializeApp, deleteApp } = require('firebase-admin/app');
  const { getFirestore, Timestamp } = require('firebase-admin/firestore');
  const credential = applicationDefault();
  if (!process.env.FIRESTORE_EMULATOR_HOST) {
    try {
      await credential.getAccessToken();
    } catch {
      throw new Error('Local administrator credentials are unavailable. Sign in with gcloud auth application-default login.');
    }
  }
  const app = initializeApp({ projectId: project, credential });
  const db = getFirestore(app);
  const doctors = [...new Set(planned.map(({ doctorId }) => doctorId))];
  const slots = db.collection('doctorSlots');
  const doctorSlots = (id) => slots.where('doctorId', '==', id);
  try {
    if (!apply) {
      for (const doctorId of doctors) {
        const existing = await doctorSlots(doctorId).get();
        const forDay = existing.docs.filter((entry) => {
          const value = entry.get('startsAt');
          return value instanceof Timestamp && value.toMillis() >= clinicDay && value.toMillis() < clinicDay + day;
        });
        console.log(`${doctorId}: ${forDay.length} existing slot(s) with a timestamp on ${values.date}.`);
        for (const entry of forDay) {
          const data = entry.data();
          console.log(`  ${entry.id} ${data.startsAt.toDate().toISOString()} active=${data.active === true} remaining=${typeof data.remaining === 'number' ? data.remaining : 'invalid'}`);
        }
      }
      if (publish) {
        for (const entry of await db.getAll(...planned.map((slot) => db.doc(schedulePath(slot))))) {
          console.log(`${entry.ref.path}: ${entry.exists ? 'published' : 'missing'}`);
        }
      }
      return;
    }

    const { created, published } = await db.runTransaction(async (tx) => {
      const doctorDocs = await tx.getAll(...doctors.map((id) => db.collection('doctors').doc(id)));
      for (const doc of doctorDocs) {
        const provider = doc.data();
        if (!provider || provider.isActive === false || typeof provider.hospitalId !== 'string'
          || !provider.hospitalId || provider.hospitalId.includes('/') || typeof provider.fee !== 'number'
          || !Number.isFinite(provider.fee) || provider.fee < 0 || typeof provider.name !== 'string' || !provider.name.trim()
          || typeof provider.specialty !== 'string' || !provider.specialty.trim()) {
          throw new Error(`Doctor ${doc.id} is missing, inactive or incomplete.`);
        }
        const hospital = (await tx.get(db.collection('hospitals').doc(provider.hospitalId))).data();
        if (!hospital || hospital.isActive === false || typeof hospital.name !== 'string' || !hospital.name.trim()) {
          throw new Error(`Doctor ${doc.id} needs an active hospital.`);
        }
      }
      const existing = await tx.getAll(...planned.map(({ id }) => slots.doc(id)));
      const toCreate = planned.filter((_, index) => !existing[index].exists);
      for (const slot of toCreate) {
        if (slot.start <= Date.now()) throw new Error('A proposed slot has already started.');
        const schedule = await tx.get(doctorSlots(slot.doctorId));
        if (schedule.docs.some((entry) => {
          const { startsAt, endsAt } = entry.data();
          return startsAt instanceof Timestamp && endsAt instanceof Timestamp
            && startsAt.toMillis() < slot.end && endsAt.toMillis() > slot.start;
        })) throw new Error(`An existing appointment slot overlaps ${slot.id}. Choose a different time.`);
      }
      const newSlots = new Map(toCreate.map(({ id, doctorId, start, end, consultationTypes: types, capacity }) => [
        id, {
          doctorId, startsAt: Timestamp.fromMillis(start), endsAt: Timestamp.fromMillis(end),
          consultationTypes: types, capacity, remaining: capacity, active: true,
        },
      ]));
      let publications = [];
      if (publish) {
        const projections = await tx.getAll(...planned.map((slot) => db.doc(schedulePath(slot))));
        publications = planned.flatMap((slot, index) => {
          const data = newSlots.get(slot.id) ?? existing[index].data();
          if (projections[index].exists || !data || data.doctorId !== slot.doctorId || data.active !== true
            || !(data.startsAt instanceof Timestamp) || !(data.endsAt instanceof Timestamp)
            || data.startsAt.toMillis() !== slot.start || data.startsAt.toMillis() <= Date.now()
            || data.endsAt.toMillis() <= slot.start
            || !Number.isSafeInteger(data.capacity) || !Number.isSafeInteger(data.remaining)
            || data.remaining <= 0 || data.remaining > data.capacity
            || !Array.isArray(data.consultationTypes) || !data.consultationTypes.length
            || !data.consultationTypes.every((type) => consultationTypes.includes(type))) return [];
          const { startsAt, endsAt, consultationTypes: types } = data;
          return [{ ref: projections[index].ref, data: { startsAt, endsAt, consultationTypes: types } }];
        });
      }
      for (const [id, data] of newSlots) tx.create(slots.doc(id), data);
      for (const { ref, data } of publications) tx.create(ref, data);
      return { created: newSlots.size, published: publications.length };
    });
    console.log(`${created} created, ${planned.length - created} existing skipped.`);
    if (publish) console.log(`${published} schedule entries published, ${planned.length - published} skipped.`);
  } finally {
    await db.terminate();
    await deleteApp(app);
  }
}

main().catch((error) => {
  const code = error.code;
  console.error(code === undefined ? error.message : `Doctor slot operation failed (${code}).`);
  process.exitCode = 1;
});
