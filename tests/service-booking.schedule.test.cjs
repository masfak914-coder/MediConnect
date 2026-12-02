/* global __dirname */
const assert = require('node:assert/strict');
const { readFileSync } = require('node:fs');
const { join } = require('node:path');
const { test } = require('node:test');
const ts = require('typescript');

const root = join(__dirname, '..');
const modules = new Map();

function load(id) {
  if (modules.has(id)) return modules.get(id);
  const path = join(root, 'src', `${id.slice(2)}.ts`);
  const source = readFileSync(path, 'utf8');
  const { outputText } = ts.transpileModule(source, {
    compilerOptions: { module: ts.ModuleKind.CommonJS },
  });
  const module = { exports: {} };
  new Function('require', 'module', 'exports', outputText)((dependency) => {
    if (dependency === '@/data/bookingSchedule') return load('@/data/bookingSchedule');
    return require(dependency);
  }, module, module.exports);
  modules.set(id, module.exports);
  return module.exports;
}

const {
  addCalendarDays,
  getAvailableServiceBookingSessions,
  getServiceBookingCalendarAnchorDate,
  getServiceBookingDateRange,
  getServiceBookingSessionTime,
  getServiceBookingTimestamp,
  getDateInTimezone,
  isServiceBookingDateAllowed,
  isPreviousServiceBookingWeekAvailable,
  isServiceBookingSelectionAllowed,
} = load('@/data/serviceBookingSchedule');

const settings = {
  bookingWindowDays: 7,
  timezone: 'Asia/Colombo',
  active: true,
  morningTime: '09:00',
  afternoonTime: '14:00',
};
const now = Date.parse('2026-12-01T04:00:00.000Z');

test('service booking window uses the configured timezone and inclusive day count', () => {
  assert.deepEqual(getServiceBookingDateRange(settings, now), {
    startDate: '2026-12-01',
    endDate: '2026-12-07',
  });
  assert.equal(addCalendarDays('2026-12-31', 1), '2027-01-01');
  assert.equal(addCalendarDays('2026-11-30', 1), '2026-12-01');
  assert.equal(addCalendarDays('2026-12-31', 30), '2027-01-30');
  assert.equal(isServiceBookingDateAllowed('2026-12-01', settings, now), true);
  assert.equal(isServiceBookingDateAllowed('2026-12-07', settings, now), true);
  assert.equal(isServiceBookingDateAllowed('2026-12-08', settings, now), false);
  assert.equal(isServiceBookingDateAllowed('2026-02-30', settings, now), false);
  assert.equal(isServiceBookingDateAllowed('2026-12-02', { ...settings, active: false }, now), false);
  assert.equal(isServiceBookingDateAllowed('2026-12-02', { ...settings, active: false }, now), false);
});

test('30-day window runs forward from Colombo today and excludes past and out-of-range dates', () => {
  const fixedNow = Date.parse('2026-11-26T03:00:00.000Z');
  const thirtyDaySettings = { ...settings, bookingWindowDays: 30 };
  const { startDate, endDate } = getServiceBookingDateRange(thirtyDaySettings, fixedNow);
  const yesterday = addCalendarDays(startDate, -1);
  const tomorrow = addCalendarDays(startDate, 1);
  const dayAfterWindow = addCalendarDays(endDate, 1);
  const datesInWindow = (Date.parse(`${endDate}T00:00:00Z`) - Date.parse(`${startDate}T00:00:00Z`)) / 86_400_000 + 1;

  assert.equal(getDateInTimezone(fixedNow, 'Asia/Colombo'), startDate);
  assert.equal(datesInWindow, 30);
  assert.equal(endDate, addCalendarDays(startDate, 29));
  assert.deepEqual(getAvailableServiceBookingSessions(startDate, thirtyDaySettings, fixedNow), [
    { session: 'Morning', time: '09:00' },
    { session: 'Afternoon', time: '14:00' },
  ]);
  assert.deepEqual(getAvailableServiceBookingSessions(startDate, thirtyDaySettings, fixedNow + 60 * 60_000), [
    { session: 'Afternoon', time: '14:00' },
  ]);
  assert.equal(isServiceBookingDateAllowed(yesterday, thirtyDaySettings, fixedNow), false);
  assert.equal(isServiceBookingDateAllowed(startDate, thirtyDaySettings, fixedNow), true);
  assert.equal(isServiceBookingDateAllowed(tomorrow, thirtyDaySettings, fixedNow), true);
  assert.equal(isServiceBookingDateAllowed(endDate, thirtyDaySettings, fixedNow), true);
  assert.equal(isServiceBookingDateAllowed(dayAfterWindow, thirtyDaySettings, fixedNow), false);

  const yearEndNow = Date.parse('2026-12-31T18:00:00.000Z');
  const yearEndRange = getServiceBookingDateRange(thirtyDaySettings, yearEndNow);
  assert.equal(yearEndRange.startDate, getDateInTimezone(yearEndNow, 'Asia/Colombo'));
  assert.equal(yearEndRange.endDate, addCalendarDays(yearEndRange.startDate, 29));
});

