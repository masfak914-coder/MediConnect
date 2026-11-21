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
import { demoMedicalRecords } from '@/data/demo';
import type { MedicalRecord } from '@/types/models';

export async function listMedicalHistory(uid: string): Promise<MedicalRecord[]> {
  if (!firestore) return demoMedicalRecords;
  const historyQuery = query(collection(firestore, 'medicalRecords'), where('patientId', '==', uid));
  const snapshot = await getDocs(historyQuery);
  return snapshot.docs.map((entry) => ({ id: entry.id, ...entry.data() }) as MedicalRecord);
}

export async function addMedicalRecord(
  uid: string,
  record: Omit<MedicalRecord, 'id'>,
): Promise<MedicalRecord> {
  if (!firestore) return { ...record, id: `record-${Date.now()}` };
  const entry = await addDoc(collection(firestore, 'medicalRecords'), { ...record, patientId: uid });
  return { ...record, id: entry.id };
}

export async function removeMedicalRecord(id: string): Promise<void> {
  if (firestore) await deleteDoc(doc(firestore, 'medicalRecords', id));
}
