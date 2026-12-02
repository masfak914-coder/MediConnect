import type { DoctorSchedule, ConsultationType } from '@/types/models';

export const supportedConsultationTypes: ConsultationType[] = ['In-person', 'Online'];
export const doctorAppointmentDurationMs = 30 * 60_000;

const colomboDateFormatter = new Intl.DateTimeFormat('en', {
  timeZone: 'Asia/Colombo',
  year: 'numeric',
  month: '2-digit',
  day: '2-digit',
});

export function getColomboDate(timestamp = Date.now()) {
  const parts = colomboDateFormatter.formatToParts(new Date(timestamp));
  const part = (type: string) => parts.find((entry) => entry.type === type)?.value ?? '';
  return `${part('year')}-${part('month')}-${part('day')}`;
}

export function getAvailableDates(schedule: DoctorSchedule | null, timestamp = Date.now()) {
  if (!schedule?.active) return [];
  const today = getColomboDate(timestamp);
  return Object.keys(schedule.schedule)
    .filter((date) => isValidScheduleDate(date) && date >= today)
    .sort();
}

export function getAvailableTimes(schedule: DoctorSchedule | null, date: string) {
  if (!schedule?.active || !isValidScheduleDate(date)) return [];
  return schedule.schedule[date] ?? [];
}

export function isValidScheduleDate(value: string) {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(value)) return false;
  const date = new Date(`${value}T12:00:00Z`);
  return Number.isFinite(date.getTime()) && date.toISOString().slice(0, 10) === value;
}

export function isValidScheduleTime(value: string) {
  return /^(?:[01]\d|2[0-3]):[0-5]\d$/.test(value);
}

export function getReservationId(doctorId: string, date: string, time: string) {
  return `${doctorId}_${date}_${time}`;
}

export function getAppointmentStart(date: string, time: string) {
  if (!isValidScheduleDate(date)) return NaN;

  const twentyFourHour = /^([01]\d|2[0-3]):([0-5]\d)$/.exec(time);
  if (twentyFourHour) return Date.parse(`${date}T${time}:00+05:30`);

  const twelveHour = /^(0?[1-9]|1[0-2]):([0-5]\d) (AM|PM)$/.exec(time);
  if (!twelveHour) return NaN;
  const hour = Number(twelveHour[1]) % 12 + (twelveHour[3] === 'PM' ? 12 : 0);
  return Date.parse(`${date}T${String(hour).padStart(2, '0')}:${twelveHour[2]}:00+05:30`);
}
