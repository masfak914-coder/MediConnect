
import { getApp, getApps, initializeApp, type FirebaseOptions } from 'firebase/app';
import { getFirestore, setLogLevel } from 'firebase/firestore';

import { createFirebaseAuth } from './authPersistence';

// The SDK transport logs include request URLs. Log sanitized read errors at the call site.
setLogLevel('silent');

const firebaseConfig: FirebaseOptions = {
  apiKey: process.env.EXPO_PUBLIC_FIREBASE_API_KEY,
  authDomain: process.env.EXPO_PUBLIC_FIREBASE_AUTH_DOMAIN,
  projectId: process.env.EXPO_PUBLIC_FIREBASE_PROJECT_ID,
  storageBucket: process.env.EXPO_PUBLIC_FIREBASE_STORAGE_BUCKET,
  messagingSenderId: process.env.EXPO_PUBLIC_FIREBASE_MESSAGING_SENDER_ID,
  appId: process.env.EXPO_PUBLIC_FIREBASE_APP_ID,
  measurementId: process.env.EXPO_PUBLIC_FIREBASE_MEASUREMENT_ID,
};

const isFirebaseConfigured = Boolean(
  firebaseConfig.apiKey
  && firebaseConfig.authDomain
  && firebaseConfig.projectId
  && firebaseConfig.appId,
);

const firebaseApp = isFirebaseConfigured
  ? getApps().some((app) => app.name === '[DEFAULT]')
    ? getApp()
    : initializeApp(firebaseConfig)
  : null;
const firebaseAuth = firebaseApp ? createFirebaseAuth(firebaseApp) : null;
const firestore = firebaseApp ? getFirestore(firebaseApp) : null;

export { firebaseApp, firebaseAuth, firestore };
