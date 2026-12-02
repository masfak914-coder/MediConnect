import {
  collection,
  doc,
  getDocFromServer,
  getDocsFromServer,
  query,
  serverTimestamp,
  where,
  type DocumentReference,
  type Firestore,
  type Transaction,
} from 'firebase/firestore';

import { firebaseAuth, firestore } from '@/firebase/config';
import { firestoreReadError } from '@/services/firestoreRead';

export type BookingNotificationType = 'appointment' | 'service';
export type DeviceBookingNotification = { id: string; title: string; body: string };

function notificationRef(db: Firestore, type: BookingNotificationType, bookingId: string) {
  return doc(db, 'notifications', `${type}_${bookingId}`);
}

export function createBookingRequestId() {
  if (!firestore) throw firestoreReadError('not-configured', 'Firebase booking is unavailable.');
  return doc(collection(firestore, 'appointments')).id;
}

export function writeBookingNotification(
  transaction: Transaction,
  db: Firestore,
  bookingType: BookingNotificationType,
  bookingId: string,
  patientId: string,
  details: { name: string; date: string; time: string },
) {
  const { name, date, time } = details;
  const isAppointment = bookingType === 'appointment';
  transaction.set(notificationRef(db, bookingType, bookingId), {
    bookingType,
    bookingId,
    patientId,
    title: isAppointment ? 'Appointment Confirmed' : 'Booking Request Submitted',
    message: isAppointment
      ? `Your appointment with ${name} is confirmed for ${date} at ${time} (Sri Lanka time).`
      : `Your request for ${name} on ${date} at ${time} was submitted. Facility confirmation is pending.`,
    icon: 'calendar-check',
    isRead: false,
    createdAt: serverTimestamp(),
  });
}

export async function matchesSavedBooking(ref: DocumentReference, fields: Record<string, string>) {
  try {
    const snapshot = await getDocFromServer(ref);
    const data = snapshot.data();
    return Boolean(data && Object.entries(fields).every(([field, value]) => data[field] === value));
  } catch {
    return false;
  }
}

export async function readBookingNotification(type: BookingNotificationType, bookingId: string, uid: string) {
  if (!firestore || firebaseAuth?.currentUser?.uid !== uid) return;
  const notice = notificationRef(firestore, type, bookingId);
  // An owner-scoped query can return an empty result after deletion.
  const noticeQuery = query(notice.parent,
    where('patientId', '==', uid),
    where('bookingType', '==', type),
    where('bookingId', '==', bookingId),
  );
  const { docs } = await getDocsFromServer(noticeQuery);
  const data = docs.find((entry) => entry.id === notice.id)?.data();
  if (firebaseAuth.currentUser?.uid !== uid || data?.patientId !== uid
    || typeof data.title !== 'string' || typeof data.message !== 'string') return;
  return { id: notice.id, title: data.title, body: data.message } satisfies DeviceBookingNotification;
}
