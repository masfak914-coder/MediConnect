import { doc, runTransaction, Timestamp } from 'firebase/firestore';

import { firebaseAuth, firestore } from '@/firebase/config';
import { firestoreReadError, watchPatientCollection, type FirestoreListener } from '@/services/firestoreRead';
import type { AppNotification } from '@/types/models';

export function watchNotifications(uid: string): FirestoreListener<AppNotification[]> {
  const watch = watchPatientCollection<AppNotification & { previouslyDismissed?: boolean }>('notifications', uid, (id, data, reportInvalid) => {
    const { title, message, icon, color, createdAt, isRead, read, readAt, appointmentId } = data;
    if (typeof title !== 'string') {
      reportInvalid?.({ field: 'title', expected: 'String', actual: title, reason: 'Required notification title must be a string.' });
      return null;
    }
    if (typeof message !== 'string') {
      reportInvalid?.({ field: 'message', expected: 'String', actual: message, reason: 'Required notification message must be a string.' });
      return null;
    }
    const date = createdAt instanceof Timestamp ? createdAt.toDate().toISOString() : createdAt;
    return {
      id, title, message,
      appointmentId: typeof appointmentId === 'string' ? appointmentId : undefined,
      icon: typeof icon === 'string' ? icon : 'bell',
      color: typeof color === 'string' ? color : '',
      createdAt: typeof date === 'string' ? date : '',
      isRead: isRead === true || read === true || Boolean(readAt),
      // Keep older dismissals hidden when upgrading to permanent deletion.
      ...(data.dismissedAt instanceof Timestamp ? { previouslyDismissed: true } : {}),
    };
  }, (a, b) => (Date.parse(b.createdAt) || 0) - (Date.parse(a.createdAt) || 0));
  return (receive, fail) => watch((notifications, fromCache) => {
    receive(notifications.filter(({ previouslyDismissed }) => !previouslyDismissed), fromCache);
  }, fail);
}

export async function deleteNotification(id: string) {
  if (!firestore || !firebaseAuth) throw firestoreReadError('not-configured', 'Firebase is unavailable.');
  const auth = firebaseAuth;
  const uid = auth.currentUser?.uid;
  if (!uid) throw firestoreReadError('unauthenticated', 'Sign in to remove alerts.');
  const ref = doc(firestore, 'notifications', id);
  // A transaction requires a server response, so an offline delete won't be queued.
  await runTransaction(firestore, async (transaction) => {
    const data = (await transaction.get(ref)).data();
    if (auth.currentUser?.uid !== uid) {
      throw firestoreReadError('unauthenticated', 'The active account changed.');
    }
    if (data?.patientId !== uid) {
      throw firestoreReadError('permission-denied', 'Only the notification owner can remove it.');
    }
    transaction.delete(ref);
  });
}
