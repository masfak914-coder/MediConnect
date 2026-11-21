import { collection, getDocs } from 'firebase/firestore';

import { doctors } from '@/data/demo';
import { firestore } from '@/firebase/config';
import type { Doctor } from '@/types/models';

export async function listDoctors(): Promise<Doctor[]> {
  if (!firestore) return doctors;
  const snapshot = await getDocs(collection(firestore, 'doctors'));
  return snapshot.empty ? doctors : snapshot.docs.map((entry) => ({
    id: entry.id,
    ...entry.data(),
  }) as Doctor);
}
