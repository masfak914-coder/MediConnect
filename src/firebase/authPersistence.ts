import AsyncStorage from '@react-native-async-storage/async-storage';
import { getAuth, getReactNativePersistence, initializeAuth } from 'firebase/auth';
import type { FirebaseApp, FirebaseError } from 'firebase/app';

export function createFirebaseAuth(app: FirebaseApp) {
  try {
    return initializeAuth(app, { persistence: getReactNativePersistence(AsyncStorage) });
  } catch (error) {
    if (isAlreadyInitialized(error)) return getAuth(app);
    throw error;
  }
}

function isAlreadyInitialized(error: unknown): error is FirebaseError {
  return error instanceof Error
    && 'code' in error
    && error.code === 'auth/already-initialized';
}
