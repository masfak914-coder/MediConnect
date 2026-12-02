import { Timestamp } from 'firebase/firestore';

import { watchPatientCollection } from '@/services/firestoreRead';
import type { AppNotification } from '@/types/models';

export function watchNotifications(uid: string) {
  return watchPatientCollection<AppNotification>('notifications', uid, (id, data, reportInvalid) => {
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
    };
  }, (a, b) => (Date.parse(b.createdAt) || 0) - (Date.parse(a.createdAt) || 0));
}
