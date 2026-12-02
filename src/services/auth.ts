import {
  createUserWithEmailAndPassword,
  sendPasswordResetEmail,
  signInWithEmailAndPassword,
  signOut,
} from 'firebase/auth';

import { firebaseAuth } from '@/firebase/config';

function requireAuth() {
  if (!firebaseAuth) throw new Error('Firebase is not configured. Check your project settings and restart MediConnect.');
  return firebaseAuth;
}

export function isValidEmail(email: string) {
  return /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email.trim());
}

export async function registerAccount(email: string, password: string) {
  const credential = await createUserWithEmailAndPassword(requireAuth(), email.trim().toLowerCase(), password);
  return credential.user;
}

export async function loginWithEmail(email: string, password: string): Promise<void> {
  await signInWithEmailAndPassword(requireAuth(), email.trim().toLowerCase(), password);
}

export async function requestPasswordReset(email: string): Promise<void> {
  try {
    await sendPasswordResetEmail(requireAuth(), email.trim().toLowerCase());
  } catch (error) {
    if (getErrorCode(error) !== 'auth/user-not-found') throw error;
  }
}

export async function logout(): Promise<void> {
  await signOut(requireAuth());
}

function getErrorCode(error: unknown) {
  return typeof error === 'object' && error !== null && 'code' in error ? error.code : undefined;
}

export function authErrorMessage(error: unknown, fallback: string) {
  const code = getErrorCode(error);
  switch (code) {
    case 'auth/invalid-credential':
    case 'auth/wrong-password':
    case 'auth/user-not-found':
      return 'Email or password is incorrect.';
    case 'auth/invalid-email':
      return 'Enter a valid email address.';
    case 'auth/email-already-in-use':
      return 'This email is already registered. Log in or reset your password.';
    case 'auth/weak-password':
    case 'auth/password-does-not-meet-requirements':
      return 'Choose a stronger password that meets the account password requirements.';
    case 'auth/too-many-requests':
      return 'Too many attempts. Wait a few minutes and try again.';
    case 'auth/network-request-failed':
    case 'unavailable':
      return 'Check your internet connection and try again.';
    case 'auth/user-disabled':
      return 'This account is disabled. Contact MediConnect support.';
    case 'auth/operation-not-allowed':
      return 'Email and password sign-in is unavailable. Contact MediConnect support.';
    case 'auth/invalid-api-key':
    case 'auth/app-not-authorized':
      return 'MediConnect could not connect to its Firebase project. Check the project settings.';
    default:
      return error instanceof Error && !code ? error.message : fallback;
  }
}
