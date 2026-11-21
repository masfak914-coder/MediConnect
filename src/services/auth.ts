import {
  createUserWithEmailAndPassword,
  sendPasswordResetEmail,
  signInWithEmailAndPassword,
  signOut,
  updateProfile,
} from 'firebase/auth';
import { doc, setDoc } from 'firebase/firestore';

import { firebaseAuth, firestore } from '@/firebase/config';
import type { AppUser } from '@/types/models';

export async function registerAccount(input: {
  name: string;
  email: string;
  phone: string;
  password: string;
}): Promise<AppUser> {
  if (!firebaseAuth || !firestore) {
    return {
      uid: `demo-${Date.now()}`,
      name: input.name.trim(),
      email: input.email.trim().toLowerCase(),
      phone: input.phone.trim(),
      mode: 'demo',
    };
  }

  const credential = await createUserWithEmailAndPassword(
    firebaseAuth,
    input.email.trim().toLowerCase(),
    input.password,
  );
  await updateProfile(credential.user, { displayName: input.name.trim() });
  await setDoc(doc(firestore, 'patients', credential.user.uid), {
    uid: credential.user.uid,
    name: input.name.trim(),
    email: input.email.trim().toLowerCase(),
    phone: input.phone.trim(),
    createdAt: new Date().toISOString(),
  });

  return {
    uid: credential.user.uid,
    name: input.name.trim(),
    email: input.email.trim().toLowerCase(),
    phone: input.phone.trim(),
    mode: 'firebase',
  };
}

export async function loginWithEmail(email: string, password: string): Promise<AppUser> {
  if (!firebaseAuth) {
    throw new Error('Firebase is not configured. Choose Continue with Demo to enter the application.');
  }

  const credential = await signInWithEmailAndPassword(
    firebaseAuth,
    email.trim().toLowerCase(),
    password,
  );

  return {
    uid: credential.user.uid,
    name: credential.user.displayName ?? credential.user.email?.split('@')[0] ?? 'Patient',
    email: credential.user.email ?? email.trim(),
    phone: '',
    mode: 'firebase',
  };
}

export async function requestPasswordReset(email: string): Promise<void> {
  if (firebaseAuth) {
    await sendPasswordResetEmail(firebaseAuth, email.trim().toLowerCase());
  }
}

export async function logout(): Promise<void> {
  if (firebaseAuth) await signOut(firebaseAuth);
}
