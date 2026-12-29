import { test } from 'node:test';
import assert from 'node:assert/strict';
import { parseTime, reminderDue, reminderText, createReminder } from '../src/main/reminder.js';

const at = (h, m = 0) => new Date(2026, 11, 29, h, m);

test('horário do lembrete', () => {
  assert.equal(parseTime('19:00'), 1140);
  assert.equal(parseTime('7:05'), 425);
  assert.equal(parseTime('25:00'), 1140);
  assert.equal(parseTime(''), 1140);
});

test('lembrete sai depois do horário, uma vez por dia, se ligado', () => {
  assert.equal(reminderDue({ now: at(18, 59), time: '19:00' }), false);
  assert.equal(reminderDue({ now: at(19, 0), time: '19:00' }), true);
  assert.equal(reminderDue({ now: at(22, 0), time: '19:00', lastDay: '2026-12-29' }), false);
  assert.equal(reminderDue({ now: at(22, 0), time: '19:00', lastDay: '2026-12-28' }), true);
  assert.equal(reminderDue({ now: at(22, 0), time: '19:00', enabled: false }), false);
});

test('texto com tempo estimado', () => {
  assert.deepEqual(reminderText(12), { title: 'Hora de revisar', body: '12 cartões para revisar hoje (cerca de 5 min).' });
  assert.equal(reminderText(1).body, '1 cartão para revisar hoje (cerca de 1 min).');
});

test('avisa só com cartões e com a janela fora de uso, e marca o dia', () => {
  const settings = { reminderTime: '19:00' };
  const sent = [];
  let due = 12;
  let focused = false;
  const r = createReminder({
    getSettings: () => settings,
    setSetting: (k, v) => { settings[k] = v; },
    dueCount: () => due,
    notify: (n) => sent.push(n.body),
    isWindowFocused: () => focused,
    clock: () => at(19, 30),
  });
  assert.equal(r.tick(), true);
  assert.equal(settings.lastReminderDay, '2026-12-29');
  assert.equal(r.tick(), false, 'só uma vez por dia');
  settings.lastReminderDay = '';
  due = 0;
  assert.equal(r.tick(), false, 'sem cartões, sem aviso');
  settings.lastReminderDay = '';
  due = 3;
  focused = true;
  assert.equal(r.tick(), false, 'janela em uso, sem aviso');
  assert.equal(sent.length, 1);
});
