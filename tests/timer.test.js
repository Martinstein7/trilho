import { test } from 'node:test';
import assert from 'node:assert/strict';
import { pomodoroPhases, singlePhase, locate, totalMinutes, formatClock, focusedMinutes } from '../src/renderer/js/core/timer.js';

test('pomodoro alterna foco e pausa sem pausa no fim', () => {
  const p = pomodoroPhases({ focus: 25, pause: 5, cycles: 3 });
  assert.deepEqual(p.map((x) => x.kind), ['focus', 'pause', 'focus', 'pause', 'focus']);
  assert.equal(totalMinutes(p), 85);
});

test('locate encontra a fase e o restante', () => {
  const p = pomodoroPhases({ focus: 25, pause: 5, cycles: 2 });
  let r = locate(p, 10 * 60000);
  assert.equal(r.phase.kind, 'focus');
  assert.equal(r.remainingMs, 15 * 60000);
  r = locate(p, 27 * 60000);
  assert.equal(r.phase.kind, 'pause');
  assert.equal(r.remainingMs, 3 * 60000);
  r = locate(p, 60 * 60000);
  assert.equal(r.ended, true);
});

test('bloco único termina no tempo certo', () => {
  assert.equal(locate(singlePhase(10), 9.99 * 60000).ended, false);
  assert.equal(locate(singlePhase(10), 10 * 60000).ended, true);
});

test('formatClock', () => {
  assert.equal(formatClock(65000), '01:05');
  assert.equal(formatClock(-5), '00:00');
  assert.equal(formatClock(1), '00:01');
});

test('minutos focados não contam as pausas do Pomodoro', () => {
  const p = pomodoroPhases({ focus: 25, pause: 5, cycles: 2 });
  assert.equal(focusedMinutes(p, 0), 0);
  assert.equal(focusedMinutes(p, 10 * 60000), 10);
  assert.equal(focusedMinutes(p, 28 * 60000), 25);
  assert.equal(focusedMinutes(p, 40 * 60000), 35);
  assert.equal(focusedMinutes(p, 999 * 60000), 50);
  assert.equal(focusedMinutes(singlePhase(30), 90000), 1.5);
});
