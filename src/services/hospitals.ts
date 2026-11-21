import { collection, getDocs } from 'firebase/firestore';

import { hospitals } from '@/data/demo';
import { firestore } from '@/firebase/config';
import type { Hospital } from '@/types/models';

export async function listHospitals(): Promise<Hospital[]> {
  if (!firestore) return hospitals;
  const snapshot = await getDocs(collection(firestore, 'hospitals'));
  return snapshot.empty ? hospitals : snapshot.docs.map((entry) => ({
    id: entry.id,
    ...entry.data(),
  }) as Hospital);
}
