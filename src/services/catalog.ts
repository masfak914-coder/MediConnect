import { collection, doc, onSnapshot, query, type QueryConstraint } from 'firebase/firestore';

import { firestore } from '@/firebase/config';
import {
  firestoreRecordError,
  firestoreReadError,
  logFirestoreReadError,
  type FirestoreFieldValidation,
  type FirestoreListener,
} from '@/services/firestoreRead';
import type { CatalogRecord } from '@/types/models';

export type CatalogListener<T> = FirestoreListener<T>;

type CatalogFields = Record<string, unknown>;
type ReadFields<T> = (data: CatalogFields, reportInvalid?: (validation: FirestoreFieldValidation) => void) => T | null;
export type CatalogReader<T extends CatalogRecord> = ReadFields<Omit<T, keyof CatalogRecord>>;

function readActive<T extends object>(id: string, data: CatalogFields, read: ReadFields<T>) {
  if (data.isActive === false) return { item: null, validation: undefined };
  let validation: FirestoreFieldValidation | undefined;
  const fields = read(data, (issue) => { validation ??= issue; });
  if (!fields) return { item: null, validation };
  return {
    item: {
      ...fields,
      id,
      isActive: true,
      order: typeof data.order === 'number' && Number.isFinite(data.order) ? data.order : undefined,
    },
    validation: undefined,
  };
}

export function watchCatalog<T extends object>(name: string, read: ReadFields<T>, ...filters: QueryConstraint[]): CatalogListener<(T & CatalogRecord)[]> {
  return (receive, fail) => {
    if (!firestore) {
      fail(firestoreReadError('not-configured', 'Firebase is not configured for the catalog.'));
      return () => undefined;
    }

    return onSnapshot(query(collection(firestore, name), ...filters), { includeMetadataChanges: true }, (snapshot) => {
      const activeDocs = snapshot.docs.filter((entry) => entry.data().isActive !== false);
      const readResults = activeDocs.map((entry) => ({
        id: entry.id,
        ...readActive(entry.id, entry.data(), read),
      }));
      const invalid = readResults.filter((entry) => entry.item === null);
      const items = readResults
        .map((entry) => entry.item)
        .filter((entry) => entry !== null)
        .sort((a, b) => (a.order ?? Infinity) - (b.order ?? Infinity) || a.id.localeCompare(b.id));
      if (!snapshot.metadata.fromCache && invalid.length) {
        const firstInvalid = invalid[0];
        const error = firestoreRecordError(name, firstInvalid.id, firstInvalid.validation ?? {
          field: 'record',
          expected: 'Valid catalog fields',
          actual: firstInvalid.item,
          reason: 'Record validation failed without a field-specific result.',
        });
        if (!items.length) {
          fail(error);
          return;
        }
        logFirestoreReadError(name, error);
      }
      receive(items, snapshot.metadata.fromCache);
    }, fail);
  };
}

export function watchCatalogEntry<T extends object>(name: string, id: string, read: ReadFields<T>): CatalogListener<(T & CatalogRecord) | null> {
  return (receive, fail) => {
    if (!firestore) {
      fail(firestoreReadError('not-configured', 'Firebase is not configured for the catalog.'));
      return () => undefined;
    }
    if (id.includes('/')) {
      receive(null, false);
      return () => undefined;
    }

    return onSnapshot(doc(firestore, name, id), { includeMetadataChanges: true }, (snapshot) => {
      const data = snapshot.exists() ? snapshot.data() : undefined;
      const result = data ? readActive(snapshot.id, data, read) : null;
      if (!snapshot.metadata.fromCache && data && data.isActive !== false && !result?.item) {
        fail(firestoreRecordError(name, snapshot.id, result?.validation ?? {
          field: 'record',
          expected: 'Valid catalog fields',
          actual: data,
          reason: 'Record validation failed without a field-specific result.',
        }));
        return;
      }
      receive(result?.item ?? null, snapshot.metadata.fromCache);
    }, fail);
  };
}
