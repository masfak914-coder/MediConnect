import { getAuth } from 'firebase/auth';
import type { FirebaseApp } from 'firebase/app';

export function createFirebaseAuth(app: FirebaseApp) {
  return getAuth(app);
}
