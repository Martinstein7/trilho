// Treino de um ponto fraco: reforço curto feito pela IA (com os materiais da aula),
// material novo se quiser e 3 perguntas para confirmar. Ou só os cartões daquele ponto.
import { h, clear, lineStyle, markdown, joinSep, plural, toast } from '../ui.js';
import { icon } from '../icons.js';
import { go } from '../app.js';
import { state, getLesson } from '../state.js';
import { db } from '../db.js';
import { ai, showAiError } from '../ai.js';
import { boardCtx, lessonCtx } from '../flows.js';
import { makeMaterial } from '../core/model.js';
import { matchPoint } from '../core/weak.js';
import { loadProgress, cardsForPoint } from '../progress-data.js';

export const name = 'practice';

export function render({ boardId, lessonId, point = '', cardsOnly = false }) {
  const { board, lesson } = getLesson(boardId, lessonId);
  if (!lesson) return h('div', { class: 'page' }, 'Aula não encontrada.');
  const label = point || lesson.title;
  const root = h('div', { class: 'page narrow practice', style: lineStyle(board.color) });
  const back = () => go('progress');
  const header = (eyebrow) => [
    h('button', { class: 'link-btn', onclick: back }, 'Voltar ao progresso'),
    h('p', { class: 'eyebrow' }, joinSep([eyebrow, board.title, point ? lesson.title : null].filter(Boolean))),
    h('h1', {}, label),
  ];

  // Perguntas já vistas sobre o ponto, para a IA não repetir.
  const seen = (lesson.quiz || []).filter((q) => !point || matchPoint(q.point, lesson.keyPoints) === point).map((q) => q.question);

  function loading(text) {
    clear(root, ...header('Ponto fraco'), h('p', { class: 'lead' }, text), h('div', { class: 'progress-line' }));
  }

  // ---------- Cartões do ponto ----------
  function startCards() {
    const cards = cardsForPoint(state.data.cards, lesson, point);
    import('../cardtrainer.js').then(({ cardTrainer }) => {
      clear(root, ...header('Treinar cartões'),
        cardTrainer([...cards].sort(() => Math.random() - 0.5), { color: board.color, onFinish: (c) => finish({ cards: c }) }));
    });
  }

  // ---------- Reforço ----------
  async function startReinforce() {
    loading('Preparando um reforço só deste ponto…');
    let r;
    try {
      r = await ai('weak', { board: boardCtx(board), lesson: lessonCtx(lesson), lessonId: lesson.id, point, seen });
    } catch (err) {
      showAiError(err);
      clear(root, ...header('Ponto fraco'),
        h('p', { class: 'lead' }, 'Não deu para preparar o reforço agora.'),
        h('div', { class: 'row wrap' },
          h('button', { class: 'btn primary', onclick: startReinforce }, icon('refresh'), 'Tentar de novo'),
          cardsForPoint(state.data.cards, lesson, point).length ? h('button', { class: 'btn', onclick: startCards }, icon('cards'), 'Treinar cartões') : null,
          h('button', { class: 'btn ghost', onclick: back }, 'Voltar')));
      return;
    }
    const found = h('div', { class: 'stack found' });
    const findBtn = h('button', { class: 'btn', type: 'button', onclick: () => findMaterial(findBtn, found) }, icon('search'), 'Buscar material novo');
    clear(root, ...header('Reforço'),
      h('article', { class: 'reading practice-body' }, markdown(r.content)),
      h('section', { class: 'practice-more' },
        h('h2', {}, 'Quer outro material sobre isso?'),
        h('p', { class: 'muted' }, 'A IA procura um vídeo ou artigo que explique este ponto de outro jeito. Você escolhe se adiciona à aula.'),
        findBtn, found),
      h('div', { class: 'row end' },
        h('button', { class: 'btn line big', onclick: () => quiz(r.questions) }, `Responder ${plural(r.questions.length, 'pergunta', 'perguntas')}`, icon('arrow'))));
  }

  async function findMaterial(btn, box) {
    btn.disabled = true;
    clear(box, h('p', { class: 'muted' }, 'Procurando…'));
    try {
      const existing = lesson.materials.map((m) => m.url).filter(Boolean);
      const s = await ai('search', { board: boardCtx(board), lesson: lessonCtx(lesson), extra: `reforçar só este ponto: ${label}. Prefira explicações diferentes e introdutórias.`, existing });
      const items = (s.materials || []).slice(0, 3);
      if (!items.length) return clear(box, h('p', { class: 'muted' }, 'Não achei material novo confiável agora.'));
      clear(box, h('ul', { class: 'found-list' }, items.map((m) => {
        const add = h('button', { class: 'btn small', type: 'button', onclick: () => {
          lesson.materials.push(makeMaterial({ ...m, source: 'ai', reason: `Para reforçar: ${label}` }));
          db.setMaterials(lesson);
          add.disabled = true;
          add.textContent = 'Adicionado à aula';
          toast('Material adicionado à aula.');
        } }, icon('plus'), 'Adicionar à aula');
        return h('li', {},
          icon(m.type === 'video' ? 'video' : m.type === 'pdf' ? 'file' : 'article'),
          h('span', { class: 'found-title' }, m.title),
          h('button', { class: 'btn ghost small', type: 'button', onclick: () => window.trilho.openExternal(m.url) }, icon('external'), 'Abrir'),
          add);
      })));
    } catch (err) {
      showAiError(err);
      clear(box);
    } finally {
      btn.disabled = false;
    }
  }

  // ---------- 3 perguntas ----------
  function quiz(questions) {
    const answers = [];
    let i = 0;
    const step = () => {
      const q = questions[i];
      let chosen = null;
      const feedback = h('div', { class: 'feedback', hidden: true });
      const next = h('button', { class: 'btn primary big', hidden: true, onclick: () => {
        answers.push({ point, correct: chosen === q.answer });
        i += 1;
        if (i < questions.length) step();
        else finish({ answers });
      } }, i === questions.length - 1 ? 'Ver resultado' : 'Próxima', icon('arrow'));
      const options = q.options.map((text, idx) => h('button', { class: 'option', onclick: () => {
        if (chosen !== null) return;
        chosen = idx;
        options.forEach((b, j) => {
          b.disabled = true;
          if (j === q.answer) b.classList.add('right');
          if (j === idx && idx !== q.answer) b.classList.add('wrong');
        });
        const ok = idx === q.answer;
        clear(feedback, h('strong', {}, ok ? 'Certo.' : `Não. A resposta é "${q.options[q.answer]}".`), ' ', q.explanation || '');
        feedback.className = `feedback ${ok ? 'ok' : 'bad'}`;
        feedback.hidden = false;
        next.hidden = false;
        next.focus();
      } }, h('span', { class: 'option-letter' }, 'ABCD'[idx]), h('span', {}, text)));
      clear(root,
        h('div', { class: 'quiz-progress', 'aria-hidden': 'true' }, questions.map((_, j) => h('span', { class: j < i ? 'done' : j === i ? 'now' : '' }))),
        h('p', { class: 'eyebrow' }, `Pergunta ${i + 1} de ${questions.length} · ${label}`),
        h('h2', { class: 'question' }, q.question),
        h('div', { class: 'options' }, options),
        feedback,
        h('div', { class: 'row end' }, next));
      options[0].focus();
    };
    step();
  }

  // ---------- Fim ----------
  async function finish({ answers, cards }) {
    if (answers) db.recordPractice(lesson.id, answers);
    let still = true;
    try {
      const { weak } = await loadProgress({ limit: 50 });
      still = weak.some((w) => w.lessonId === lesson.id && w.point === point);
    } catch {
      /* sem a conta, mostra só o resultado */
    }
    const right = answers ? answers.filter((a) => a.correct).length : 0;
    const title = answers ? `Você acertou ${right} de ${answers.length}.` : 'Treino concluído.';
    const lead = still
      ? 'Este ponto ainda está na sua lista. Vale voltar a ele amanhã: revisar em dias diferentes fixa mais.'
      : 'Este ponto saiu da sua lista de pontos fracos.';
    clear(root, ...header(answers ? 'Resultado' : 'Cartões'),
      h('div', { class: `practice-result ${still ? 'still' : 'cleared'}` },
        h('p', { class: 'practice-score' }, title),
        cards ? h('p', { class: 'muted' }, `Errei: ${cards.errei}. Lembrei: ${cards.lembrei}. Fácil: ${cards.facil}.`) : null,
        h('p', { class: 'lead' }, lead)),
      h('div', { class: 'row wrap' },
        h('button', { class: 'btn primary', onclick: back }, 'Voltar ao progresso'),
        h('button', { class: 'btn', onclick: () => go('lesson', { boardId: board.id, lessonId: lesson.id }) }, 'Abrir a aula')));
  }

  if (cardsOnly) startCards();
  else startReinforce();
  return root;
}
