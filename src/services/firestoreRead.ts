import { collection, onSnapshot, query, where, type DocumentData } from 'firebase/firestore';

import { firebaseAuth, firestore } from '@/firebase/config';

export type FirestoreListener<T> = (
  receive: (value: T, fromCache: boolean) => void,
  fail: (error: Error) => void,
) => () => void;

export type FirestoreFieldValidation = {
  field: string;
  expected: string;
  actual: unknown;
  reason: string;
};

type FirestoreValidationDiagnostic = {
  collection: string;
  documentId: string;
  field: string;
  expected: string;
  actual: string;
  reason: string;
};

function isFirestoreValidationDiagnostic(value: unknown): value is FirestoreValidationDiagnostic {
  return typeof value === 'object' && value !== null
    && 'collection' in value && typeof value.collection === 'string'
    && 'documentId' in value && typeof value.documentId === 'string'
    && 'field' in value && typeof value.field === 'string'
    && 'expected' in value && typeof value.expected === 'string'
    && 'actual' in value && typeof value.actual === 'string'
    && 'reason' in value && typeof value.reason === 'string';
}

export function firestoreReadError(code: string, message: string) {
  return Object.assign(new Error(message), { code });
}

function firestoreValueType(value: unknown) {
  if (value === undefined) return 'Missing';
  if (value === null) return 'Null';
  if (Array.isArray(value)) return 'Array';
  if (typeof value === 'string') return 'String';
  if (typeof value === 'number') return 'Number';
  if (typeof value === 'boolean') return 'Boolean';
  if (typeof value === 'object') return 'Map';
  return typeof value;
}

export function firestoreRecordError(
  collection: string,
  documentId: string,
  validation: FirestoreFieldValidation,
  message = 'This Firestore record has missing or invalid fields.',
) {
  const error = firestoreReadError('invalid-data', message);
  const diagnostic: FirestoreValidationDiagnostic = {
    collection,
    documentId,
    field: validation.field,
    expected: validation.expected,
    actual: firestoreValueType(validation.actual),
    reason: validation.reason,
  };
  return Object.assign(error, { diagnostic });
}

export function describeFirestoreReadError(error: unknown) {
  const code = typeof error === 'object' && error !== null && 'code' in error && typeof error.code === 'string'
    ? error.code.replace(/^(firestore|functions)\//, '')
    : 'unknown';
  const message = error instanceof Error ? error.message : 'Firestore read failed.';

  switch (code) {
    case 'permission-denied':
      return { code, message, feedback: 'Firestore rules denied access to this information.' };
    case 'unauthenticated':
      return { code, message, feedback: 'Sign in again to load your patient information.' };
    case 'failed-precondition':
      return { code, message, feedback: /\bindex\b/i.test(message)
        ? 'A required Firestore index is missing or still building.'
        : 'Firestore is currently unable to run this query.' };
    case 'deadline-exceeded':
    case 'unavailable':
      return { code, message, feedback: 'Could not reach Firestore. Check your connection and try again.' };
    case 'not-configured':
      return { code, message, feedback: 'Firebase configuration is missing. Check the app settings.' };
    case 'invalid-data':
      return { code, message, feedback: 'This Firestore record has missing or invalid fields.' };
    case 'not-found':
      return { code, message, feedback: 'This information is no longer available.' };
    default:
      return { code, message, feedback: 'Unable to load this information. Try again.' };
  }
}

export function logFirestoreReadError(source: string, error: unknown, uid?: string) {
  if (typeof __DEV__ === 'undefined' || !__DEV__) return;
  const { code, message } = describeFirestoreReadError(error);
  if (typeof error === 'object' && error !== null && 'diagnostic' in error) {
    const diagnostic = error.diagnostic;
    if (isFirestoreValidationDiagnostic(diagnostic)) {
      const safe = (value: unknown) => (typeof value === 'string' ? value : '')
        .split(/\r?\n/)[0]
        .replace(/https?:\/\/\S+/gi, '[URL omitted]')
        .replace(/AIza[\w-]{18,}/g, '[key omitted]')
        .replace(/\bBearer\s+[\w.-]+/gi, '[token omitted]')
        .replace(/\b[A-Z0-9._%+-]+@[A-Z0-9.-]+\.[A-Z]{2,}\b/gi, '[email omitted]')
        .replace(uid ? new RegExp(uid.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'), 'g') : /$^/, '[UID omitted]')
        .slice(0, 200);
      console.warn(`[Firestore ${source}] ${code}`, {
        Collection: safe(diagnostic.collection),
        Document: safe(diagnostic.documentId),
        Field: safe(diagnostic.field),
        Expected: safe(diagnostic.expected),
        Actual: safe(diagnostic.actual),
        Reason: safe(diagnostic.reason),
      });
      return;
    }
  }
  const safeMessage = (uid ? message.split(uid).join('[UID omitted]') : message)
    .split(/\r?\n/)[0]
    .replace(/https?:\/\/\S+/gi, '[URL omitted]')
    .replace(/AIza[\w-]{18,}/g, '[key omitted]')
    .replace(/\bBearer\s+[\w.-]+/gi, '[token omitted]')
    .replace(/\b[A-Z0-9._%+-]+@[A-Z0-9.-]+\.[A-Z]{2,}\b/gi, '[email omitted]')
    .slice(0, 300);
  console.warn(`[Firestore ${source}] ${code}: ${safeMessage}`);
}

export function watchPatientCollection<T>(
  name: string,
  uid: string,
  decode: (id: string, data: DocumentData, reportInvalid?: (validation: FirestoreFieldValidation) => void) => T | null,
  compare?: (left: T, right: T) => number,
): FirestoreListener<T[]> {
  return (receive, fail) => {
    const auth = firebaseAuth;
    if (!firestore || !auth) {
      fail(firestoreReadError('not-configured', 'Firebase is not configured for patient reads.'));
      return () => undefined;
    }
    if (!uid || auth.currentUser?.uid !== uid) {
      fail(firestoreReadError('unauthenticated', 'The authenticated UID does not match the patient query.'));
      return () => undefined;
    }

    const patientQuery = query(collection(firestore, name), where('patientId', '==', uid));
    return onSnapshot(patientQuery, { includeMetadataChanges: true }, (snapshot) => {
      // Auth can change before React has cleaned up the previous patient's listener.
      if (auth.currentUser?.uid !== uid) return;
      const items: T[] = [];
      const invalid: { id: string; validation?: FirestoreFieldValidation }[] = [];
      for (const entry of snapshot.docs) {
        const data = entry.data();
        if (data.patientId !== uid) continue;
        let validation: FirestoreFieldValidation | undefined;
        const decoded = decode(entry.id, data, (issue) => { validation ??= issue; });
        if (decoded !== null) items.push(decoded);
        else invalid.push({ id: entry.id, validation });
      }
      if (!snapshot.metadata.fromCache && items.length !== snapshot.size) {
        const firstInvalid = invalid[0];
        const error = firestoreRecordError(name, firstInvalid?.id ?? '[unknown]', firstInvalid?.validation ?? {
          field: 'record',
          expected: 'Valid patient record',
          actual: undefined,
          reason: 'Record validation failed without a field-specific result.',
        });
        if (!items.length) {
          fail(error);
          return;
        }
        logFirestoreReadError(name, error, uid);
      }
      if (compare) items.sort(compare);
      receive(items, snapshot.metadata.fromCache);
    }, (error) => {
      if (auth.currentUser?.uid === uid) fail(error);
    });
  };
}
