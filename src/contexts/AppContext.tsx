import AsyncStorage from '@react-native-async-storage/async-storage';
import { onAuthStateChanged } from 'firebase/auth';
import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useState,
  type PropsWithChildren,
} from 'react';

import {
  demoPatient,
  demoAppointments,
  demoMedicalRecords,
  demoNotifications,
} from '@/data/demo';
import { firebaseAuth } from '@/firebase/config';
import {
  changeCloudAppointment,
  createCloudAppointment,
  listPatientAppointments,
} from '@/services/appointments';
import {
  loginWithEmail,
  logout as logoutService,
  registerAccount,
} from '@/services/auth';
import {
  addMedicalRecord,
  listMedicalHistory,
  removeMedicalRecord,
} from '@/services/medicalHistory';
import { listNotifications } from '@/services/notifications';
import { loadPatientProfile, savePatientProfile } from '@/services/profiles';
import { submitSupportRequest as saveSupportRequest } from '@/services/supportRequests';
import type {
  AppNotification,
  AppUser,
  Appointment,
  MedicalRecord,
} from '@/types/models';

const STORAGE_KEY = 'mediconnect.demo.v1';

type PersistedDemo = {
  user?: AppUser;
  appointments?: Appointment[];
  medicalRecords?: MedicalRecord[];
  notifications?: AppNotification[];
};

type RegisterInput = {
  name: string;
  email: string;
  phone: string;
  password: string;
};

type BookingInput = {
  doctorId?: string;
  serviceId?: string;
  doctorName: string;
  specialty: string;
  hospital: string;
  fee: number;
  date: string;
  time: string;
  consultationType: 'In-person' | 'Online';
};

type AppContextValue = {
  user: AppUser | null;
  loading: boolean;
  appointments: Appointment[];
  notifications: AppNotification[];
  medicalRecords: MedicalRecord[];
  lastBookingId: string | null;
  login: (email: string, password: string) => Promise<void>;
  register: (input: RegisterInput) => Promise<void>;
  continueAsDemo: () => Promise<void>;
  signOut: () => Promise<void>;
  updateProfile: (changes: Pick<AppUser, 'name' | 'phone'>) => Promise<void>;
  bookAppointment: (input: BookingInput, existingId?: string) => Promise<string>;
  cancelAppointment: (id: string) => Promise<void>;
  addRecord: (input: Omit<MedicalRecord, 'id'>) => Promise<void>;
  removeRecord: (id: string) => Promise<void>;
  sendSupportRequest: (message: string) => Promise<void>;
};

const AppContext = createContext<AppContextValue | null>(null);

