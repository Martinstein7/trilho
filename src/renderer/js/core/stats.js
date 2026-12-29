// Ritmo de estudo: dias estudados, dias seguidos, calendário e tempo por semana e por quadro.
import { toDay, addDays, weekStart } from './dates.js';

const day = (iso) => toDay(new Date(iso));

// Minutos focados por dia e dias com qualquer atividade (sessão, revisão de cartões ou respostas).
export function activityByDay({ sessions = [], reviews = [], answers = [] }) {
  const minutes = new Map();
  const active = new Set();
  for (const s of sessions) {
    const d = day(s.at);
    minutes.set(d, (minutes.get(d) || 0) + (Number(s.minutes) || 0));
    if ((Number(s.minutes) || 0) >= 1) active.add(d);
  }
  for (const r of reviews) active.add(day(r.at));
  for (const a of answers) active.add(day(a.at));
  return { minutes, active };
}

// Dias seguidos até hoje. Se hoje ainda não estudou, conta até ontem (a sequência ainda não quebrou).
export function streak(active, today = toDay()) {
  let d = active.has(today) ? today : addDays(today, -1);
  let n = 0;
  while (active.has(d)) {
    n++;
    d = addDays(d, -1);
  }
  return n;
}

// Calendário em colunas de semanas (segunda a domingo), terminando na semana de hoje.
// level: 0 nada, 1 só revisão ou menos de 15 min, 2 até 30 min, 3 até 60 min, 4 mais de 60 min.
export function calendar({ minutes, active }, { weeks = 18, today = toDay() } = {}) {
  const [y, m, d] = today.split('-').map(Number);
  const firstMonday = toDay(weekStart(new Date(y, m - 1, d)));
  const start = addDays(firstMonday, -7 * (weeks - 1));
  const cols = [];
  for (let w = 0; w < weeks; w++) {
    const col = [];
    for (let i = 0; i < 7; i++) {
      const date = addDays(start, w * 7 + i);
      const min = Math.round(minutes.get(date) || 0);
      let level = 0;
      if (active.has(date) || min > 0) level = min > 60 ? 4 : min > 30 ? 3 : min >= 15 ? 2 : 1;
      col.push({ date, minutes: min, level, future: date > today });
    }
    cols.push(col);
  }
  return cols;
}

// Minutos por semana, das mais antigas para a atual.
export function minutesByWeek(sessions, { weeks = 8, now = new Date() } = {}) {
  const current = toDay(weekStart(now));
  const out = [];
  for (let i = weeks - 1; i >= 0; i--) out.push({ week: addDays(current, -7 * i), minutes: 0 });
  for (const s of sessions) {
    const [y, m, d] = day(s.at).split('-').map(Number);
    const wk = toDay(weekStart(new Date(y, m - 1, d)));
    const slot = out.find((o) => o.week === wk);
    if (slot) slot.minutes += Number(s.minutes) || 0;
  }
  return out.map((o) => ({ ...o, minutes: Math.round(o.minutes) }));
}

// Minutos por quadro desde uma data, do maior para o menor. Quadros apagados somem.
export function minutesByBoard(sessions, boards, sinceIso) {
  const totals = new Map();
  for (const s of sessions) {
    if (sinceIso && s.at < sinceIso) continue;
    if (!s.boardId) continue;
    totals.set(s.boardId, (totals.get(s.boardId) || 0) + (Number(s.minutes) || 0));
  }
  return boards
    .map((b) => ({ boardId: b.id, title: b.title, color: b.color, minutes: Math.round(totals.get(b.id) || 0) }))
    .filter((x) => x.minutes > 0)
    .sort((a, b) => b.minutes - a.minutes);
}
