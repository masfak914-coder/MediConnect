import { createContext, useCallback, useContext, useEffect, useMemo, useState, type PropsWithChildren } from 'react';

import { useInAppPopups } from '@/components/InAppPopups';
import { firebaseAuth } from '@/firebase/config';
import { useFirestoreRead } from '@/hooks/useFirestoreRead';
import { useHealthReminders } from '@/hooks/useHealthReminders';
import { usePatientAuth } from '@/hooks/usePatientAuth';
import {
  cancelAppointment as cancelSavedAppointment,
  createAppointment as saveAppointment,
  rescheduleAppointment,
  watchPatientAppointments,
  type BookingInput,
} from '@/services/appointments';
import { firestoreReadError, logFirestoreReadError } from '@/services/firestoreRead';
import {
  addMedicalRecord,
  listMedicalHistory,
  removeMedicalRecord,
} from '@/services/medicalHistory';
import { watchNotifications } from '@/services/notifications';
import { submitSupportRequest as saveSupportRequest } from '@/services/supportRequests';
import type { AppNotification, Appointment, MedicalRecord } from '@/types/models';

type PatientData = {
  medicalRecords: MedicalRecord[];
  lastSupportRequestId: string | null;
  medicalRead: 'loading' | 'ready' | 'error';
};

type AppContextValue = ReturnType<typeof usePatientAuth> & Omit<PatientData, 'medicalRead'> & {
  appointments: Appointment[];
  notifications: AppNotification[];
  healthReminders: ReturnType<typeof useHealthReminders>;
  reads: Record<'appointments' | 'notifications' | 'medicalRecords', PatientData['medicalRead']>;
  appointmentError: string;
  notificationError: string;
  retryAppointments: () => void;
  retryNotifications: () => void;
  bookAppointment: (input: BookingInput, existingAppointmentId?: string) => Promise<string>;
  cancelAppointment: (id: string) => Promise<void>;
  addRecord: (input: Omit<MedicalRecord, 'id'>) => Promise<void>;
  removeRecord: (id: string) => Promise<void>;
  sendSupportRequest: (message: string) => Promise<string>;
};

const emptyPatientData: PatientData = {
  medicalRecords: [],
  lastSupportRequestId: null,
  medicalRead: 'loading',
};
const emptyAppointments: Appointment[] = [];
const emptyNotifications: AppNotification[] = [];
const AppContext = createContext<AppContextValue | null>(null);

export function AppProvider({ children }: PropsWithChildren) {
  const [storedData, setStoredData] = useState<{ uid: string; data: PatientData } | null>(null);
  const { clearPopups } = useInAppPopups();
  const clearPatientData = useCallback(() => {
    setStoredData(null);
    clearPopups();
  }, [clearPopups]);
  const auth = usePatientAuth(clearPatientData);
  const { user } = auth;
  const uid = user?.uid;
  const healthReminders = useHealthReminders(uid);
  const patientData = storedData && storedData.uid === uid ? storedData.data : emptyPatientData;
  const appointmentListener = useMemo(() => uid ? watchPatientAppointments(uid) : null, [uid]);
  const notificationListener = useMemo(() => uid ? watchNotifications(uid) : null, [uid]);
  const appointmentRead = useFirestoreRead('appointments', appointmentListener, emptyAppointments, uid);
  const notificationRead = useFirestoreRead('notifications', notificationListener, emptyNotifications, uid);

  useEffect(() => {
    if (!uid) return;
    const patientId = uid;
    let active = true;
    function finish(medicalRead: 'ready' | 'error', records?: MedicalRecord[]) {
      if (!active || firebaseAuth?.currentUser?.uid !== patientId) return;
      setStoredData((current) => {
        const data = current?.uid === patientId ? current.data : emptyPatientData;
        const medicalRecords = data.medicalRecords === emptyPatientData.medicalRecords && records ? records : data.medicalRecords;
        return { uid: patientId, data: { ...data, medicalRead, medicalRecords } };
      });
    }
    void listMedicalHistory(uid).then((records) => finish('ready', records), (error: unknown) => {
      if (!active || firebaseAuth?.currentUser?.uid !== patientId) return;
      logFirestoreReadError('medicalRecords', error, patientId);
      finish('error');
    });
    return () => { active = false; };
  }, [uid]);

  function updatePatientData(patientId: string, update: (data: PatientData) => PatientData) {
    if (firebaseAuth?.currentUser?.uid !== patientId) return;
    setStoredData((current) => {
      const data = current?.uid === patientId ? current.data : emptyPatientData;
      return { uid: patientId, data: update(data) };
    });
  }

  async function bookAppointment(input: BookingInput, existingAppointmentId?: string): Promise<string> {
    if (!user || firebaseAuth?.currentUser?.uid !== user.uid) throw firestoreReadError('unauthenticated', 'Sign in to book.');
    const id = existingAppointmentId
      ? await rescheduleAppointment(existingAppointmentId, input)
      : await saveAppointment(input);
    if (firebaseAuth.currentUser?.uid !== user.uid) throw firestoreReadError('unauthenticated', 'The active account changed.');
    return id;
  }

  async function cancelAppointment(id: string) {
    if (!user || firebaseAuth?.currentUser?.uid !== user.uid) throw firestoreReadError('unauthenticated', 'Sign in to cancel.');
    await cancelSavedAppointment(id);
    if (firebaseAuth.currentUser?.uid !== user.uid) throw firestoreReadError('unauthenticated', 'The active account changed.');
  }

  async function addRecord(input: Omit<MedicalRecord, 'id'>) {
    if (!user) throw new Error('Sign in before adding a medical record.');
    const record = await addMedicalRecord(user.uid, input);
    updatePatientData(user.uid, (data) => ({ ...data, medicalRecords: [record, ...data.medicalRecords] }));
  }

  async function removeRecord(id: string) {
    if (!user) throw new Error('Sign in before changing a medical record.');
    await removeMedicalRecord(id);
    updatePatientData(user.uid, (data) => ({
      ...data,
      medicalRecords: data.medicalRecords.filter((record) => record.id !== id),
    }));
  }

  async function sendSupportRequest(message: string) {
    if (!user) throw new Error('Sign in before contacting support.');
    const id = await saveSupportRequest(user.uid, message, user.email);
    if (firebaseAuth?.currentUser?.uid !== user.uid) throw new Error('Sign in to view your support request.');
    updatePatientData(user.uid, (data) => ({ ...data, lastSupportRequestId: id }));
    return id;
  }

  return (
    <AppContext.Provider value={{
      ...auth,
      appointments: appointmentRead.value,
      notifications: notificationRead.value,
      healthReminders,
      medicalRecords: patientData.medicalRecords,
      lastSupportRequestId: patientData.lastSupportRequestId,
      reads: { appointments: appointmentRead.status, notifications: notificationRead.status, medicalRecords: patientData.medicalRead },
      appointmentError: appointmentRead.error,
      notificationError: notificationRead.error,
      retryAppointments: appointmentRead.retry,
      retryNotifications: notificationRead.retry,
      bookAppointment,
      cancelAppointment,
      addRecord,
      removeRecord,
      sendSupportRequest,
    }}>
      {children}
    </AppContext.Provider>
  );
}

export function useApp() {
  const context = useContext(AppContext);
  if (!context) throw new Error('useApp must be used within AppProvider.');
  return context;
}
