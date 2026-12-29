import { test } from 'node:test';
import assert from 'node:assert/strict';
import { activityByDay, streak, calendar, minutesByWeek, minutesByBoard } from '../src/renderer/js/core/stats.js';

// Horários ao meio-dia local, para não trocar de dia por fuso.
const at = (day, h = 12) => { const [y, m, d] = day.split('-').map(Number); return new Date(y, m - 1, d, h).toISOString(); };

test('dias ativos juntam sessões, revisões e respostas', () => {
  const a = activityByDay({
    sessions: [{ at: at('2026-12-28'), minutes: 20 }, { at: at('2026-12-28', 18), minutes: 15 }, { at: at('2026-12-20'), minutes: 0.2 }],
    reviews: [{ at: at('2026-12-27') }],
    answers: [{ at: at('2026-12-26') }],
  });
  assert.equal(a.minutes.get('2026-12-28'), 35);
  assert.deepEqual([...a.active].sort(), ['2026-12-26', '2026-12-27', '2026-12-28']);
});

test('dias seguidos contam até ontem se hoje ainda não estudou', () => {
  const active = new Set(['2026-12-26', '2026-12-27', '2026-12-28']);
  assert.equal(streak(active, '2026-12-28'), 3);
  assert.equal(streak(active, '2026-12-29'), 3);
  assert.equal(streak(active, '2026-12-30'), 0);
  assert.equal(streak(new Set(), '2026-12-29'), 0);
});

test('calendário em semanas de segunda a domingo com níveis', () => {
  const minutes = new Map([['2026-12-28', 70], ['2026-12-22', 20]]);
  const active = new Set(['2026-12-28', '2026-12-22', '2026-12-23']);
  const cols = calendar({ minutes, active }, { weeks: 2, today: '2026-12-29' });
  assert.equal(cols.length, 2);
  assert.equal(cols[1][0].date, '2026-12-28', 'última coluna começa na segunda desta semana');
  assert.equal(cols[0][0].date, '2026-12-21');
  assert.equal(cols[1][0].level, 4);
  assert.equal(cols[0][1].level, 2);
  assert.equal(cols[0][2].level, 1, 'só revisão');
  assert.equal(cols[1][2].future, true);
});

test('minutos por semana e por quadro', () => {
  const sessions = [
    { at: at('2026-12-28'), minutes: 30, boardId: 'b1' },
    { at: at('2026-12-29'), minutes: 10, boardId: 'b2' },
    { at: at('2026-12-22'), minutes: 25, boardId: 'b1' },
    { at: at('2026-10-01'), minutes: 99, boardId: 'b1' },
  ];
  const weeks = minutesByWeek(sessions, { weeks: 2, now: new Date(2026, 11, 29, 12) });
  assert.deepEqual(weeks, [{ week: '2026-12-21', minutes: 25 }, { week: '2026-12-28', minutes: 40 }]);
  const boards = [{ id: 'b1', title: 'Mat', color: '#f00' }, { id: 'b2', title: 'Bio', color: '#0f0' }, { id: 'b3', title: 'Vazio', color: '#00f' }];
  const by = minutesByBoard(sessions, boards, at('2026-12-01'));
  assert.deepEqual(by.map((b) => [b.title, b.minutes]), [['Mat', 55], ['Bio', 10]]);
});
