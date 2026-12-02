/* global __dirname */
const assert = require('node:assert/strict');
const { readFileSync } = require('node:fs');
const { join } = require('node:path');
const { test } = require('node:test');
const ts = require('typescript');

const source = readFileSync(join(__dirname, '../src/services/healthReminders.ts'), 'utf8');
const { outputText } = ts.transpileModule(source, {
  compilerOptions: { module: ts.ModuleKind.CommonJS },
});

function load(dependencies = {}) {
  const module = { exports: {} };
  new Function('require', 'module', 'exports', outputText)((id) => dependencies[id] ?? {}, module, module.exports);
  return module.exports;
}

function mockAppState(state = 'active') {
  const listeners = new Set();
  return {
    currentState: state,
    listeners,
    addEventListener(event, listener) {
      assert.equal(event, 'change');
      listeners.add(listener);
      return { remove: () => listeners.delete(listener) };
    },
    change(state) {
      this.currentState = state;
      for (const listener of listeners) listener(state);
    },
  };
}

test('enabling health reminders waits five minutes and produces exactly two ticks in ten minutes', ({ mock }) => {
  mock.timers.enable({ apis: ['setInterval'] });
  const { startHealthReminderTimer } = load();
  const appState = mockAppState();
  const remind = mock.fn();
  const stop = startHealthReminderTimer(appState, remind);
  mock.timers.tick(299_999);
  assert.equal(remind.mock.callCount(), 0);
  mock.timers.tick(1);
  assert.equal(remind.mock.callCount(), 1);
  mock.timers.tick(300_000);
  assert.equal(remind.mock.callCount(), 2);
  stop();
});

test('backgrounding or becoming inactive discards the partial countdown and waits five fresh active minutes', ({ mock }) => {
  mock.timers.enable({ apis: ['setInterval'] });
  const { startHealthReminderTimer } = load();
  const appState = mockAppState('background');
  const remind = mock.fn();
  const stop = startHealthReminderTimer(appState, remind);
  mock.timers.tick(900_000);
  assert.equal(remind.mock.callCount(), 0);
  appState.change('active');
  mock.timers.tick(200_000);
  appState.change('inactive');
  appState.change('background');
  mock.timers.tick(900_000);
  appState.change('active');
  mock.timers.tick(299_999);
  assert.equal(remind.mock.callCount(), 0);
  mock.timers.tick(1);
  assert.equal(remind.mock.callCount(), 1);
  stop();
});

test('turning reminders off or closing the app cleans up, and reinitializing with the preference enabled starts once', ({ mock }) => {
  mock.timers.enable({ apis: ['setInterval'] });
  const { startHealthReminderTimer } = load();
  const appState = mockAppState();
  const remind = mock.fn();
  const stop = startHealthReminderTimer(appState, remind);
  mock.timers.tick(250_000);
  stop();
  assert.equal(appState.listeners.size, 0);
  assert.equal(remind.mock.callCount(), 0);
  mock.timers.tick(600_000);
  const stopAfterRestart = load().startHealthReminderTimer(appState, remind);
  assert.equal(appState.listeners.size, 1);
  mock.timers.tick(200_000);
  appState.change('active');
  mock.timers.tick(100_000);
  assert.equal(remind.mock.callCount(), 1);
  stopAfterRestart();
  mock.timers.tick(300_000);
  assert.equal(remind.mock.callCount(), 1);
  assert.equal(appState.listeners.size, 0);
});

