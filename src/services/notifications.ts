import { collection, getDocs, query, where } from 'firebase/firestore';

import { demoNotifications } from '@/data/demo';
import { firestore } from '@/firebase/config';
import type { AppNotification } from '@/types/models';

export async function listNotifications(uid?: string): Promise<AppNotification[]> {
  if (firestore && uid) {
    const noticesQuery = query(collection(firestore, 'notifications'), where('patientId', '==', uid));
    const snapshot = await getDocs(noticesQuery);
    return snapshot.docs.map((entry) => ({ id: entry.id, ...entry.data() }) as AppNotification);
  }
  return demoNotifications;
}
