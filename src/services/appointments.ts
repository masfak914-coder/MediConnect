import { collection, getDocs, orderBy, query, where } from 'firebase/firestore';
import { httpsCallable } from 'firebase/functions';

import { cloudFunctions, firestore } from '@/firebase/config';
import type { Appointment } from '@/types/models';

export async function listPatientAppointments(uid: string): Promise<Appointment[]> {
  if (!firestore) return [];
  const appointmentsQuery = query(
    collection(firestore, 'appointments'),
    where('patientId', '==', uid),
    orderBy('date', 'desc'),
  );
  const snapshot = await getDocs(appointmentsQuery);
  return snapshot.docs.map((entry) => ({ id: entry.id, ...entry.data() }) as Appointment);
}

export async function createCloudAppointment(input: {
  doctorId?: string;
  serviceId?: string;
  date: string;
  time: string;
  consultationType: 'In-person' | 'Online';
}): Promise<string> {
  if (!cloudFunctions) throw new Error('Firebase Cloud Functions are not configured.');
  const create = httpsCallable<typeof input, { appointmentId: string }>(
    cloudFunctions,
    'createAppointment',
  );
  const result = await create(input);
  return result.data.appointmentId;
}

export async function changeCloudAppointment(
  appointmentId: string,
  operation: 'cancel' | 'reschedule',
  schedule?: { date: string; time: string },
): Promise<void> {
  if (!cloudFunctions) throw new Error('Firebase Cloud Functions are not configured.');
  const change = httpsCallable<
    { appointmentId: string; operation: 'cancel' | 'reschedule'; schedule?: typeof schedule },
    { success: boolean }
  >(cloudFunctions, 'changeAppointment');
  await change({ appointmentId, operation, schedule });
}
