// Tela da aula: materiais à esquerda, conteúdo no centro, anotações e dúvidas à direita.
// Esta tela só é montada ao entrar nela; o timer da sessão nunca a recria.
import { h, clear, markdown, modal, toast, confirmDialog, lineStyle, openMenu, plural } from '../ui.js';
import { icon } from '../icons.js';
import { go } from '../app.js';
import { getLesson, setLastBoard, changed, settings, setSetting, lessonCards } from '../state.js';
import { cardDialog, SOURCE_LABEL } from '../cardeditor.js';
import { db, flushWrites } from '../db.js';
import { accessText, loadAccess, confirmShare } from '../aishare.js';
import { lessonState } from '../core/progress.js';
import { makeMaterial } from '../core/model.js';
import { youtubeId, embedUrl, watchUrl, guessType, TYPE_LABEL } from '../core/media.js';
import { askSession, startSession, sessionFor, activeSession } from '../session.js';
import { ai, showAiError } from '../ai.js';
import { bindKeys } from '../shortcuts.js';
import { appendToNotes } from '../core/highlight.js';

export const name = 'lesson';

const TYPE_ICON = { video: 'video', article: 'article', pdf: 'file', link: 'link', text: 'text' };

export function render({ boardId, lessonId, quick = false }) {
  const { board, lesson, index } = getLesson(boardId, lessonId);
  if (!lesson) return h('div', { class: 'page' }, h('p', {}, 'Aula não encontrada.'));
  setLastBoard(board.id);

  const st = lessonState(board, index);
  const root = h('div', { class: 'lesson', style: lineStyle(board.color) });

  // ---------- Centro: conteúdo e visualizador ----------
  const contentPane = h('div', { class: 'content-pane' });
  const viewerPane = h('div', { class: 'viewer-pane', hidden: true });
  const center = h('section', { class: 'lesson-center', 'aria-label': 'Conteúdo da aula' }, contentPane, viewerPane);

  // ---------- Esquerda: materiais ----------
  const materialList = h('ul', { class: 'materials' });
  // Um só menu para trazer materiais: adicionar, YouTube e busca com IA.
  const addBtn = h('button', { class: 'btn small', onclick: (e) => openMenu(e.currentTarget, [
    { label: 'Adicionar link, vídeo, PDF ou texto', icon: 'plus', onSelect: () => addMaterialDialog(board, lesson, renderMaterials) },
    { label: 'Buscar no YouTube', icon: 'video', onSelect: () => openYouTubeSearch(lesson.title) },
    { label: 'Buscar materiais com IA', icon: 'spark', onSelect: searchWithAi },
  ], { iconFn: icon }) }, icon('plus'), h('span', {}, 'Adicionar'));
  async function searchWithAi() {
    addBtn.disabled = true;
    addBtn.lastChild.textContent = 'Buscando…';
    try {
      const { searchMore, rankMaterials } = await import('../flows.js');
      const n = await searchMore(board, lesson);
      if (n) { await rankMaterials(board, lesson); toast(`Materiais novos: ${n}.`); }
    } catch (err) { showAiError(err); }
    addBtn.disabled = false;
    addBtn.lastChild.textContent = 'Adicionar';
    renderMaterials();
  }

  // Painéis laterais recolhíveis; a escolha fica salva.
  const panels = { left: false, right: false, ...(settings().panels || {}) };
  const applyPanels = () => {
    root.classList.toggle('left-closed', !!panels.left);
    root.classList.toggle('right-closed', !!panels.right);
  };
  const togglePanel = (side) => {
    panels[side] = !panels[side];
    setSetting('panels', { ...panels });
    applyPanels();
  };
  const panelBtn = (side, ic, label) => h('button', { class: 'btn ghost small icon-only panel-toggle', title: label, 'aria-label': label, onclick: () => togglePanel(side) }, icon(ic));
  const rail = (side, ic, label, name) => h('div', { class: 'panel-rail' }, panelBtn(side, ic, label), h('span', { class: 'panel-rail-label', 'aria-hidden': 'true' }, name));

  const left = h('aside', { class: 'lesson-left', 'aria-label': 'Materiais' },
    h('div', { class: 'panel-head' }, h('h3', {}, 'Materiais'), addBtn, panelBtn('left', 'chevron-left', 'Recolher materiais')),
    materialList,
    rail('left', 'chevron-right', 'Mostrar materiais', 'Materiais'));

  // ---------- Direita: anotações e dúvidas ----------
  const right = notesAndChat(board, lesson, panelBtn('right', 'chevron-right', 'Recolher anotações'));
  right.append(rail('right', 'chevron-left', 'Mostrar anotações e dúvidas', 'Anotações'));

  // ---------- Topo da aula ----------
  const sessionBtn = h('button', { class: 'btn line', onclick: () => askSession({ boardId, lessonId, minutes: board.minutesPerSession, color: board.color }) }, icon('play'), 'Começar sessão');
  const closeBtn = h('button', { class: 'btn primary', onclick: () => go('closing', { boardId, lessonId }) }, 'Fechar aula', icon('arrow'));
  const head = h('header', { class: 'lesson-head' },
    h('div', { class: 'lesson-crumbs' },
      h('button', { class: 'link-btn', onclick: () => go('board', { boardId }) }, `Linha ${board.title}`),
      h('span', { class: 'sep', 'aria-hidden': 'true' }, '·'),
      h('span', { class: 'muted' }, `Estação ${index + 1} de ${board.lessons.length}`),
      st === 'locked' ? h('span', { class: 'tag' }, 'Ainda bloqueada') : null,
      lesson.done ? h('span', { class: 'tag ok' }, 'Concluída') : null),
    h('div', { class: 'lesson-title-row' },
      h('h1', {}, lesson.title),
      h('div', { class: 'row' },
        sessionBtn,
        closeBtn,
        h('button', { class: 'btn ghost icon-only lesson-more', title: 'Editar aula', 'aria-label': 'Editar aula', onclick: (e) => openMenu(e.currentTarget, [
          { label: 'Refazer com a IA', icon: 'spark', onSelect: redo },
          { label: 'Dividir em duas', icon: 'cards', onSelect: split },
        ], { iconFn: icon }) }, icon('more', 'icon dots')))));
  async function redo() {
    const { redoDialog } = await import('../trackedit.js');
    if (await redoDialog(board, lesson)) { renderContent(); right.renderCards(); }
  }
  async function split() {
    const { splitDialog } = await import('../trackedit.js');
    if (await splitDialog(board, lesson)) go('lesson', { boardId, lessonId });
  }

  root.append(head, h('div', { class: 'lesson-body' }, left, center, right));
  applyPanels();

  // ---------- Conteúdo ----------
  function renderContent() {
    const rf = lesson.reinforcement;
    const keyPoints = h('section', { class: 'keypoints' },
      h('h2', {}, 'Pontos essenciais'),
      lesson.keyPoints.length ? h('ol', {}, lesson.keyPoints.map((p) => h('li', {}, p))) : h('p', { class: 'muted' }, 'Ainda sem pontos essenciais.'));
    const objective = lesson.objective ? h('p', { class: 'objective' }, h('strong', {}, 'Objetivo: '), lesson.objective) : null;
    const starter = lesson.materials.find((m) => m.starter);
    const paretoStarter = starter
      ? h('section', { class: 'pareto-only starter-box' },
          h('h2', {}, 'Comece por aqui'),
          materialButton(starter, true),
          starter.reason ? h('p', { class: 'muted' }, starter.reason) : null)
      : null;

    let body;
    if (lesson.content) {
      body = h('article', { class: 'full-only' }, markdown(lesson.content));
    } else {
      body = h('div', { class: 'full-only prepare' },
        h('p', {}, 'Esta aula ainda não tem explicação. A IA escreve o conteúdo e busca materiais na primeira abertura.'),
        h('button', { class: 'btn line', onclick: () => prepare() }, icon('spark'), 'Preparar aula'));
    }

    const reinforcementBox = rf && !rf.dismissed
      ? h('section', { class: 'reinforcement' },
          h('div', { class: 'row space' },
            h('h2', {}, 'Reforço'),
            h('button', { class: 'btn small ghost', onclick: () => { rf.dismissed = true; db.setReinforcementDismissed(lesson.id, true); renderContent(); } }, 'Ocultar')),
          rf.points?.length ? h('p', { class: 'muted' }, `Focado em: ${rf.points.join('; ')}`) : null,
          markdown(rf.content))
      : null;

    clear(contentPane, h('div', { class: 'reading' }, objective, reinforcementBox, keyPoints, paretoStarter, body));
  }

  // ---------- Lista de materiais ----------
  // O que a IA lê de cada material; atualizado depois de cada mudança na lista.
  let access = {};
  let accessSeq = 0;
  async function refreshAccess() {
    const seq = ++accessSeq;
    await flushWrites();
    const a = await loadAccess(lesson.id);
    if (seq !== accessSeq) return;
    access = a;
    renderMaterials({ fetch: false });
  }

  async function toggleAi(m) {
    if (m.noAi && (m.type === 'pdf' || m.type === 'text')) {
      const choice = await confirmShare();
      if (choice !== 'send') return;
    }
    m.noAi = !m.noAi;
    db.setMaterials(lesson);
    renderMaterials();
  }

  function aiLine(m) {
    const text = accessText(access[m.id], m);
    return text ? h('p', { class: `material-ai${m.noAi ? ' off' : ''}` }, text) : null;
  }

  // Opções do material num menu só: enviar ou não para a IA e remover.
  function moreButton(m) {
    return h('button', { class: 'btn ghost small icon-only material-more', title: 'Opções', 'aria-label': `Opções de ${m.title}`, onclick: (e) => openMenu(e.currentTarget, [
      { label: m.noAi ? 'Enviar para a IA' : 'Não enviar para a IA', icon: 'spark', onSelect: () => toggleAi(m) },
      'sep',
      { label: 'Remover material', icon: 'trash', danger: true, onSelect: () => removeMaterial(m) },
    ], { iconFn: icon }) }, icon('more', 'icon dots'));
  }

  async function removeMaterial(m) {
    if (!(await confirmDialog('Remover material?', m.title, 'Remover'))) return;
    lesson.materials = lesson.materials.filter((x) => x.id !== m.id);
    db.setMaterials(lesson);
    changed();
    renderMaterials();
  }

  function renderMaterials({ fetch = true } = {}) {
    const all = [...lesson.materials, ...(lesson.reinforcement?.materials || []).map((m) => ({ ...m, fromReinforcement: true }))];
    const sorted = [...all].sort((a, b) => Number(b.starter) - Number(a.starter));
    clear(materialList,
      sorted.length
        ? sorted.map((m) => h('li', { class: `material${m.starter ? ' starter' : ' full-only'}` },
            m.starter ? h('span', { class: 'starter-flag' }, 'Comece por aqui') : null,
            m.fromReinforcement ? h('span', { class: 'starter-flag' }, 'Reforço') : null,
            h('div', { class: 'material-row' }, materialButton(m), !m.fromReinforcement ? moreButton(m) : null),
            m.starter && m.reason ? h('p', { class: 'material-reason' }, m.reason) : m.note ? h('p', { class: 'material-reason' }, m.note) : null,
            !m.fromReinforcement ? aiLine(m) : null))
        : h('li', { class: 'muted empty-materials' }, 'Nenhum material ainda.'));
    if (fetch) refreshAccess();
  }

  function materialButton(m, big = false) {
    return h('button', { class: `material-open${big ? ' big' : ''}`, onclick: () => openMaterial(m) },
      icon(TYPE_ICON[m.type] || 'link'),
      h('span', {}, h('span', { class: 'material-title' }, m.title), h('span', { class: 'material-type' }, TYPE_LABEL[m.type] || 'Link')));
  }

  // ---------- Visualizador dentro do app ----------
  // O visualizador de PDF solta o documento ao sair.
  const dropViewer = () => viewerPane.querySelector('.pdf-viewer')?.destroy?.();

  function showContent() {
    dropViewer();
    viewerPane.hidden = true;
    clear(viewerPane);
    contentPane.hidden = false;
  }

  function showViewer(title, node, externalUrl, extraActions = []) {
    dropViewer();
    contentPane.hidden = true;
    viewerPane.hidden = false;
    clear(viewerPane,
      h('div', { class: 'viewer-bar' },
        h('button', { class: 'btn small', onclick: showContent }, icon('back'), 'Voltar ao conteúdo'),
        h('span', { class: 'viewer-title' }, title),
        ...extraActions,
        externalUrl ? h('button', { class: 'btn small ghost', title: 'Abrir no navegador', onclick: () => window.trilho.openExternal(externalUrl) }, icon('external')) : null),
      node);
  }

  function webview(src) {
    const wv = document.createElement('webview');
    wv.setAttribute('src', src);
    wv.setAttribute('partition', 'persist:web');
    wv.setAttribute('plugins', '');
    wv.className = 'webview';
    return wv;
  }

  function openMaterial(m) {
    if (m.type === 'text') return showViewer(m.title, h('div', { class: 'reading' }, markdown(m.text)));
    const vid = youtubeId(m.url);
    if (vid) {
      const frame = h('iframe', {
        class: 'video', src: embedUrl(vid), title: m.title,
        allow: 'autoplay; encrypted-media; picture-in-picture; fullscreen', allowfullscreen: true,
        referrerpolicy: 'strict-origin-when-cross-origin',
      });
      return showViewer(m.title, h('div', { class: 'video-wrap' }, frame), watchUrl(vid));
    }
    if (m.file && m.type === 'pdf') return openPdf(m);
    if (m.file) return showViewer(m.title, webview(`${location.origin}/arquivos/${encodeURIComponent(m.file)}`));
    if (m.url) return showViewer(m.title, webview(m.url), m.url);
  }

  // PDF do aluno: visualizador próprio, com grifos que viram anotação ou cartão.
  async function openPdf(m) {
    const { pdfViewer } = await import('../pdfviewer.js');
    const { quoteForNotes } = await import('../core/highlight.js');
    const url = `${location.origin}/arquivos/${encodeURIComponent(m.file)}`;
    const viewer = pdfViewer({
      url, material: m, lesson,
      onNote: (hl) => { openPanel('right'); right.appendNote(quoteForNotes(hl.text, { page: hl.page, title: m.title })); toast('Trecho enviado para as anotações.'); },
      onCard: (hl) => { openPanel('right'); right.cardFrom({ back: hl.text, source: 'highlight' }); },
    });
    const classic = h('button', { class: 'btn small ghost', title: 'Abrir no visualizador padrão (imprimir, buscar)', onclick: () => showViewer(m.title, webview(url), null) }, 'Visualizador padrão');
    showViewer(m.title, viewer, null, [classic]);
  }

  function openYouTubeSearch(query) {
    const wv = webview(`https://www.youtube.com/results?search_query=${encodeURIComponent(query)}`);
    const addBtn = h('button', { class: 'btn small line', disabled: true, onclick: () => {
      const url = wv.getURL();
      const id = youtubeId(url);
      if (!id) return;
      if (lesson.materials.some((m) => youtubeId(m.url) === id)) return toast('Esse vídeo já está na aula.');
      const title = wv.getTitle().replace(/\s*-\s*YouTube$/, '') || 'Vídeo do YouTube';
      lesson.materials.push(makeMaterial({ type: 'video', title, url: watchUrl(id), source: 'user' }));
      db.setMaterials(lesson);
      renderMaterials();
      toast('Vídeo adicionado à aula.');
    } }, icon('plus'), 'Adicionar à aula');
    const sync = () => { addBtn.disabled = !youtubeId(wv.getURL()); };
    wv.addEventListener('did-navigate', sync);
    wv.addEventListener('did-navigate-in-page', sync);
    showViewer('Busca no YouTube', wv, null, [addBtn]);
  }

  // ---------- Preparar aula com IA ----------
  async function prepare() {
    clear(contentPane, h('div', { class: 'reading loading' },
      h('p', { class: 'eyebrow' }, 'Preparando aula'),
      h('p', {}, 'A IA está escrevendo a explicação e procurando materiais. Leva alguns segundos.'),
      h('div', { class: 'progress-line' })));
    try {
      const { prepareLesson } = await import('../flows.js');
      await prepareLesson(board, lesson, (step) => {
        const p = contentPane.querySelector('.loading p:nth-child(2)');
        if (p) p.textContent = step;
        renderMaterials();
      });
    } catch (e) {
      showAiError(e);
    }
    renderContent();
    renderMaterials();
  }

  // ---------- 80/20 ----------
  const applyPareto = () => {
    const s = sessionFor(lesson.id);
    root.classList.toggle('pareto', s?.technique === 'pareto');
    sessionBtn.hidden = !!s;
    // Durante a sessão, "Fechar a aula" fica só na barra da sessão.
    closeBtn.hidden = !!s;
  };
  const onSession = () => applyPareto();
  const onOpenUrl = (e) => openMaterial({ type: guessType(e.detail.url), url: e.detail.url, title: e.detail.title || e.detail.url });
  document.addEventListener('trilho:session', onSession);
  document.addEventListener('trilho:open-url', onOpenUrl);

  // ---------- Atalhos ----------
  const neighbor = (d) => board.lessons[index + d];
  const openPanel = (side) => { if (panels[side]) togglePanel(side); };
  bindKeys(root, 'Aula', [
    { keys: ['n'], label: 'Escrever nas anotações', run: () => { openPanel('right'); right.showNotes(); } },
    { keys: ['d'], label: 'Tirar dúvida com a IA', run: () => { openPanel('right'); right.showChat(); } },
    { keys: ['c'], label: 'Novo cartão', run: () => { openPanel('right'); right.newCard(); } },
    { keys: ['m'], label: 'Adicionar material', run: () => { openPanel('left'); addBtn.click(); } },
    { keys: ['['], label: 'Mostrar ou recolher os materiais', run: () => togglePanel('left') },
    { keys: [']'], label: 'Mostrar ou recolher as anotações', run: () => togglePanel('right') },
    { keys: ['s'], label: 'Começar sessão', run: () => sessionBtn.click(), when: () => !sessionBtn.hidden },
    { keys: ['f'], label: 'Fechar aula', run: () => (closeBtn.hidden ? document.querySelector('#sessionbar .btn.solid') : closeBtn)?.click() },
    { keys: ['Alt+ArrowLeft'], label: 'Aula anterior', run: () => go('lesson', { boardId, lessonId: neighbor(-1).id }), when: () => !!neighbor(-1) },
    { keys: ['Alt+ArrowRight'], label: 'Próxima aula', run: () => go('lesson', { boardId, lessonId: neighbor(1).id }), when: () => !!neighbor(1) },
    { keys: ['Escape'], label: 'Sair do campo de texto ou voltar ao conteúdo', run: (e) => {
      if (e.target.closest?.('input, textarea')) e.target.blur();
      else if (!viewerPane.hidden) showContent();
    } },
  ]);

  renderContent();
  renderMaterials();
  applyPareto();
  if (quick && !activeSession()) startSession({ boardId, lessonId, technique: 'pareto', minutes: 10 });
  if (!lesson.content) queueMicrotask(() => window.trilho.keyStatus().then((k) => k.hasKey && prepare()));

  return {
    node: root,
    leave: () => {
      dropViewer();
      document.removeEventListener('trilho:session', onSession);
      document.removeEventListener('trilho:open-url', onOpenUrl);
      right.flush();
    },
    // Chamado ao fechar o app: o texto digitado vai para o estado na hora.
    flush: () => right.flush(),
  };
}

