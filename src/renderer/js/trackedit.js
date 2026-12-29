// Editar a trilha depois de criada: refazer uma aula com a IA, dividir, inserir e mover aulas.
import { h, modal, toast, promptDialog } from './ui.js';
import { ai, showAiError } from './ai.js';
import { state, changed, addCards } from './state.js';
import { db } from './db.js';
import { makeLesson, uid } from './core/model.js';
import { newCard } from './core/srs.js';
import { addDays, toDay } from './core/dates.js';
import { moveLesson as moved, insertAfter, aiCardsOf } from './core/track.js';
import { boardCtx, lessonCtx } from './flows.js';

// Tira os cartões da IA da aula (os feitos pelo aluno ficam).
function dropAiCards(lesson) {
  const old = new Set(aiCardsOf(state.data.cards, lesson.id).map((c) => c.id));
  if (!old.size) return;
  state.data.cards = state.data.cards.filter((c) => !old.has(c.id));
  for (const id of old) db.deleteCard(id);
}

// Explicação, pontos essenciais e cartões da IA novos; quiz recriado no próximo fechamento.
export async function redoLesson(board, lesson, instructions = '') {
  const r = await ai('content', { board: boardCtx(board), lesson: lessonCtx(lesson), minutes: board.minutesPerSession, redo: true, instructions });
  lesson.content = r.content;
  if (r.keyPoints?.length) lesson.keyPoints = r.keyPoints;
  lesson.quiz = null;
  db.setQuiz(lesson.id, []);
  dropAiCards(lesson);
  const due = lesson.done ? addDays(toDay(), 1) : null;
  const cards = (r.cards || []).map((c) => ({ ...newCard({ id: uid('c'), boardId: board.id, lessonId: lesson.id, front: c.front, back: c.back, point: c.point || '' }), due }));
  db.saveLesson(board, lesson);
  if (cards.length) addCards(cards);
  changed();
}

export function redoDialog(board, lesson) {
  return modal((close) => {
    const ask = h('textarea', { class: 'field', rows: 3, maxlength: 600, placeholder: 'Ex.: mais exemplos do dia a dia; nível mais básico; foque em exercícios.' });
    const submit = h('button', { type: 'submit', class: 'btn primary' }, 'Refazer aula');
    setTimeout(() => ask.focus(), 0);
    return h('form', { class: 'modal-body', onsubmit: async (e) => {
      e.preventDefault();
      submit.disabled = true;
      submit.textContent = 'Refazendo…';
      try {
        await redoLesson(board, lesson, ask.value.trim());
        close(true);
        toast('Aula refeita.');
      } catch (err) {
        showAiError(err);
        submit.disabled = false;
        submit.textContent = 'Refazer aula';
      }
    } },
      h('h2', {}, 'Refazer esta aula'),
      h('label', { class: 'label' }, 'O que você quer diferente? (opcional)', ask),
      h('p', { class: 'field-hint' }, 'A IA escreve a explicação de novo e pode ajustar os pontos essenciais. As perguntas e os cartões da IA são trocados. Suas anotações, materiais e os cartões que você criou ficam.'),
      h('div', { class: 'actions' },
        h('button', { type: 'button', class: 'btn ghost', onclick: () => close(false) }, 'Cancelar'),
        submit));
  });
}

// Divide em duas: a aula atual vira a parte 1 e a parte 2 entra logo depois.
// fromAi: as duas partes ganham explicação nova na abertura; sem IA, a parte 1 mantém o texto.
export function applySplit(board, lesson, [a, b], { fromAi = true } = {}) {
  const i = board.lessons.indexOf(lesson);
  Object.assign(lesson, { title: a.title, objective: a.objective, keyPoints: a.keyPoints });
  if (fromAi) {
    lesson.content = '';
    lesson.quiz = null;
    db.setQuiz(lesson.id, []);
    dropAiCards(lesson);
  }
  const second = makeLesson(b);
  // Aula já concluída: a parte 2 também conta como concluída, para não travar o resto da linha.
  second.done = !!lesson.done;
  board.lessons = insertAfter(board.lessons, i, second);
  db.saveLesson(board, lesson);
  db.saveLesson(board, second);
  db.reorderLessons(board);
  changed();
  return second;
}

