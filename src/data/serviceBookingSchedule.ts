import { isValidScheduleDate, isValidScheduleTime } from '@/data/bookingSchedule';
import type { ServiceBookingSession, ServiceBookingSettings } from '@/types/models';

export const serviceBookingSessions: ServiceBookingSession[] = ['Morning', 'Afternoon'];

export function getServiceBookingDateRange(settings: ServiceBookingSettings, timestamp = Date.now()) {
  const startDate = getDateInTimezone(timestamp, settings.timezone);
  return {
    startDate,
    endDate: addCalendarDays(startDate, settings.bookingWindowDays - 1),
  };
}

export function isServiceBookingDateAllowed(
  date: string,
  settings: ServiceBookingSettings,
  timestamp = Date.now(),
) {
  if (!settings.active || !isValidScheduleDate(date)) return false;
  const { startDate, endDate } = getServiceBookingDateRange(settings, timestamp);
  return date >= startDate && date <= endDate;
}

export function getServiceBookingTimestamp(date: string, time: string, timezone: string) {
  if (!isValidScheduleDate(date) || !isValidScheduleTime(time)) return NaN;
  const [year, month, day] = date.split('-').map(Number);
  const [hour, minute] = time.split(':').map(Number);
  const desiredWallTime = Date.UTC(year, month - 1, day, hour, minute);
  const firstGuess = desiredWallTime - getTimezoneOffset(desiredWallTime, timezone);
  return desiredWallTime - getTimezoneOffset(firstGuess, timezone);
}

export function isServiceBookingSelectionAllowed(
  date: string,
  session: ServiceBookingSession,
  settings: ServiceBookingSettings,
  now = Date.now(),
) {
  const time = getServiceBookingSessionTime(session, settings);
  return Boolean(
    time
    && isServiceBookingDateAllowed(date, settings, now)
    && isValidScheduleTime(time)
    && getServiceBookingTimestamp(date, time, settings.timezone) > now,
  );
}

export function getServiceBookingSessionTime(
  session: ServiceBookingSession,
  settings: ServiceBookingSettings,
) {
  if (session === 'Morning') return settings.morningTime;
  if (session === 'Afternoon') return settings.afternoonTime;
  return undefined;
}

export function getAvailableServiceBookingSessions(
  date: string,
  settings: ServiceBookingSettings,
  now = Date.now(),
) {
  return serviceBookingSessions.flatMap((session) => {
    const time = getServiceBookingSessionTime(session, settings);
    return time && isServiceBookingSelectionAllowed(date, session, settings, now)
      ? [{ session, time }]
      : [];
  });
}

export function addCalendarDays(date: string, days: number) {
  const [year, month, day] = date.split('-').map(Number);
  const result = new Date(Date.UTC(year, month - 1, day + days));
  return [
    String(result.getUTCFullYear()).padStart(4, '0'),
    String(result.getUTCMonth() + 1).padStart(2, '0'),
    String(result.getUTCDate()).padStart(2, '0'),
  ].join('-');
}

export function isPreviousServiceBookingWeekAvailable(visibleWeekStart: string, rangeStartDate: string) {
  return addCalendarDays(visibleWeekStart, -1) >= rangeStartDate;
}

export function getServiceBookingCalendarAnchorDate(selectedDate: string | undefined, startDate: string) {
  return selectedDate && isValidScheduleDate(selectedDate) ? selectedDate : startDate;
}

export function getDateInTimezone(timestamp: number, timezone: string) {
  const parts = new Intl.DateTimeFormat('en', {
    timeZone: timezone,
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  }).formatToParts(new Date(timestamp));
  const part = (type: string) => parts.find((entry) => entry.type === type)?.value ?? '';
  return `${part('year')}-${part('month')}-${part('day')}`;
}

export function formatServiceBookingDate(date: string) {
  if (!isValidScheduleDate(date)) return 'Date unavailable';
  return new Date(`${date}T12:00:00Z`).toLocaleDateString('en-GB', {
    weekday: 'short',
    day: '2-digit',
    month: 'short',
    year: 'numeric',
    timeZone: 'UTC',
  });
}

function getTimezoneOffset(timestamp: number, timezone: string) {
  const parts = new Intl.DateTimeFormat('en', {
    timeZone: timezone,
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
    second: '2-digit',
    hourCycle: 'h23',
  }).formatToParts(new Date(timestamp));
  const part = (type: string) => Number(parts.find((entry) => entry.type === type)?.value);
  const wallTime = Date.UTC(
    part('year'),
    part('month') - 1,
    part('day'),
    part('hour'),
    part('minute'),
    part('second'),
  );
  return wallTime - Math.floor(timestamp / 1000) * 1000;
}