export function AppProvider({ children }: PropsWithChildren) {
  const [user, setUser] = useState<AppUser | null>(null);
  const [loading, setLoading] = useState(true);
  const [appointments, setAppointments] = useState<Appointment[]>(demoAppointments);
  const [notifications, setNotifications] = useState(demoNotifications);
  const [medicalRecords, setMedicalRecords] = useState(demoMedicalRecords);
  const [lastBookingId, setLastBookingId] = useState<string | null>(null);

  const persistDemo = useCallback((next: Partial<PersistedDemo>) => {
    if (next.user?.mode === 'firebase' || user?.mode === 'firebase') return;
    const snapshot: PersistedDemo = {
      user: next.user ?? user ?? undefined,
      appointments: next.appointments ?? appointments,
      medicalRecords: next.medicalRecords ?? medicalRecords,
      notifications: next.notifications ?? notifications,
    };
    void AsyncStorage.setItem(STORAGE_KEY, JSON.stringify(snapshot)).catch((error: unknown) => {
      console.error('Unable to persist MediConnect demo data.', error);
    });
  }, [appointments, medicalRecords, notifications, user]);

  const restoreDemo = useCallback(async () => {
    const saved = await AsyncStorage.getItem(STORAGE_KEY);
    if (!saved) return;
    const data = JSON.parse(saved) as PersistedDemo;
    if (data.user?.mode === 'demo') setUser(data.user);
    if (data.appointments) setAppointments(data.appointments);
    if (data.medicalRecords) setMedicalRecords(data.medicalRecords);
    if (data.notifications) setNotifications(data.notifications);
  }, []);

  useEffect(() => {
    let active = true;
    if (!firebaseAuth) {
      // Demo storage restoration is asynchronous session hydration.
      // eslint-disable-next-line react-hooks/set-state-in-effect
      void restoreDemo()
        .catch((error: unknown) => console.error('Unable to restore demo data.', error))
        .finally(() => {
          if (active) setLoading(false);
        });
      return () => {
        active = false;
      };
    }

    const unsubscribe = onAuthStateChanged(firebaseAuth, async (firebaseUser) => {
      try {
        if (firebaseUser) {
          const profile = await loadPatientProfile(firebaseUser.uid);
          if (!active) return;
          const signedInUser: AppUser = {
            uid: firebaseUser.uid,
            name: profile.name ?? firebaseUser.displayName ?? 'Patient',
            email: firebaseUser.email ?? '',
            phone: profile.phone ?? '',
            mode: 'firebase',
          };
          setUser(signedInUser);
          const [cloudAppointments, cloudRecords, cloudNotifications] = await Promise.all([
            listPatientAppointments(firebaseUser.uid),
            listMedicalHistory(firebaseUser.uid),
            listNotifications(firebaseUser.uid),
          ]);
          if (active) {
            setAppointments(cloudAppointments);
            setMedicalRecords(cloudRecords);
            setNotifications(cloudNotifications);
          }
        } else {
          await restoreDemo();
          if (active) setUser(null);
        }
      } catch (error) {
        console.error('Unable to restore the signed-in patient session.', error);
      } finally {
        if (active) setLoading(false);
      }
    });

    return () => {
      active = false;
      unsubscribe();
    };
  }, [restoreDemo]);

  const login = useCallback(async (email: string, password: string) => {
    const nextUser = await loginWithEmail(email, password);
    setUser(nextUser);
    if (nextUser.mode === 'demo') persistDemo({ user: nextUser });
  }, [persistDemo]);

  const register = useCallback(async (input: RegisterInput) => {
    const nextUser = await registerAccount(input);
    setUser(nextUser);
    if (nextUser.mode === 'demo') persistDemo({ user: nextUser });
  }, [persistDemo]);

  const continueAsDemo = useCallback(async () => {
    const demo: AppUser = { ...demoPatient, mode: 'demo' };
    setUser(demo);
    persistDemo({ user: demo });
  }, [persistDemo]);

  const signOut = useCallback(async () => {
    await logoutService();
    if (user?.mode === 'demo') await AsyncStorage.removeItem(STORAGE_KEY);
    setUser(null);
    setLastBookingId(null);
  }, [user]);

  const updateProfile = useCallback(async (changes: Pick<AppUser, 'name' | 'phone'>) => {
    if (!user) throw new Error('Sign in before updating your profile.');
    await savePatientProfile(user, changes);
    const nextUser = { ...user, ...changes };
    setUser(nextUser);
    if (user.mode === 'demo') persistDemo({ user: nextUser });
  }, [persistDemo, user]);

  const bookAppointment = useCallback(async (
    input: BookingInput,
    existingId?: string,
  ): Promise<string> => {
    if (!user) throw new Error('Sign in before booking an appointment.');
    if (user.mode === 'demo') {
      const reserved = appointments.some((appointment) =>
        appointment.id !== existingId
        && appointment.status === 'Confirmed'
        && appointment.date === input.date
        && appointment.time === input.time
        && (input.doctorId
          ? appointment.doctorId === input.doctorId
          : appointment.serviceId === input.serviceId),
      );
      if (reserved) throw new Error('This demo time is already booked. Choose another available slot.');
    }
    let id = existingId;
    if (user.mode === 'firebase') {
      if (existingId) {
        await changeCloudAppointment(existingId, 'reschedule', {
          date: input.date,
          time: input.time,
        });
      } else {
        id = await createCloudAppointment(input);
      }
    } else if (!id) {
      id = `demo-booking-${Date.now()}`;
    }
    const appointmentId = id ?? `demo-booking-${Date.now()}`;
    const nextAppointment: Appointment = {
      id: appointmentId,
      patientId: user.uid,
      doctorId: input.doctorId,
      serviceId: input.serviceId,
      doctorName: input.doctorName,
      specialty: input.specialty,
      hospital: input.hospital,
      date: input.date,
      time: input.time,
      consultationType: input.consultationType,
      fee: input.fee,
      status: 'Confirmed',
      createdAt: new Date().toISOString(),
    };
    const nextAppointments = existingId
      ? appointments.map((item) => item.id === existingId ? nextAppointment : item)
      : [nextAppointment, ...appointments];
    setAppointments(nextAppointments);
    setLastBookingId(appointmentId);
    if (user.mode === 'demo') persistDemo({ appointments: nextAppointments });
    return appointmentId;
  }, [appointments, persistDemo, user]);

  const cancelAppointment = useCallback(async (id: string) => {
    if (!user) throw new Error('Sign in before changing an appointment.');
    if (user.mode === 'firebase') await changeCloudAppointment(id, 'cancel');
    const nextAppointments = appointments.map((item) =>
      item.id === id ? { ...item, status: 'Cancelled' as const } : item,
    );
    setAppointments(nextAppointments);
    if (user.mode === 'demo') persistDemo({ appointments: nextAppointments });
  }, [appointments, persistDemo, user]);

  const addRecord = useCallback(async (input: Omit<MedicalRecord, 'id'>) => {
    if (!user) throw new Error('Sign in before adding a medical record.');
    const record = await addMedicalRecord(user.uid, input);
    const nextRecords = [record, ...medicalRecords];
    setMedicalRecords(nextRecords);
    if (user.mode === 'demo') persistDemo({ medicalRecords: nextRecords });
  }, [medicalRecords, persistDemo, user]);

  const removeRecord = useCallback(async (id: string) => {
    if (!user) throw new Error('Sign in before changing a medical record.');
    await removeMedicalRecord(id);
    const nextRecords = medicalRecords.filter((record) => record.id !== id);
    setMedicalRecords(nextRecords);
    if (user.mode === 'demo') persistDemo({ medicalRecords: nextRecords });
  }, [medicalRecords, persistDemo, user]);

  const sendSupportRequest = useCallback(async (message: string) => {
    if (!user) throw new Error('Sign in before contacting support.');
    await saveSupportRequest(user.uid, message, user.email);
  }, [user]);

  const value = useMemo<AppContextValue>(() => ({
    user,
    loading,
    appointments,
    notifications,
    medicalRecords,
    lastBookingId,
    login,
    register,
    continueAsDemo,
    signOut,
    updateProfile,
    bookAppointment,
    cancelAppointment,
    addRecord,
    removeRecord,
    sendSupportRequest,
  }), [
    user, loading, appointments, notifications, medicalRecords, lastBookingId,
    login, register, continueAsDemo, signOut, updateProfile, bookAppointment,
    cancelAppointment, addRecord, removeRecord, sendSupportRequest,
  ]);

  return <AppContext.Provider value={value}>{children}</AppContext.Provider>;
}

export function useApp() {
  const context = useContext(AppContext);
  if (!context) throw new Error('useApp must be used within AppProvider.');
  return context;
}