// Sem IA: metade dos pontos para cada parte.
function manualParts(lesson) {
  const kp = lesson.keyPoints || [];
  const half = Math.ceil(kp.length / 2);
  return [
    { title: `${lesson.title} (parte 1)`, objective: lesson.objective, keyPoints: kp.slice(0, half) },
    { title: `${lesson.title} (parte 2)`, objective: '', keyPoints: kp.slice(half) },
  ];
}

export function splitDialog(board, lesson) {
  return modal((close) => {
    let parts = null;
    let fromAi = false;
    const body = h('div', { class: 'split-parts' }, h('p', { class: 'muted' }, 'A IA está sugerindo como dividir…'), h('div', { class: 'progress-line' }));
    const submit = h('button', { type: 'submit', class: 'btn primary', disabled: true }, 'Dividir');
    const fields = [];
    const fill = () => {
      fields.length = 0;
      body.replaceChildren(...parts.map((p, i) => {
        const title = h('input', { type: 'text', class: 'field', value: p.title, maxlength: 120 });
        const objective = h('input', { type: 'text', class: 'field', value: p.objective, maxlength: 400 });
        fields.push({ title, objective });
        return h('fieldset', { class: 'split-part' },
          h('legend', {}, `Parte ${i + 1}`),
          h('label', { class: 'label' }, 'Título', title),
          h('label', { class: 'label' }, 'Objetivo', objective),
          p.keyPoints.length ? h('ul', { class: 'split-points' }, p.keyPoints.map((k) => h('li', {}, k))) : null);
      }), h('p', { class: 'field-hint' }, fromAi
        ? 'A parte 1 fica no lugar desta aula, com suas anotações e materiais; a parte 2 entra logo depois. As duas ganham explicação nova ao abrir.'
        : 'Sem a IA: a parte 1 fica com o texto desta aula, as anotações e os materiais; a parte 2 entra logo depois, sem conteúdo.'));
      submit.disabled = false;
      fields[1].title.focus();
    };
    window.trilho.keyStatus().then(async (k) => {
      if (k.hasKey) {
        try {
          parts = (await ai('split', { board: boardCtx(board), lesson: lessonCtx(lesson) })).parts;
          fromAi = true;
        } catch (err) {
          toast(`${err.message} Divida à mão.`, 'error');
        }
      }
      if (!parts) parts = manualParts(lesson);
      fill();
    });
    return h('form', { class: 'modal-body', onsubmit: (e) => {
      e.preventDefault();
      if (!parts) return;
      const edited = parts.map((p, i) => ({ ...p, title: fields[i].title.value.trim() || p.title, objective: fields[i].objective.value.trim() }));
      close(applySplit(board, lesson, edited, { fromAi }));
    } },
      h('h2', {}, 'Dividir em duas aulas'),
      body,
      h('div', { class: 'actions' },
        h('button', { type: 'button', class: 'btn ghost', onclick: () => close(null) }, 'Cancelar'),
        submit));
  }, { wide: true });
}

export async function insertLessonAfter(board, index) {
  const t = await promptDialog('Inserir aula', `Título da aula (entra depois da estação ${index + 1})`, '');
  if (!t) return null;
  const lesson = makeLesson({ title: t });
  board.lessons = insertAfter(board.lessons, index, lesson);
  db.saveLesson(board, lesson);
  db.reorderLessons(board);
  changed();
  return lesson;
}

export function moveLesson(board, index, delta) {
  const next = moved(board.lessons, index, delta);
  if (next === board.lessons) return false;
  board.lessons = next;
  db.reorderLessons(board);
  changed();
  return true;
}
