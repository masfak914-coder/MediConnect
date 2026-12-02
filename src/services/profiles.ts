import type { User } from 'firebase/auth';
import { doc, getDocFromServer, runTransaction, serverTimestamp, updateDoc, type DocumentData } from 'firebase/firestore';

import { firestore } from '@/firebase/config';
import type { AppUser } from '@/types/models';

export type PatientDetails = Pick<AppUser, 'name' | 'phone'>;

export function validatePatientDetails({ name, phone }: PatientDetails): PatientDetails {
  const fullName = name.trim();
  const phoneNumber = phone.trim().replace(/[\s()-]/g, '');
  if (fullName.length < 2 || fullName.length > 100) throw new Error('Enter a full name between 2 and 100 characters.');
  if (!/^\+?[0-9]{7,15}$/.test(phoneNumber)) throw new Error('Enter a phone number with 7 to 15 digits.');
  return { name: fullName, phone: phoneNumber };
}

function requireFirestore() {
  if (!firestore) throw new Error('Firebase is not configured. Check your project settings and restart MediConnect.');
  return firestore;
}

function toPatient(account: User, data: DocumentData): AppUser {
  return {
    uid: account.uid,
    email: account.email ?? '',
    name: typeof data.name === 'string' ? data.name : account.displayName ?? 'Patient',
    phone: typeof data.phone === 'string' ? data.phone : '',
    mode: 'firebase',
  };
}

export async function loadPatientProfile(account: User): Promise<AppUser | null> {
  const snapshot = await getDocFromServer(doc(requireFirestore(), 'patients', account.uid));
  return snapshot.exists() ? toPatient(account, snapshot.data()) : null;
}

export async function createPatientProfile(account: User, input: PatientDetails): Promise<AppUser> {
  const details = validatePatientDetails(input);
  const email = account.email;
  if (!email) throw new Error('An email address is required to set up your patient profile.');
  const database = requireFirestore();
  const patient = doc(database, 'patients', account.uid);
  return runTransaction(database, async (transaction) => {
    const existing = await transaction.get(patient);
    if (existing.exists()) return toPatient(account, existing.data());
    transaction.set(patient, { ...details, uid: account.uid, email, createdAt: serverTimestamp() });
    return toPatient(account, details);
  });
}

export async function savePatientProfile(user: AppUser, input: PatientDetails): Promise<PatientDetails> {
  const changes = validatePatientDetails(input);
  await updateDoc(doc(requireFirestore(), 'patients', user.uid), changes);
  return changes;
}
