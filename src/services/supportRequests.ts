import { addDoc, collection } from 'firebase/firestore';

import { firestore } from '@/firebase/config';

export async function submitSupportRequest(
  uid: string,
  message: string,
  email: string,
): Promise<void> {
  if (firestore) {
    await addDoc(collection(firestore, 'supportRequests'), {
      patientId: uid,
      email,
      message: message.trim(),
      createdAt: new Date().toISOString(),
    });
  }
}
