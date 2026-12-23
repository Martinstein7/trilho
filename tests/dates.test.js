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
