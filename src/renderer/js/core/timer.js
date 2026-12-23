// Fases de uma sessão de estudo e cálculo do tempo restante, sem depender da interface.

// Pomodoro: foco e pausa em ciclos; a última pausa é omitida.
export function pomodoroPhases({ focus, pause, cycles }) {
  const phases = [];
  for (let i = 0; i < cycles; i++) {
    phases.push({ kind: 'focus', minutes: focus, cycle: i + 1 });
    if (i < cycles - 1) phases.push({ kind: 'pause', minutes: pause, cycle: i + 1 });
  }
  return phases;
}

export function singlePhase(minutes) {
  return [{ kind: 'focus', minutes, cycle: 1 }];
}

// elapsedMs: tempo corrido (sem contar pausas manuais).
// Devolve a fase atual, o tempo restante dela e se a sessão terminou.
export function locate(phases, elapsedMs) {
  let acc = 0;
  for (let i = 0; i < phases.length; i++) {
    const len = phases[i].minutes * 60000;
    if (elapsedMs < acc + len) return { index: i, phase: phases[i], remainingMs: acc + len - elapsedMs, ended: false };
    acc += len;
  }
  return { index: phases.length - 1, phase: phases[phases.length - 1], remainingMs: 0, ended: true };
}

// Minutos de foco já cumpridos (pausas do Pomodoro não contam).
export function focusedMinutes(phases, elapsedMs) {
  let acc = 0;
  let focused = 0;
  for (const p of phases) {
    const len = p.minutes * 60000;
    const done = Math.min(len, Math.max(0, elapsedMs - acc));
    if (p.kind === 'focus') focused += done;
    acc += len;
  }
  return Math.round((focused / 60000) * 10) / 10;
}

export function totalMinutes(phases) {
  return phases.reduce((s, p) => s + p.minutes, 0);
}

export function formatClock(ms) {
  const s = Math.max(0, Math.ceil(ms / 1000));
  const m = Math.floor(s / 60);
  return `${String(m).padStart(2, '0')}:${String(s % 60).padStart(2, '0')}`;
}
