import AsyncStorage from '@react-native-async-storage/async-storage';
import { useEffect, useRef, useState } from 'react';
import { AppState } from 'react-native';

import { useInAppPopups } from '@/components/InAppPopups';
import { startHealthReminderTimer } from '@/services/healthReminders';

const preferenceKey = '@mediconnect/health-reminders';

export function useHealthReminders(uid?: string) {
  const { showHealthReminder, hideHealthReminder } = useInAppPopups();
  const [enabled, setEnabled] = useState<boolean | null>(null);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');
  const enabledNow = useRef(false);

  useEffect(() => {
    let mounted = true;
    void AsyncStorage.getItem(preferenceKey).then((value) => {
      if (!mounted) return;
      enabledNow.current = value === 'true';
      setEnabled(enabledNow.current);
    }, () => {
      if (!mounted) return;
      setEnabled(false);
      setError('Could not load health reminders. Try turning them on again.');
    });
    return () => { mounted = false; };
  }, []);

  useEffect(() => {
    if (!uid || !enabled) return;
    return startHealthReminderTimer(AppState, () => {
      if (enabledNow.current) showHealthReminder();
    });
  }, [uid, enabled, showHealthReminder]);

  async function changeEnabled(next: boolean) {
    const previous = enabledNow.current;
    enabledNow.current = next;
    if (!next) hideHealthReminder();
    setEnabled(next);
    setSaving(true);
    setError('');
    try {
      await AsyncStorage.setItem(preferenceKey, String(next));
    } catch {
      enabledNow.current = previous;
      setEnabled(previous);
      setError('Could not change health reminders. Try again.');
    } finally {
      setSaving(false);
    }
  }

  return { enabled: enabled === true, busy: enabled === null || saving, error, changeEnabled };
}
