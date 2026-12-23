import { test } from 'node:test';
import assert from 'node:assert/strict';
import { toDay, addDays, diffDays } from '../src/renderer/js/core/dates.js';

test('toDay formata data local', () => {
  assert.equal(toDay(new Date(2026, 0, 5)), '2026-01-05');
});

test('addDays atravessa mês e ano', () => {
  assert.equal(addDays('2026-12-30', 3), '2027-01-02');
  assert.equal(addDays('2026-03-01', -1), '2026-02-28');
});

test('diffDays conta dias entre datas', () => {
  assert.equal(diffDays('2026-12-23', '2026-12-26'), 3);
  assert.equal(diffDays('2026-12-26', '2026-12-23'), -3);
});

test('semana começa na segunda às 0h e minutos ficam legíveis', async () => {
  const { weekStart, formatMinutes } = await import('../src/renderer/js/core/dates.js');
  assert.equal(weekStart(new Date(2026, 11, 23, 15, 30)).toDateString(), new Date(2026, 11, 21).toDateString()); // quarta -> segunda 21
  assert.equal(weekStart(new Date(2026, 11, 27, 9)).toDateString(), new Date(2026, 11, 21).toDateString()); // domingo -> segunda anterior
  assert.equal(weekStart(new Date(2026, 11, 21, 0, 0)).getHours(), 0);
  assert.equal(formatMinutes(45.4), '45 min');
  assert.equal(formatMinutes(85), '1 h 25 min');
  assert.equal(formatMinutes(120), '2 h');
});
