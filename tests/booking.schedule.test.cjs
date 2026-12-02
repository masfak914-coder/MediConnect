/* global __dirname */
const assert = require('node:assert/strict');
const { readFileSync } = require('node:fs');
const { join } = require('node:path');
const { test } = require('node:test');
const ts = require('typescript');

const source = readFileSync(join(__dirname, '../src/data/bookingSchedule.ts'), 'utf8');
const { outputText } = ts.transpileModule(source, {
  compilerOptions: { module: ts.ModuleKind.CommonJS },
});
const compiled = { exports: {} };
new Function('require', 'exports', outputText)(require, compiled.exports);
const { getAppointmentStart, getAvailableDates, getAvailableTimes, getColomboDate, getReservationId, isValidScheduleTime } = compiled.exports;
const schedule = {
  doctorId: 'dr-n-perera',
  active: true,
  schedule: {
    '2026-12-01': ['09:00', '10:30', '14:00', '16:00'],
    '2026-12-02': ['09:30', '11:00', '15:00'],
    '2026-12-03': ['10:00', '11:30', '14:30'],
    '2026-12-04': ['09:00', '11:00', '14:00'],
    '2026-12-05': ['09:30', '10:30', '15:30', '16:00'],
    '2026-12-06': ['10:00', '13:00', '14:30'],
    '2026-12-07': ['09:00', '11:30', '15:00', '16:00'],
    '2026-11-25': ['09:00', '10:00', '11:00'],
  },
};
const currentColomboTime = Date.parse('2026-11-26T14:00:00+05:30');

test('only future schedule dates are returned using Asia/Colombo', () => {
  assert.deepEqual(getAvailableDates(schedule, currentColomboTime), [
    '2026-12-01', '2026-12-02', '2026-12-03', '2026-12-04', '2026-12-05', '2026-12-06', '2026-12-07',
  ]);
  assert.equal(getColomboDate(Date.parse('2026-11-26T20:00:00Z')), '2026-11-27');
  assert.equal(getAvailableDates(schedule, Date.parse('2026-12-02T19:00:00Z')).length, 5);
  assert.deepEqual(getAvailableDates({ ...schedule, active: false }, currentColomboTime), []);
});

test('times are read exactly from the matching Firestore schedule date', () => {
  assert.deepEqual(getAvailableTimes(schedule, '2026-12-01'), ['09:00', '10:30', '14:00', '16:00']);
  assert.deepEqual(getAvailableTimes(schedule, '2026-12-02'), ['09:30', '11:00', '15:00']);
  assert.deepEqual(getAvailableTimes(schedule, '2026-02-30'), []);
  assert.deepEqual(getAvailableTimes({ ...schedule, active: false }, '2026-12-01'), []);
});

test('24-hour time validation accepts exact ASCII HH:mm and rejects malformed characters', () => {
  for (const time of ['09:00', '10:30', '14:00', '16:00']) {
    assert.equal(isValidScheduleTime(time), true, `${JSON.stringify(time)} should be accepted`);
  }
  for (const time of [
    '9:00',
    '24:00',
    '09:60',
    '09.00',
    ' 09:00',
    '09:00 ',
    '"09:00"',
    '09：00',
    '09:00\u200B',
    '09:\u200B00',
  ]) {
    assert.equal(isValidScheduleTime(time), false, `${JSON.stringify(time)} should be rejected`);
  }
});

test('24-hour schedule times use Colombo timestamps and stable reservation IDs', () => {
  assert.equal(getAppointmentStart('2026-12-01', '14:00'), Date.parse('2026-12-01T08:30:00Z'));
  assert.equal(getAppointmentStart('2026-12-01', '09:30 AM'), Date.parse('2026-12-01T04:00:00Z'));
  assert.equal(getReservationId('dr-n-perera', '2026-12-01', '14:00'), 'dr-n-perera_2026-12-01_14:00');
});
