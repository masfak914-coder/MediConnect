import { doc, getDoc, setDoc } from 'firebase/firestore';

import { firestore } from '@/firebase/config';
import type { AppUser } from '@/types/models';

export async function loadPatientProfile(uid: string): Promise<Partial<AppUser>> {
  if (!firestore) return {};
  const snapshot = await getDoc(doc(firestore, 'patients', uid));
  return snapshot.exists() ? snapshot.data() as Partial<AppUser> : {};
}

export async function savePatientProfile(
  user: AppUser,
  changes: Pick<AppUser, 'name' | 'phone'>,
): Promise<void> {
  if (!firestore || user.mode !== 'firebase') return;
  await setDoc(doc(firestore, 'patients', user.uid), changes, { merge: true });
}
