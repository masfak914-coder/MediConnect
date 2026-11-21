import { collection, getDocs } from 'firebase/firestore';

import { firestore } from '@/firebase/config';
import { healthServices } from '@/data/demo';
import type { HealthService } from '@/types/models';

export async function listHealthcareServices(): Promise<HealthService[]> {
  if (!firestore) return healthServices;
  const snapshot = await getDocs(collection(firestore, 'healthServices'));
  return snapshot.empty ? healthServices : snapshot.docs.map((entry) => ({
    id: entry.id,
    ...entry.data(),
  }) as HealthService);
}
