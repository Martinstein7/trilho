// Linha de metrô: cada aula é uma estação, a próxima parada fica em destaque.
import { h, lineStyle } from './ui.js';
import { lessonState, nextLessonIndex } from './core/progress.js';

const STATE_LABEL = { done: 'concluída', available: 'liberada', locked: 'bloqueada' };

// Linha horizontal compacta.
// highlight: índice da estação em destaque (padrão: a próxima aula do quadro; -1 para nenhuma).
// arriving: índice da estação que o trem ainda vai alcançar (fica apagada até acender).
// pin: texto curto acima da estação em destaque.
export function lineStrip(board, onStation, { highlight = nextLessonIndex(board), arriving = -1, pin = '' } = {}) {
  return h('ol', { class: 'strip', style: lineStyle(board.color), 'aria-label': `Linha ${board.title}` },
    board.lessons.map((lesson, i) => {
      const st = lessonState(board, i);
      const isNext = i === highlight && i !== arriving;
      return h('li', { class: `stop ${st}${isNext ? ' next' : ''}${i === arriving ? ' arriving' : ''}` },
        isNext && pin ? h('span', { class: 'stop-pin' }, pin) : null,
        h('button', {
          type: 'button',
          class: 'station',
          disabled: st === 'locked' || !onStation,
          title: `${i + 1}. ${lesson.title} (${STATE_LABEL[st]})`,
          'aria-label': `${i + 1}. ${lesson.title}, ${isNext ? 'próxima parada' : STATE_LABEL[st]}`,
          onclick: () => onStation?.(lesson, i),
        }),
        h('span', { class: 'stop-name' }, lesson.title));
    }));
}

const reducedMotion = () => matchMedia('(prefers-reduced-motion: reduce)').matches;

// Aprovação: o trem sai da estação concluída, vai até a próxima e ela acende.
// Dura até ~800 ms, não bloqueia nada e pula para o fim com um clique ou uma tecla.
export function passAnimation(board, fromIndex) {
  const to = Math.min(fromIndex + 1, board.lessons.length - 1);
  const strip = lineStrip(board, null, { highlight: to, arriving: to });
  const train = h('span', { class: 'train', 'aria-hidden': 'true' });
  const wrap = h('div', { class: 'pass-line', style: lineStyle(board.color), role: 'img', 'aria-label': to > fromIndex ? `O trem chegou à estação ${to + 1}: ${board.lessons[to].title}` : 'Linha concluída' }, strip, train);
  let anim = null;
  let finished = false;

  const finish = () => {
    if (finished) return;
    finished = true;
    anim?.finish();
    const li = strip.children[to];
    li?.classList.remove('arriving');
    li?.classList.add('lit');
    document.removeEventListener('keydown', skip, true);
  };
  const skip = () => anim?.finish() ?? finish();
  wrap.addEventListener('click', skip);
  document.addEventListener('keydown', skip, true);

  // Começa depois de entrar na tela, quando as posições já existem.
  requestAnimationFrame(() => requestAnimationFrame(() => {
    if (!wrap.isConnected) return finish();
    const box = wrap.getBoundingClientRect();
    const center = (i) => {
      const s = strip.children[i]?.querySelector('.station')?.getBoundingClientRect();
      return s ? s.left + s.width / 2 - box.left : 0;
    };
    const x0 = center(fromIndex);
    const x1 = center(to);
    // Mantém as duas estações visíveis quando a linha é longa.
    const visible = x1 - wrap.clientWidth * 0.6;
    if (visible > 0) strip.scrollLeft = visible;
    const shift = strip.scrollLeft;
    train.style.left = `${x0 - shift}px`;
    if (to === fromIndex || reducedMotion()) {
      train.style.transform = `translateX(${x1 - x0}px)`;
      return finish();
    }
    anim = train.animate([{ transform: 'translateX(0)' }, { transform: `translateX(${x1 - x0}px)` }], { duration: 600, easing: 'cubic-bezier(0.4, 0, 0.2, 1)', fill: 'forwards' });
    anim.onfinish = finish;
  }));
  return wrap;
}
