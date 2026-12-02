import {
  addDoc,
  collection,
  deleteDoc,
  doc,
  getDocs,
  query,
  where,
} from 'firebase/firestore';

import { firestore } from '@/firebase/config';
import type { MedicalRecord } from '@/types/models';

export async function listMedicalHistory(uid: string): Promise<MedicalRecord[]> {
  if (!firestore) throw new Error('Medical history is currently unavailable.');
  const historyQuery = query(collection(firestore, 'medicalRecords'), where('patientId', '==', uid));
  const snapshot = await getDocs(historyQuery);
  return snapshot.docs.flatMap((entry) => {
    const { category, title, details, updatedAt } = entry.data();
    if (typeof category !== 'string' || typeof title !== 'string' || typeof details !== 'string') return [];
    return [{ id: entry.id, category, title, details, updatedAt: typeof updatedAt === 'string' ? updatedAt : '' }];
  });
}

export async function addMedicalRecord(
  uid: string,
  record: Omit<MedicalRecord, 'id'>,
): Promise<MedicalRecord> {
  if (!firestore) throw new Error('Medical history is currently unavailable.');
  const entry = await addDoc(collection(firestore, 'medicalRecords'), { ...record, patientId: uid });
  return { ...record, id: entry.id };
}

export async function removeMedicalRecord(id: string): Promise<void> {
  if (!firestore) throw new Error('Medical history is currently unavailable.');
  await deleteDoc(doc(firestore, 'medicalRecords', id));
}
