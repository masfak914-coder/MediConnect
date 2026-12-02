import { useFocusEffect } from 'expo-router';
import { useCallback, useEffect, useMemo, useState } from 'react';

import { doctorAppointmentDurationMs, getAppointmentStart, getAvailableDates, getAvailableTimes, getReservationId, supportedConsultationTypes } from '@/data/bookingSchedule';
import { useFirestoreRead } from '@/hooks/useFirestoreRead';
import { describeBookingFailure, isTimeReserved, watchPatientAppointment } from '@/services/appointments';
import { watchDoctorSchedule } from '@/services/doctorSchedules';
import { describeFirestoreReadError } from '@/services/firestoreRead';
import type { AppointmentSlot, DoctorSchedule } from '@/types/models';

export function useBookingClock() {
  const [now, setNow] = useState(Date.now);
  useFocusEffect(useCallback(() => {
    const update = () => setNow(Date.now());
    update();
    const tick = setInterval(update, 30_000);
    return () => clearInterval(tick);
  }, []));
  return now;
}

export function useDoctorAvailability(doctorId?: string, requestedDate?: string) {
  const scheduleListener = useMemo(() => doctorId ? watchDoctorSchedule(doctorId) : null, [doctorId]);
  const scheduleRead = useFirestoreRead<DoctorSchedule | null>('doctor schedule', scheduleListener, null);
  const retrySchedule = scheduleRead.retry;
  const now = useBookingClock();
  const schedule = scheduleRead.status === 'ready' ? scheduleRead.value : null;
  const dates = getAvailableDates(schedule, now);
  const date = requestedDate && dates.includes(requestedDate) ? requestedDate : dates[0];
  const [attempt, setAttempt] = useState(0);
  const times = useMemo(() => doctorId && date ? getAvailableTimes(schedule, date) : [], [date, doctorId, schedule]);
  const candidates = useMemo<AppointmentSlot[]>(() => doctorId && date ? times.map((time) => ({
    id: getReservationId(doctorId, date, time),
    date,
    time,
    timeZone: 'Asia/Colombo',
    startsAt: getAppointmentStart(date, time),
    endsAt: getAppointmentStart(date, time) + doctorAppointmentDurationMs,
    consultationTypes: [...supportedConsultationTypes],
  })) : [], [date, doctorId, times]);
  const key = JSON.stringify([doctorId, date, candidates.map((slot) => slot.id)]);
  const [result, setResult] = useState<{ key: string; attempt: number; slots: AppointmentSlot[]; status: 'ready' | 'error'; error: string }>({
    key: '',
    attempt: -1,
    slots: [],
    status: 'ready',
    error: '',
  });
  const retry = useCallback(() => {
    retrySchedule();
    setAttempt((current) => current + 1);
  }, [retrySchedule]);

  useEffect(() => {
    let active = true;
    if (scheduleRead.status !== 'ready' || !doctorId || !date || candidates.length === 0) {
      return () => { active = false; };
    }

    void Promise.all(candidates.map(async (slot) => ({
      slot,
      reserved: await isTimeReserved(doctorId, date, slot.time),
    }))).then((availability) => {
      if (!active) return;
      setResult({
        key,
        attempt,
        slots: availability.filter(({ reserved }) => !reserved).map(({ slot }) => slot),
        status: 'ready',
        error: '',
      });
    }).catch((error: unknown) => {
      if (!active) return;
      const { code } = describeFirestoreReadError(error);
      setResult({
        key,
        attempt,
        slots: [],
        status: 'error',
        error: code === 'permission-denied' || code === 'unauthenticated'
          ? describeBookingFailure(error)
          : describeFirestoreReadError(error).feedback,
      });
    });

    return () => { active = false; };
  }, [attempt, candidates, date, doctorId, key, scheduleRead.status]);

  const checkMatches = result.key === key && result.attempt === attempt;
  const status = scheduleRead.status !== 'ready'
    ? scheduleRead.status
    : candidates.length === 0 ? 'ready'
      : checkMatches ? result.status : 'loading';
  const availableSlots = checkMatches ? result.slots.filter((slot) => slot.startsAt > now) : [];
  return {
    dates,
    date,
    value: availableSlots,
    status,
    loading: status === 'loading',
    error: scheduleRead.error || (checkMatches ? result.error : ''),
    retry,
  };
}

export function usePatientAppointment(id?: string, uid?: string) {
  const listen = useMemo(() => id && uid ? watchPatientAppointment(id, uid) : null, [id, uid]);
  return useFirestoreRead('appointment detail', listen, null, uid);
}
