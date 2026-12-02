import { onAuthStateChanged, type User } from 'firebase/auth';
import { useCallback, useEffect, useRef, useState } from 'react';

import { firebaseAuth } from '@/firebase/config';
import { authErrorMessage, loginWithEmail, logout, registerAccount } from '@/services/auth';
import { createPatientProfile, loadPatientProfile, savePatientProfile, type PatientDetails } from '@/services/profiles';
import type { AppUser } from '@/types/models';

type RegisterInput = PatientDetails & { email: string; password: string };

type Profile = { uid: string } & (
  | { status: 'ready'; user: AppUser }
  | { status: 'missing'; draft?: PatientDetails; message?: string }
  | { status: 'error'; message: string }
);

export function usePatientAuth(onAccountChanged: () => void) {
  const [account, setAccount] = useState<User | null | undefined>(firebaseAuth ? undefined : null);
  const [profile, setProfile] = useState<Profile | null>(null);
  const registering = useRef(false);
  const currentProfile = profile?.uid === account?.uid ? profile : null;

  useEffect(() => {
    if (!firebaseAuth) return;
    return onAuthStateChanged(firebaseAuth, (nextAccount) => {
      onAccountChanged();
      setAccount(nextAccount);
      setProfile((current) => current?.uid === nextAccount?.uid ? current : null);
    });
  }, [onAccountChanged]);

  useEffect(() => {
    if (!account || currentProfile || registering.current) return;
    let active = true;
    void loadPatientProfile(account).then((patient) => {
      if (!active || firebaseAuth?.currentUser?.uid !== account.uid) return;
      setProfile(patient
        ? { uid: account.uid, status: 'ready', user: patient }
        : { uid: account.uid, status: 'missing' });
    }).catch((error: unknown) => {
      if (!active || firebaseAuth?.currentUser?.uid !== account.uid) return;
      setProfile({
        uid: account.uid,
        status: 'error',
        message: authErrorMessage(error, 'Unable to load your patient profile. Try again or log out.'),
      });
    });
    return () => { active = false; };
  }, [account, currentProfile]);

  const register = useCallback(async ({ email, password, name, phone }: RegisterInput) => {
    if (registering.current) return;
    registering.current = true;
    try {
      const newAccount = await registerAccount(email, password);
      const draft = { name, phone };
      try {
        const user = await createPatientProfile(newAccount, draft);
        if (firebaseAuth?.currentUser?.uid === newAccount.uid) {
          setProfile({ uid: newAccount.uid, status: 'ready', user });
        }
      } catch (error) {
        if (firebaseAuth?.currentUser?.uid === newAccount.uid) {
          const reason = authErrorMessage(error, 'Your patient details could not be saved.');
          setProfile({ uid: newAccount.uid, status: 'missing', draft, message: `Your account was created. ${reason}` });
        }
      }
    } finally {
      registering.current = false;
    }
  }, []);

  const completeProfile = useCallback(async (details: PatientDetails) => {
    if (!account || currentProfile?.status !== 'missing') throw new Error('Log in to complete your patient profile.');
    const user = await createPatientProfile(account, details);
    if (firebaseAuth?.currentUser?.uid === account.uid) setProfile({ uid: account.uid, status: 'ready', user });
  }, [account, currentProfile]);

  const user = currentProfile?.status === 'ready' ? currentProfile.user : null;
  const updateProfile = useCallback(async (details: PatientDetails) => {
    if (!user) throw new Error('Log in to update your profile.');
    const changes = await savePatientProfile(user, details);
    setProfile((current) => current?.status === 'ready' && current.uid === user.uid
      ? { ...current, user: { ...current.user, ...changes } }
      : current);
  }, [user]);

  const retryProfile = useCallback(() => setProfile(null), []);
  const pendingProfile = account && currentProfile?.status === 'missing' ? {
    email: account.email ?? '',
    name: currentProfile.draft?.name ?? account.displayName ?? '',
    phone: currentProfile.draft?.phone ?? '',
    message: currentProfile.message,
  } : null;

  return {
    user,
    loading: account === undefined || Boolean(account && !currentProfile),
    pendingProfile,
    profileError: currentProfile?.status === 'error' ? currentProfile.message : null,
    login: loginWithEmail,
    register,
    completeProfile,
    retryProfile,
    signOut: logout,
    updateProfile,
  };
}
