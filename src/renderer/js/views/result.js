// Resultado: nota, revisão das respostas e o próximo passo.
// Com a nota mínima, libera a próxima aula; abaixo, a IA cria um reforço dos pontos errados.
import { h, clear, toast, lineStyle } from '../ui.js';
import { icon } from '../icons.js';
import { go } from '../app.js';
import { state, getLesson, replaceBoard, settings, updateCards } from '../state.js';
import { db } from '../db.js';
import { recordAttempt, forcePass, nextLessonIndex } from '../core/progress.js';
import { missedPoints } from '../core/grading.js';
import { explainAnswers } from '../core/weak.js';
import { scheduleLessonCards } from '../core/srs.js';
import { toDay } from '../core/dates.js';
import { showAiError } from '../ai.js';
import { passAnimation } from '../subway.js';

export const name = 'result';

// Agenda a revisão dos cartões da aula aprovada e grava só os que mudaram.
function scheduleCards(lessonId) {
  const scheduled = scheduleLessonCards(state.data.cards, lessonId, toDay()).filter((c) => c.lessonId === lessonId);
  if (scheduled.length) updateCards(scheduled);
}

export function render({ boardId, lessonId, kind, result }) {
  let { board, lesson, index } = getLesson(boardId, lessonId);
  if (!lesson) return h('div', { class: 'page' }, 'Aula não encontrada.');
  const threshold = settings().passThreshold;

  // Registra a tentativa uma única vez.
  if (!result.recorded) {
    const out = recordAttempt(board, lessonId, { kind, percent: result.percent, date: new Date().toISOString() }, threshold);
    replaceBoard(out.board);
    result.recorded = true;
    result.passed = out.passed;
    ({ board, lesson, index } = getLesson(boardId, lessonId));
    // Cada resposta vai com o ponto essencial que cobra: é o que alimenta os pontos fracos.
    const answers = kind === 'quiz'
      ? (result.review || []).map((r) => ({ point: r.point, correct: r.correct }))
      : explainAnswers(lesson.keyPoints, result.missing || []);
    db.recordAttempt(lesson, { ...lesson.attempts.at(-1), answers });
    if (out.passed) scheduleCards(lessonId);
  }
  const passed = result.passed;

  const nextIdx = nextLessonIndex(board);
  const nextLesson = board.lessons[index + 1];
  const root = h('div', { class: 'page narrow result', style: lineStyle(board.color) });
  const actions = h('div', { class: 'row wrap' });
  const reinforceBox = h('div');

  const scoreRing = h('div', { class: `score ${passed ? 'pass' : 'fail'}` },
    h('span', { class: 'score-num' }, `${result.percent}%`),
    kind === 'quiz' ? h('span', { class: 'score-sub' }, `${result.correct} de ${result.total} certas`) : h('span', { class: 'score-sub' }, `nota ${(result.percent / 10).toFixed(1).replace('.', ',')} de 10`));

  if (passed) {
    actions.append(
      nextLesson
        ? h('button', { class: 'btn line big', onclick: () => go('lesson', { boardId, lessonId: nextLesson.id }) }, `Próxima estação: ${nextLesson.title}`, icon('arrow'))
        : h('button', { class: 'btn line big', onclick: () => go('board', { boardId }) }, 'Linha concluída. Ver o quadro', icon('arrow')),
      h('button', { class: 'btn big', onclick: () => go('home') }, 'Encerrar por hoje'));
  } else {
    actions.append(
      h('button', { class: 'btn primary big', onclick: () => go('closing', { boardId, lessonId }) }, icon('refresh'), 'Tentar de novo'),
      h('button', { class: 'btn big', onclick: () => {
        replaceBoard(forcePass(board, lessonId));
        db.setProgress(getLesson(boardId, lessonId).lesson);
        scheduleCards(lessonId);
        toast('Aula marcada como concluída.');
        const after = getLesson(boardId, lessonId);
        const nl = after.board.lessons[after.index + 1];
        go(nl ? 'lesson' : 'board', nl ? { boardId, lessonId: nl.id } : { boardId });
      } }, 'Passar mesmo assim'));
    makeReinforcement();
  }

  async function makeReinforcement() {
    const points = kind === 'quiz' ? missedPoints(result.review) : (result.missing || []);
    const wrong = kind === 'quiz' ? result.review.filter((r) => !r.correct).map((r) => ({ question: r.question, correct: r.options[r.answer], chosen: r.chosen == null ? null : r.options[r.chosen] })) : [];
    clear(reinforceBox, h('section', { class: 'reinforce-status' },
      h('h2', {}, 'Preparando um reforço'),
      h('p', {}, 'A IA está explicando de outro jeito só os pontos que faltaram e buscando materiais novos.'),
      h('div', { class: 'progress-line' })));
    try {
      const { createReinforcement } = await import('../flows.js');
      await createReinforcement(board, lesson, { points, wrong, feedback: result.feedback || '' });
      clear(reinforceBox, h('section', { class: 'reinforce-status ready' },
        h('h2', {}, 'Reforço pronto'),
        h('p', {}, points.length ? `Focado em: ${points.join('; ')}.` : 'Uma nova explicação dos pontos que faltaram.'),
        h('button', { class: 'btn line', onclick: () => go('lesson', { boardId, lessonId }) }, 'Estudar o reforço', icon('arrow'))));
    } catch (e) {
      clear(reinforceBox, h('section', { class: 'reinforce-status' },
        h('h2', {}, 'Reforço indisponível agora'),
        h('p', { class: 'muted' }, `${e.message} Revise os pontos abaixo na aula e tente de novo.`),
        points.length ? h('ul', {}, points.map((p) => h('li', {}, p))) : null));
      if (e.code === 'internal') showAiError(e);
    }
  }

  // Revisão de todas as respostas
  const review = kind === 'quiz'
    ? h('section', { class: 'review-list' },
        h('h2', {}, 'Revisão das respostas'),
        h('ol', {}, result.review.map((r) => h('li', { class: r.correct ? 'ok' : 'bad' },
          h('p', { class: 'rq' }, h('span', { class: 'mark' }, r.correct ? 'Certa' : 'Errada'), r.question),
          !r.correct ? h('p', { class: 'muted' }, r.chosen == null ? 'Em branco.' : `Sua resposta: ${r.options[r.chosen]}`) : null,
          h('p', {}, h('strong', {}, 'Resposta: '), r.options[r.answer]),
          r.explanation ? h('p', { class: 'muted' }, r.explanation) : null))))
    : h('section', { class: 'review-list' },
        h('h2', {}, 'Avaliação'),
        result.feedback ? h('p', { class: 'lead' }, result.feedback) : null,
        result.strengths?.length ? h('div', {}, h('h3', {}, 'O que ficou bom'), h('ul', {}, result.strengths.map((s) => h('li', {}, s)))) : null,
        result.missing?.length ? h('div', {}, h('h3', {}, 'O que faltou'), h('ul', {}, result.missing.map((s) => h('li', {}, s)))) : null,
        h('details', {}, h('summary', {}, 'Sua explicação'), h('p', { class: 'muted pre' }, result.text || '')));

  // Aprovou: o trem anda até a próxima estação (só na primeira vez que a tela aparece).
  const train = passed && !result.animated ? passAnimation(board, index) : null;
  result.animated = true;

  clear(root,
    h('p', { class: 'eyebrow' }, lesson.title),
    h('div', { class: 'result-head' },
      scoreRing,
      h('div', {},
        h('h1', {}, passed ? (lesson.forced ? 'Concluída.' : 'Passou. Próxima estação liberada.') : 'Ainda não deu.'),
        h('p', { class: 'lead' }, passed
          ? (nextIdx === -1 ? 'Você concluiu todas as estações desta linha.' : `Os cartões desta aula entram na revisão a partir de amanhã.`)
          : `A nota mínima é ${threshold}%. Um reforço curto costuma resolver.`))),
    train,
    actions,
    reinforceBox,
    review);
  return root;
}