test('week navigation cannot move entirely before the booking window', () => {
  const fixedNow = Date.parse('2026-11-26T03:00:00.000Z');
  const startDate = getDateInTimezone(fixedNow, 'Asia/Colombo');
  const weekday = new Date(`${startDate}T12:00:00Z`).getUTCDay();
  const visibleWeekStart = addCalendarDays(startDate, -((weekday + 6) % 7));
  const followingWeekStart = addCalendarDays(visibleWeekStart, 7);

  assert.equal(isPreviousServiceBookingWeekAvailable(visibleWeekStart, startDate), false);
  assert.equal(isPreviousServiceBookingWeekAvailable(followingWeekStart, startDate), true);
});

test('calendar uses the configured start date when the selected date is empty or invalid', () => {
  assert.equal(getServiceBookingCalendarAnchorDate('', '2026-12-01'), '2026-12-01');
  assert.equal(getServiceBookingCalendarAnchorDate(undefined, '2026-12-01'), '2026-12-01');
  assert.equal(getServiceBookingCalendarAnchorDate('2026-02-30', '2026-12-01'), '2026-12-01');
  assert.equal(getServiceBookingCalendarAnchorDate('2026-12-05', '2026-12-01'), '2026-12-05');
});

test('Firestore sessions provide exactly two configured times and hide times that have passed', () => {
  assert.equal(getServiceBookingSessionTime('Morning', settings), '09:00');
  assert.equal(getServiceBookingSessionTime('Afternoon', settings), '14:00');
  assert.deepEqual(getAvailableServiceBookingSessions('2026-12-02', settings, now), [
    { session: 'Morning', time: '09:00' },
    { session: 'Afternoon', time: '14:00' },
  ]);
  assert.deepEqual(getAvailableServiceBookingSessions('2026-12-01', settings, now), [
    { session: 'Afternoon', time: '14:00' },
  ]);
  assert.deepEqual(getAvailableServiceBookingSessions('2026-12-01', {
    ...settings,
    morningTime: '08:00',
    afternoonTime: '09:00',
  }, now), []);
});

test('configured wall-clock times are converted in the timezone and must be future', () => {
  assert.equal(getServiceBookingTimestamp('2026-12-01', '14:00', 'Asia/Colombo'), Date.parse('2026-12-01T08:30:00.000Z'));
  assert.equal(isServiceBookingSelectionAllowed('2026-12-01', 'Afternoon', settings, now), true);
  assert.equal(isServiceBookingSelectionAllowed('2026-12-01', 'Morning', settings, now), false);
  assert.equal(isServiceBookingSelectionAllowed('2026-12-08', 'Morning', settings, now), false);
  assert.equal(getServiceBookingTimestamp('2026-12-01', '09:00', 'America/New_York'), Date.parse('2026-12-01T14:00:00.000Z'));
});
