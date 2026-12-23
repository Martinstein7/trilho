// Sessão de estudo em andamento. Vive na barra de sessão, fora da tela da aula:
// o tique do relógio só altera texto, nunca recria a aula (o vídeo e as anotações continuam).
import { h, clear, modal, lineStyle } from './ui.js';
import { icon } from './icons.js';
import { pomodoroPhases, singlePhase, locate, formatClock, totalMinutes, focusedMinutes } from './core/timer.js';
import { settings, getLesson, setSetting } from './state.js';
import { db } from './db.js';

const TECHNIQUES = {
  pomodoro: { label: 'Pomodoro', text: 'Foco e pausa em ciclos.' },
  timebox: { label: 'Timeboxing', text: 'Um bloco de tempo com uma meta para o fim.' },
  pareto: { label: '80/20', text: 'Só os pontos essenciais e o material inicial.' },
};

let session = null;
let tickHandle = null;
let refs = null;
let goFn = null;

export function initSession(go) {
  goFn = go;
}

export function activeSession() {
  return session;
}

export function sessionFor(lessonId) {
  return session && session.lessonId === lessonId ? session : null;
}

// Diálogo para escolher a técnica e o tempo.
export function askSession({ boardId, lessonId, minutes, color }) {
  const s = settings();
  return modal((close) => {
    let technique = 'pomodoro';
    const minutesInput = h('input', { type: 'number', min: 1, max: 240, value: minutes, class: 'field' });
    const focus = h('input', { type: 'number', min: 1, max: 120, value: s.pomodoro.focus, class: 'field' });
    const pause = h('input', { type: 'number', min: 1, max: 60, value: s.pomodoro.pause, class: 'field' });
    const cycles = h('input', { type: 'number', min: 1, max: 12, value: s.pomodoro.cycles, class: 'field' });
    const goal = h('input', { type: 'text', class: 'field', placeholder: 'explicar com minhas palavras o que é…' });
    const pomodoroFields = h('div', { class: 'grid3' },
      h('label', { class: 'label' }, 'Foco (min)', focus),
      h('label', { class: 'label' }, 'Pausa (min)', pause),
      h('label', { class: 'label' }, 'Ciclos', cycles));
    const minutesField = h('label', { class: 'label' }, 'Duração (min)', minutesInput);
    const goalField = h('label', { class: 'label' }, 'Ao fim, quero conseguir…', goal);
    const choices = Object.entries(TECHNIQUES).map(([key, t]) =>
      h('button', { type: 'button', class: 'choice', 'aria-pressed': String(key === technique), onclick: () => pick(key) },
        h('strong', {}, t.label), h('span', {}, t.text)));
    const pick = (key) => {
      technique = key;
      Object.keys(TECHNIQUES).forEach((k, i) => choices[i].setAttribute('aria-pressed', String(k === key)));
      pomodoroFields.hidden = key !== 'pomodoro';
      minutesField.hidden = key === 'pomodoro';
      goalField.hidden = key !== 'timebox';
    };
    pick('pomodoro');
    const num = (el, min, max) => Math.min(max, Math.max(min, Math.round(Number(el.value) || min)));
    return h('form', { class: 'modal-body', onsubmit: (e) => {
      e.preventDefault();
      const pomodoro = { focus: num(focus, 1, 120), pause: num(pause, 1, 60), cycles: num(cycles, 1, 12) };
      if (technique === 'pomodoro') setSetting('pomodoro', pomodoro);
      if (technique === 'timebox' && !goal.value.trim()) { goal.focus(); return; }
      close(true);
      startSession({ boardId, lessonId, technique, minutes: num(minutesInput, 1, 240), pomodoro, goal: goal.value.trim() });
    } },
      h('h2', {}, 'Começar sessão'),
      h('div', { class: 'choice-list' }, choices),
      pomodoroFields, minutesField, goalField,
      h('div', { class: 'actions' },
        h('button', { type: 'button', class: 'btn ghost', onclick: () => close(false) }, 'Cancelar'),
        h('button', { type: 'submit', class: 'btn line' }, icon('play'), 'Começar')));
  }, { color });
}

export function startSession({ boardId, lessonId, technique, minutes, pomodoro, goal = '' }) {
  stopSession({ silent: true });
  const phases = technique === 'pomodoro' ? pomodoroPhases(pomodoro) : singlePhase(minutes);
  session = { boardId, lessonId, technique, goal, phases, startedAt: Date.now(), elapsedBefore: 0, runningSince: Date.now(), paused: false, lastIndex: 0, ended: false, ticks: 0 };
  // Registra a sessão no histórico; os minutos focados são atualizados durante e no fim.
  const s = session;
  s.record = db.startSession({ boardId, lessonId, technique, plannedMinutes: totalMinutes(phases) }).then((id) => (s.recordId = id), () => null);
  buildBar();
  tick();
  tickHandle = setInterval(tick, 1000);
  document.dispatchEvent(new CustomEvent('trilho:session', { detail: session }));
}

