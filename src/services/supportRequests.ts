import { addDoc, collection } from 'firebase/firestore';

import { firestore } from '@/firebase/config';

export async function submitSupportRequest(
  uid: string,
  message: string,
  email: string,
): Promise<string> {
  if (!firestore) throw new Error('Support requests are currently unavailable.');
  const request = await addDoc(collection(firestore, 'supportRequests'), {
    patientId: uid,
    email,
    message: message.trim(),
    createdAt: new Date().toISOString(),
  });
  return request.id;
}
