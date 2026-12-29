// Fechamento da aula: Perguntas, Explicar com as próprias palavras, Flashcards ou Só encerrar.
import { h, clear, toast, lineStyle } from '../ui.js';
import { icon } from '../icons.js';
import { go } from '../app.js';
import { getLesson, lessonCards, flush } from '../state.js';
import { gradeQuiz } from '../core/grading.js';
import { cardTrainer } from '../cardtrainer.js';
import { showAiError } from '../ai.js';
import { bindKeys } from '../shortcuts.js';

export const name = 'closing';

export function render({ boardId, lessonId }) {
  const { board, lesson } = getLesson(boardId, lessonId);
  if (!lesson) return h('div', { class: 'page' }, 'Aula não encontrada.');
  const root = h('div', { class: 'page narrow closing', style: lineStyle(board.color) });
  const back = () => go('lesson', { boardId, lessonId });

  function chooser() {
    const choices = [
      ['check', 'Perguntas', '7 perguntas de múltipla escolha, uma por vez, com correção explicada.', 'Vale nota', startQuiz],
      ['chat', 'Explicar com as próprias palavras', 'Você escreve o que entendeu e a IA dá nota e aponta o que faltou.', 'Vale nota', startExplain],
      ['cards', 'Flashcards', 'Treino rápido com os cartões da aula. Eles voltam nos próximos dias.', 'Sem nota', startCards],
      ['stop', 'Só encerrar por hoje', 'Tudo fica salvo. Você continua daqui depois.', null, async () => { await flush(); toast('Até a próxima. Suas anotações estão salvas.'); go('home'); }],
    ];
    const opt = (ic, title, text, tag, onclick, n) =>
      h('button', { class: 'close-option', onclick }, icon(ic), h('span', {}, h('strong', {}, title), h('span', {}, text)), tag ? h('span', { class: 'tag' }, tag) : h('span'), h('kbd', { 'aria-hidden': 'true' }, String(n)));
    const options = h('div', { class: 'close-options' }, choices.map((c, i) => opt(...c, i + 1)));
    clear(root,
      h('button', { class: 'link-btn', onclick: back }, 'Voltar para a aula'),
      h('p', { class: 'eyebrow' }, 'Fechamento'),
      h('h1', {}, lesson.title),
      h('p', { class: 'lead' }, 'Como você quer fechar esta aula?'),
      options);
    bindKeys(options, 'Fechamento', [
      ...choices.map(([, title, , , onclick], i) => ({ keys: [String(i + 1)], label: title, run: onclick })),
      { keys: ['Escape'], label: 'Voltar para a aula', run: back },
    ]);
  }

  function loading(text) {
    clear(root, h('p', { class: 'eyebrow' }, 'Um momento'), h('p', { class: 'lead' }, text), h('div', { class: 'progress-line' }));
  }

  // ---------- Perguntas ----------
  async function startQuiz() {
    let quiz = lesson.quiz;
    const fresh = (lesson.attempts || []).some((a) => a.kind === 'quiz');
    if (!quiz?.length || (fresh && lesson.content && !board.sample)) {
      loading('Criando as perguntas…');
      try {
        const { ensureQuiz } = await import('../flows.js');
        quiz = await ensureQuiz(board, lesson, { fresh });
      } catch (e) {
        showAiError(e);
        if (!lesson.quiz?.length) return chooser();
        quiz = lesson.quiz;
      }
    }
    runQuiz(quiz);
  }

  function runQuiz(quiz) {
    const answers = [];
    let i = 0;
    const step = () => {
      const q = quiz[i];
      let chosen = null;
      const feedback = h('div', { class: 'feedback', hidden: true });
      const next = h('button', { class: 'btn primary big', hidden: true, onclick: () => {
        answers[i] = chosen;
        i += 1;
        if (i < quiz.length) step();
        else go('result', { boardId, lessonId, kind: 'quiz', result: gradeQuiz(quiz, answers) });
      } }, i === quiz.length - 1 ? 'Ver resultado' : 'Próxima', icon('arrow'));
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
      const optionsBox = h('div', { class: 'options' }, options);
      bindKeys(optionsBox, 'Perguntas', [
        ...options.map((b, idx) => ({ keys: [String(idx + 1), 'abcd'[idx]], label: `Escolher a opção ${'ABCD'[idx]}`, run: () => b.click(), when: () => chosen === null })),
        { keys: ['Enter', 'ArrowRight'], label: i === quiz.length - 1 ? 'Ver resultado' : 'Próxima pergunta', run: () => next.click(), when: () => !next.hidden },
      ]);
      clear(root,
        h('div', { class: 'quiz-progress', 'aria-hidden': 'true' }, quiz.map((_, j) => h('span', { class: j < i ? 'done' : j === i ? 'now' : '' }))),
        h('p', { class: 'eyebrow' }, `Pergunta ${i + 1} de ${quiz.length}`),
        h('h2', { class: 'question' }, q.question),
        optionsBox,
        feedback,
        h('div', { class: 'row end' }, next));
      options[0].focus();
    };
    step();
  }

  // ---------- Explicar com as próprias palavras ----------
  function startExplain() {
    const ta = h('textarea', { class: 'field explain', rows: 12, placeholder: 'Explique como se estivesse ensinando alguém. Não precisa ser perfeito.' });
    const submit = h('button', { class: 'btn primary big', type: 'submit' }, 'Enviar para avaliação');
    clear(root,
      h('button', { class: 'link-btn', onclick: chooser }, 'Escolher outra forma'),
      h('p', { class: 'eyebrow' }, 'Explicar com as próprias palavras'),
      h('h2', {}, `O que você entendeu de "${lesson.title}"?`),
      lesson.keyPoints.length ? h('p', { class: 'muted' }, `Tente passar por: ${lesson.keyPoints.length} pontos essenciais da aula.`) : null,
      h('form', { class: 'stack', onsubmit: async (e) => {
        e.preventDefault();
        if (ta.value.trim().length < 40) return toast('Escreva um pouco mais, pelo menos algumas frases.');
        submit.disabled = true;
        submit.textContent = 'Avaliando…';
        try {
          const { gradeExplanation } = await import('../flows.js');
          const result = await gradeExplanation(board, lesson, ta.value.trim());
          go('result', { boardId, lessonId, kind: 'explain', result });
        } catch (err) {
          showAiError(err);
          submit.disabled = false;
          submit.textContent = 'Enviar para avaliação';
        }
      } }, ta, h('div', { class: 'row end' }, submit)));
    ta.focus();
  }

  // ---------- Flashcards ----------
  async function startCards() {
    let cards = lessonCards(lesson.id);
    if (!cards.length) {
      loading('Criando os cartões da aula…');
      try {
        const { ensureCards } = await import('../flows.js');
        cards = await ensureCards(board, lesson);
      } catch (e) {
        showAiError(e);
        return chooser();
      }
    }
    clear(root,
      h('button', { class: 'link-btn', onclick: chooser }, 'Escolher outra forma'),
      h('p', { class: 'eyebrow' }, 'Flashcards'),
      h('h2', {}, lesson.title),
      cardTrainer(cards, { color: board.color, onFinish: (c) => clear(root,
        h('p', { class: 'eyebrow' }, 'Treino concluído'),
        h('h1', {}, 'Cartões agendados.'),
        h('p', { class: 'lead' }, `Errei: ${c.errei}. Lembrei: ${c.lembrei}. Fácil: ${c.facil}. Os cartões voltam na revisão dos próximos dias.`),
        h('div', { class: 'row wrap' },
          h('button', { class: 'btn primary', onclick: chooser }, 'Fazer as perguntas valendo nota'),
          h('button', { class: 'btn', onclick: () => go('home') }, 'Encerrar por hoje'))) }));
  }

  chooser();
  return root;
}