export function stopSession({ silent = false } = {}) {
  clearInterval(tickHandle);
  tickHandle = null;
  const had = session;
  if (had) recordFocus(had);
  session = null;
  const bar = document.getElementById('sessionbar');
  bar.hidden = true;
  clear(bar);
  refs = null;
  if (had && !silent) document.dispatchEvent(new CustomEvent('trilho:session', { detail: null }));
}

function elapsed(s = session) {
  return s.elapsedBefore + (s.paused ? 0 : Date.now() - s.runningSince);
}

// Grava os minutos focados da sessão até agora.
function recordFocus(s) {
  const minutes = focusedMinutes(s.phases, elapsed(s));
  if (s.recordId) db.endSession(s.recordId, minutes);
  else s.record?.then((id) => id && db.endSession(id, minutes));
}

// Usado ao fechar o app: grava a sessão em andamento.
export async function saveActiveSession() {
  if (!session) return;
  await session.record;
  recordFocus(session);
}

function togglePause() {
  if (!session || session.ended) return;
  if (session.paused) {
    session.runningSince = Date.now();
    session.paused = false;
  } else {
    session.elapsedBefore = elapsed();
    session.paused = true;
  }
  refs.pause.replaceChildren(icon(session.paused ? 'play' : 'pause'), session.paused ? 'Retomar' : 'Pausar');
  tick();
}

function addFive() {
  session.phases = [...session.phases, { kind: 'focus', minutes: 5, cycle: session.phases.length + 1, extra: true }];
  session.elapsedBefore = elapsed();
  session.runningSince = Date.now();
  session.paused = false;
  session.ended = false;
  buildBar();
  tick();
  tickHandle ||= setInterval(tick, 1000);
}

function lessonTitle() {
  const { lesson } = getLesson(session.boardId, session.lessonId);
  return lesson?.title ?? '';
}

function buildBar() {
  const bar = document.getElementById('sessionbar');
  const { board } = getLesson(session.boardId, session.lessonId);
  for (const [k, v] of Object.entries(lineStyle(board?.color) || {})) bar.style.setProperty(k, v);
  bar.hidden = false;
  bar.dataset.state = 'running';
  refs = {
    clock: h('span', { class: 'clock', role: 'timer', 'aria-live': 'off' }),
    phase: h('span', { class: 'phase' }),
    goal: h('span', { class: 'goal' }),
    pause: h('button', { class: 'btn small', onclick: togglePause }, icon('pause'), 'Pausar'),
  };
  clear(bar,
    refs.clock, refs.phase, refs.goal,
    h('button', { class: 'btn small', onclick: () => goFn('lesson', { boardId: session.boardId, lessonId: session.lessonId }) }, 'Ir para a aula'),
    refs.pause,
    h('button', { class: 'btn small', onclick: () => stopSession() }, icon('stop'), 'Parar'),
    h('button', { class: 'btn small solid', onclick: finishToClosing }, 'Fechar a aula', icon('arrow')));
}

function finishToClosing() {
  const { boardId, lessonId } = session;
  stopSession();
  goFn('closing', { boardId, lessonId });
}

function tick() {
  if (!session || !refs) return;
  const loc = locate(session.phases, elapsed());
  const t = TECHNIQUES[session.technique];
  if (loc.index !== session.lastIndex && !loc.ended) {
    session.lastIndex = loc.index;
    const msg = loc.phase.kind === 'pause' ? `Pausa de ${loc.phase.minutes} minutos. Levante, beba água.` : 'Pausa encerrada. De volta ao foco.';
    window.trilho.notify({ title: 'Trilho', body: msg });
  }
  refs.clock.textContent = formatClock(loc.remainingMs);
  const phaseText = session.technique === 'pomodoro'
    ? `${loc.phase.kind === 'pause' ? 'Pausa' : 'Foco'}, ciclo ${loc.phase.cycle} de ${session.phases.filter((p) => p.kind === 'focus' && !p.extra).length}`
    : `${t.label}, ${totalMinutes(session.phases)} min`;
  refs.phase.textContent = session.paused ? `${phaseText} (pausado)` : phaseText;
  refs.goal.textContent = session.goal ? `Meta: ${session.goal}` : lessonTitle();
  if (loc.ended && !session.ended) endSession();
  else if (++session.ticks % 60 === 0) recordFocus(session);
}

function endSession() {
  session.ended = true;
  // Congela o relógio no fim para "Mais 5 min" continuar de onde parou.
  session.elapsedBefore = totalMinutes(session.phases) * 60000;
  session.paused = true;
  clearInterval(tickHandle);
  tickHandle = null;
  const bar = document.getElementById('sessionbar');
  bar.dataset.state = 'ended';
  recordFocus(session);
  refs.clock.textContent = '00:00';
  refs.phase.textContent = 'Tempo esgotado';
  refs.pause.replaceWith(h('button', { class: 'btn small', onclick: addFive }, icon('plus'), 'Mais 5 min'));
  window.trilho.notify({ title: 'Tempo esgotado', body: session.goal ? `Você conseguiu: ${session.goal}?` : `Hora de fechar a aula "${lessonTitle()}".` });
}
