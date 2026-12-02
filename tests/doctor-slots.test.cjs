/* global __dirname */
const assert = require('node:assert/strict');
const { spawnSync } = require('node:child_process');
const { join } = require('node:path');
const { test } = require('node:test');

const script = join(__dirname, '../scripts/doctorSlots.cjs');
const date = new Date(Date.now() + 86_400_000).toISOString().slice(0, 10);
const preview = (...extra) => spawnSync(process.execPath, [script, '--project', 'demo-mediconnect', ...extra], { encoding: 'utf8' });

test('slot preview uses Colombo dates and generates stable IDs for the four doctors', () => {
  const result = preview('--dry-run', '--date', date,
    '--slot', 'dr-n-perera@09:00', '--slot', 'dr-a-fernando@09:30',
    '--slot', 'dr-s-jayasinghe@10:00', '--slot', 'dr-r-silva@10:30');
  assert.equal(result.status, 0, result.stderr);
  assert.match(result.stdout, /Mode: read-only preview/);
  const docs = result.stdout.trim().split('\n').slice(1);
  assert.equal(docs.length, 4);
  const [path, json] = docs[0].split(' {');
  assert.equal(path, 'doctorSlots/dr-n-perera_' + Date.parse(date + 'T03:30:00Z') / 1000);
  const fields = JSON.parse('{' + json);
  assert.equal(fields.startsAt, date + 'T03:30:00.000Z');
  assert.equal(fields.endsAt, date + 'T04:00:00.000Z');
  assert.deepEqual(fields.consultationTypes, ['In-person']);
  assert.equal(fields.remaining, 1);
  assert.equal(fields.active, true);
});

test('slot preview rejects invalid dates, overlapping proposals and unconfirmed writes', () => {
  const past = preview('--dry-run', '--date', '2000-02-09', '--slot', 'dr-n-perera@09:00');
  assert.match(past.stderr, /future slots/);
  const invalidDate = preview('--dry-run', '--date', '2026-02-30', '--slot', 'dr-n-perera@09:00');
  assert.match(invalidDate.stderr, /clinic date/);
  const overlapping = preview('--date', date, '--slot', 'dr-n-perera@09:00', '--slot', 'dr-n-perera@09:10');
  assert.match(overlapping.stderr, /overlap/);
  const wrongProject = preview('--apply', '--confirm-project', 'demo-other-project', '--date', date, '--slot', 'dr-n-perera@09:00');
  assert.match(wrongProject.stderr, /confirm-project matching/);
  for (const result of [past, invalidDate, overlapping, wrongProject]) assert.equal(result.status, 1);
});