// ---------- Anotações e Tirar dúvida ----------
function notesAndChat(board, lesson, toggle) {
  const tabNotes = h('button', { role: 'tab', class: 'tab', 'aria-selected': 'true' }, 'Anotações');
  const tabChat = h('button', { role: 'tab', class: 'tab', 'aria-selected': 'false', title: 'Tirar dúvida com a IA' }, 'Dúvidas');
  const tabCards = h('button', { role: 'tab', class: 'tab', 'aria-selected': 'false' }, 'Cartões');
  const status = h('span', { class: 'saved muted' }, '');
  const notes = h('textarea', { class: 'notes', placeholder: 'Escreva aqui. Salva sozinho.', spellcheck: true });
  notes.value = lesson.notes || '';
  let saveTimer;
  const flush = () => {
    clearTimeout(saveTimer);
    if (lesson.notes !== notes.value) {
      lesson.notes = notes.value;
      db.saveNote(lesson.id, lesson.notes);
    }
    status.textContent = 'Salvo';
  };
  notes.addEventListener('input', () => {
    status.textContent = 'Salvando…';
    clearTimeout(saveTimer);
    saveTimer = setTimeout(flush, 600);
  });
  notes.addEventListener('blur', flush);
  const notesPanel = h('div', { class: 'tabpanel', role: 'tabpanel' }, notes, h('div', { class: 'panel-foot' }, status));

  const log = h('div', { class: 'chat-log', 'aria-live': 'polite' });
  const input = h('textarea', { class: 'field chat-input', rows: 2, placeholder: 'Pergunte sobre esta aula…' });
  const send = h('button', { class: 'btn primary small', type: 'submit' }, 'Enviar');
  const renderLog = () => {
    clear(log, lesson.chat.length
      ? lesson.chat.map((m) => h('div', { class: `msg ${m.role}` }, m.role === 'user' ? h('p', {}, m.text) : markdown(m.text)))
      : h('p', { class: 'muted chat-empty' }, 'Tire dúvidas sobre esta aula. A IA responde com base no conteúdo e nos pontos essenciais.'));
    log.scrollTop = log.scrollHeight;
  };
  const form = h('form', { class: 'chat-form', onsubmit: async (e) => {
    e.preventDefault();
    const text = input.value.trim();
    if (!text) return;
    lesson.chat.push({ role: 'user', text });
    input.value = '';
    renderLog();
    send.disabled = true;
    const typing = h('div', { class: 'msg model typing' }, h('p', {}, 'Pensando…'));
    log.append(typing);
    log.scrollTop = log.scrollHeight;
    try {
      const answer = await ai('chat', {
        board: { title: board.title, level: board.level },
        lesson: { id: lesson.id, title: lesson.title, objective: lesson.objective, keyPoints: lesson.keyPoints, content: lesson.content },
        history: lesson.chat.slice(-12),
      });
      lesson.chat.push({ role: 'model', text: answer.text });
      // A pergunta só fica no histórico se a resposta chegar.
      db.addChat(lesson.id, 'user', text);
      db.addChat(lesson.id, 'model', answer.text);
    } catch (err) {
      lesson.chat.pop();
      input.value = text;
      showAiError(err);
    }
    send.disabled = false;
    renderLog();
  } }, input, send);
  input.addEventListener('keydown', (e) => {
    if (e.key === 'Enter' && !e.shiftKey) {
      e.preventDefault();
      form.requestSubmit();
    }
  });
  const chatPanel = h('div', { class: 'tabpanel chat', role: 'tabpanel', hidden: true }, log, form);
  renderLog();

  // ---------- Cartões da aula ----------
  const cardsPanel = h('div', { class: 'tabpanel cards-panel', role: 'tabpanel', hidden: true });
  const renderCards = () => {
    const list = lessonCards(lesson.id);
    clear(cardsPanel,
      h('div', { class: 'cards-head' },
        h('span', { class: 'muted' }, list.length ? plural(list.length, 'cartão', 'cartões') : 'Nenhum cartão'),
        h('button', { class: 'btn small line', onclick: newCardDialog }, icon('plus'), 'Novo cartão')),
      list.length
        ? h('ul', { class: 'card-list' }, list.map((c) => h('li', {},
            h('button', { class: 'card-item', title: 'Editar cartão', onclick: () => editCard(c) },
              h('span', { class: 'card-item-front' }, c.front),
              h('span', { class: 'card-item-back' }, c.back),
              SOURCE_LABEL[c.source] || c.point ? h('span', { class: 'card-item-meta' }, [SOURCE_LABEL[c.source], c.point].filter(Boolean).join(' · ')) : null))))
        : h('p', { class: 'muted chat-empty' }, 'Crie cartões para o que você quer guardar na memória. Eles entram na revisão espaçada quando você conclui a aula.'));
  };
  const newCardDialog = async () => { if (await cardDialog({ board, lesson })) { renderCards(); toast('Cartão criado.'); } };
  const editCard = async (c) => { if (await cardDialog({ board, lesson, card: c })) renderCards(); };
  renderCards();

  const tabs = [[tabNotes, notesPanel], [tabChat, chatPanel], [tabCards, cardsPanel]];
  const select = (which) => {
    tabs.forEach(([tab, panel], i) => {
      tab.setAttribute('aria-selected', String(i === which));
      panel.hidden = i !== which;
    });
    if (which === 2) renderCards();
  };
  tabs.forEach(([tab], i) => tab.addEventListener('click', () => select(i)));

  const aside = h('aside', { class: 'lesson-right' }, h('div', { class: 'tabs' }, h('div', { class: 'tablist', role: 'tablist' }, tabNotes, tabChat, tabCards), toggle), notesPanel, chatPanel, cardsPanel);
  aside.flush = flush;
  aside.showNotes = () => { select(0); notes.focus(); };
  aside.showChat = () => { select(1); input.focus(); };
  aside.newCard = () => { select(2); newCardDialog(); };
  // Usado pelos grifos: abre o editor já preenchido.
  aside.cardFrom = async (opts) => { select(2); if (await cardDialog({ board, lesson, ...opts })) { renderCards(); toast('Cartão criado.'); } };
  aside.renderCards = renderCards;
  // Grifo enviado do PDF: entra no fim das anotações e já grava.
  aside.appendNote = (block) => {
    select(0);
    notes.value = appendToNotes(notes.value, block);
    flush();
    notes.scrollTop = notes.scrollHeight;
  };
  return aside;
}

