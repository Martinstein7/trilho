// Lembrete diário de revisão: no horário escolhido, uma vez por dia, só se houver cartões.
import { toDay } from '../renderer/js/core/dates.js';

const SECONDS_PER_CARD = 25;

// "19:00" -> minutos desde a meia-noite; inválido volta para 19:00.
export function parseTime(hhmm) {
  const m = /^(\d{1,2}):(\d{2})$/.exec(String(hhmm || ''));
  if (!m || Number(m[1]) > 23 || Number(m[2]) > 59) return 19 * 60;
  return Number(m[1]) * 60 + Number(m[2]);
}

// O lembrete de hoje já pode sair?
export function reminderDue({ now = new Date(), enabled = true, time = '19:00', lastDay = '' }) {
  if (!enabled) return false;
  const today = toDay(now);
  if (lastDay === today) return false;
  return now.getHours() * 60 + now.getMinutes() >= parseTime(time);
}

export function reminderText(count) {
  const min = Math.max(1, Math.round((count * SECONDS_PER_CARD) / 60));
  return {
    title: 'Hora de revisar',
    body: `${count} ${count === 1 ? 'cartão' : 'cartões'} para revisar hoje (cerca de ${min} min).`,
  };
}

// Confere a cada minuto. getSettings e dueCount vêm do banco; notify mostra o aviso.
// Se a janela está em uso, não avisa (a pessoa já vê o número na Revisão), mas marca o dia.
export function createReminder({ getSettings, setSetting, dueCount, notify, isWindowFocused = () => false, clock = () => new Date() }) {
  let timer = null;
  function tick() {
    const s = getSettings();
    const now = clock();
    if (!reminderDue({ now, enabled: s.reminderOn !== false, time: s.reminderTime, lastDay: s.lastReminderDay })) return false;
    const today = toDay(now);
    setSetting('lastReminderDay', today);
    const n = dueCount(today);
    if (!n || isWindowFocused()) return false;
    notify(reminderText(n));
    return true;
  }
  return {
    tick,
    start(intervalMs = 60_000) {
      clearInterval(timer);
      timer = setInterval(tick, intervalMs);
      setTimeout(tick, 5000);
    },
    stop() { clearInterval(timer); },
  };
}