// ---------- Adicionar material ----------
function addMaterialDialog(board, lesson, onDone) {
  return modal((close) => {
    let type = 'link';
    const url = h('input', { type: 'url', class: 'field', placeholder: 'https://…' });
    const title = h('input', { type: 'text', class: 'field', placeholder: 'Opcional' });
    const text = h('textarea', { class: 'field', rows: 8, placeholder: 'Cole um texto, resumo ou anotação de aula' });
    let pdf = null;
    const pdfLabel = h('span', { class: 'muted' }, 'Nenhum arquivo escolhido');
    const urlField = h('label', { class: 'label' }, 'Endereço', url);
    const textField = h('label', { class: 'label' }, 'Texto', text);
    const pdfField = h('div', { class: 'row' },
      h('button', { type: 'button', class: 'btn', onclick: async () => {
        const r = await window.trilho.pickPdf();
        if (r) { pdf = r; pdfLabel.textContent = r.title; if (!title.value) title.value = r.title; }
      } }, icon('file'), 'Escolher PDF'), pdfLabel);
    const keep = h('input', { type: 'checkbox' });
    const keepField = h('label', { class: 'check' }, keep, 'Não enviar para a IA (fica só para você)');
    const kinds = [['link', 'Link'], ['video', 'Vídeo'], ['pdf', 'PDF'], ['text', 'Texto']];
    const tabs = kinds.map(([k, label]) => h('button', { type: 'button', class: 'seg', 'aria-pressed': String(k === type), onclick: () => pick(k) }, label));
    const pick = (k) => {
      type = k;
      kinds.forEach(([kk], i) => tabs[i].setAttribute('aria-pressed', String(kk === k)));
      urlField.hidden = !(k === 'link' || k === 'video');
      url.placeholder = k === 'video' ? 'https://www.youtube.com/watch?v=…' : 'https://…';
      textField.hidden = k !== 'text';
      pdfField.hidden = k !== 'pdf';
      keepField.hidden = !(k === 'pdf' || k === 'text');
    };
    pick('link');
    return h('form', { class: 'modal-body', onsubmit: async (e) => {
      e.preventDefault();
      let m;
      let noAi = keep.checked;
      if (type === 'text') {
        if (!text.value.trim()) return text.focus();
        m = { type: 'text', title: title.value.trim() || 'Texto', text: text.value };
      } else if (type === 'pdf') {
        if (!pdf) return toast('Escolha um PDF.');
        m = { type: 'pdf', title: title.value.trim() || pdf.title, file: pdf.file };
      } else {
        const u = url.value.trim();
        if (!/^https?:\/\//i.test(u)) return url.focus();
        if (type === 'video' && !youtubeId(u)) return toast('Cole um link de vídeo do YouTube.', 'error');
        m = { type: type === 'video' ? 'video' : guessType(u), title: title.value.trim() || u, url: u };
      }
      // Arquivo ou texto do aluno: na primeira vez, explica que o conteúdo vai para o Gemini.
      if (!noAi && (type === 'pdf' || type === 'text')) {
        const choice = await confirmShare();
        if (!choice) return;
        noAi = choice === 'keep';
      }
      lesson.materials.push(makeMaterial({ ...m, source: 'user', noAi }));
      db.setMaterials(lesson);
      onDone();
      close(true);
      // Com chave, a IA avalia o novo material junto com os outros.
      import('../flows.js').then((f) => f.rankMaterials(board, lesson).then(onDone)).catch(() => {});
    } },
      h('h2', {}, 'Adicionar material'),
      h('div', { class: 'segmented' }, tabs),
      urlField, pdfField, textField,
      h('label', { class: 'label' }, 'Título', title),
      keepField,
      h('div', { class: 'actions' },
        h('button', { type: 'button', class: 'btn ghost', onclick: () => close(false) }, 'Cancelar'),
        h('button', { type: 'submit', class: 'btn primary' }, 'Adicionar')));
  });
}
