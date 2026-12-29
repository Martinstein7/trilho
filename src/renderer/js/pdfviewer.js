// Visualizador de PDF próprio (pdf.js): páginas com texto selecionável e grifos.
// Selecionar um trecho mostra Grifar, Anotar (vai para as anotações) e Cartão.
import { h, toast, openMenu } from './ui.js';
import { icon } from './icons.js';
import { db } from './db.js';
import { uid } from './core/model.js';
import { cleanSelection, toPageRects } from './core/highlight.js';
import { bindKeys } from './shortcuts.js';

let lib;
async function pdfjs() {
  if (!lib) {
    lib = await import('/pdfjs/build/pdf.min.mjs');
    lib.GlobalWorkerOptions.workerSrc = '/pdfjs/build/pdf.worker.min.mjs';
  }
  return lib;
}

const ZOOMS = [0.5, 0.67, 0.8, 0.9, 1, 1.1, 1.25, 1.5, 1.75, 2, 2.5, 3];

// onNote(grifo) e onCard(grifo): o que fazer com o trecho além de grifar.
export function pdfViewer({ url, material, lesson, onNote, onCard }) {
  const pagesBox = h('div', { class: 'pdf-pages' });
  const status = h('span', { class: 'pdf-status muted', role: 'status' }, 'Abrindo PDF…');
  const zoomLabel = h('span', { class: 'pdf-zoom', 'aria-live': 'polite' }, '');
  const countBtn = h('button', { class: 'btn small ghost', disabled: true, onclick: (e) => listHighlights(e.currentTarget) }, icon('edit'), h('span', {}, 'Grifos'));
  const toolbar = h('div', { class: 'pdf-toolbar' },
    h('button', { class: 'btn small ghost icon-only', title: 'Diminuir (−)', 'aria-label': 'Diminuir', onclick: () => zoom(-1) }, '−'),
    zoomLabel,
    h('button', { class: 'btn small ghost icon-only', title: 'Aumentar (+)', 'aria-label': 'Aumentar', onclick: () => zoom(1) }, '+'),
    h('button', { class: 'btn small ghost', onclick: () => { fit = true; layout(); } }, 'Ajustar à largura'),
    status,
    h('span', { class: 'spacer' }),
    countBtn);
  const act = (label, ic, key, kind) => h('button', { type: 'button', class: 'pdf-pop-btn', onmousedown: (e) => e.preventDefault(), onclick: () => saveSelection(kind) }, icon(ic), label, h('kbd', {}, key));
  const pop = h('div', { class: 'pdf-pop', hidden: true, role: 'toolbar', 'aria-label': 'Trecho selecionado' },
    act('Grifar', 'edit', 'G', 'mark'), act('Anotar', 'text', 'A', 'note'), act('Cartão', 'cards', 'C', 'card'));
  const scroller = h('div', { class: 'pdf-scroll', tabindex: '0' }, pagesBox, pop);
  const root = h('div', { class: 'pdf-viewer' }, toolbar, scroller);

  let task = null; // carregamento do pdf.js: destroy() solta o documento e o worker
  let doc = null;
  let base = null; // tamanho da página 1 em pontos, para as páginas ainda não abertas
  let scale = 1;
  let fit = true;
  let gen = 0; // muda a cada zoom: renderizações antigas são descartadas
  let pending = null; // trecho selecionado
  let highlights = [];
  let textChars = 0;
  let checkedPages = 0;
  const pages = [];

  // ---------- Carregar ----------
  (async () => {
    try {
      const pdf = await pdfjs();
      task = pdf.getDocument({
        url, isEvalSupported: false, enableXfa: false,
        cMapUrl: '/pdfjs/cmaps/', cMapPacked: true, standardFontDataUrl: '/pdfjs/standard_fonts/', wasmUrl: '/pdfjs/wasm/',
      });
      doc = await task.promise;
      highlights = await db.highlightsFor(material.id);
      const first = await doc.getPage(1);
      base = first.getViewport({ scale: 1 });
      for (let n = 1; n <= doc.numPages; n += 1) {
        const el = h('div', { class: 'pdf-page', 'data-page': String(n) });
        const canvas = h('canvas', { 'aria-hidden': 'true' });
        const marks = h('div', { class: 'pdf-marks', 'aria-hidden': 'true' });
        const text = h('div', { class: 'textLayer' });
        el.append(canvas, marks, text);
        pages.push({ n, el, canvas, marks, text, size: n === 1 ? base : null, done: -1 });
        pagesBox.append(el);
        io.observe(el);
      }
      status.textContent = doc.numPages === 1 ? '1 página' : `${doc.numPages} páginas`;
      updateCount();
      layout();
    } catch (err) {
      console.error(err);
      status.textContent = 'Não foi possível abrir este PDF aqui.';
      root.classList.add('failed');
    }
  })();

  // ---------- Tamanho e zoom ----------
  function fitScale() {
    const w = scroller.clientWidth - 48;
    return Math.max(0.5, Math.min(3, w / base.width));
  }

  function layout() {
    if (!base) return;
    if (fit) scale = fitScale();
    zoomLabel.textContent = `${Math.round(scale * 100)}%`;
    gen += 1;
    for (const p of pages) {
      const s = p.size || base;
      p.el.style.width = `${Math.floor(s.width * scale)}px`;
      p.el.style.height = `${Math.floor(s.height * scale)}px`;
      p.el.style.setProperty('--total-scale-factor', String(scale));
    }
    hidePop();
    renderVisible();
  }

  function zoom(dir) {
    if (!base) return;
    const next = dir > 0 ? ZOOMS.find((z) => z > scale + 0.01) : [...ZOOMS].reverse().find((z) => z < scale - 0.01);
    if (!next) return;
    fit = false;
    scale = next;
    layout();
  }

  // ---------- Desenhar só as páginas à vista ----------
  const io = new IntersectionObserver((entries) => {
    for (const e of entries) if (e.isIntersecting) renderPage(pages[Number(e.target.dataset.page) - 1]);
  }, { root: scroller, rootMargin: '800px 0px' });

  function renderVisible() {
    const top = scroller.scrollTop - 800;
    const bottom = scroller.scrollTop + scroller.clientHeight + 800;
    for (const p of pages) {
      const y = p.el.offsetTop;
      if (y + p.el.offsetHeight >= top && y <= bottom) renderPage(p);
    }
  }

  async function renderPage(p) {
    if (!p || p.done === gen || p.busy === gen) return;
    const myGen = gen;
    p.busy = myGen;
    try {
      const page = await doc.getPage(p.n);
      if (!p.size) {
        p.size = page.getViewport({ scale: 1 });
        p.el.style.width = `${Math.floor(p.size.width * scale)}px`;
        p.el.style.height = `${Math.floor(p.size.height * scale)}px`;
      }
      const vp = page.getViewport({ scale });
      const dpr = window.devicePixelRatio || 1;
      const canvas = document.createElement('canvas');
      canvas.width = Math.floor(vp.width * dpr);
      canvas.height = Math.floor(vp.height * dpr);
      canvas.style.width = `${Math.floor(vp.width)}px`;
      canvas.style.height = `${Math.floor(vp.height)}px`;
      await page.render({ canvasContext: canvas.getContext('2d'), viewport: vp, transform: dpr !== 1 ? [dpr, 0, 0, dpr, 0, 0] : null }).promise;
      if (myGen !== gen) return;
      canvas.setAttribute('aria-hidden', 'true');
      p.canvas.replaceWith(canvas);
      p.canvas = canvas;
      const text = h('div', { class: 'textLayer' });
      const layer = new lib.TextLayer({ textContentSource: page.streamTextContent(), container: text, viewport: vp });
      await layer.render();
      if (myGen !== gen) return;
      p.text.replaceWith(text);
      p.text = text;
      if (checkedPages < 3) {
        checkedPages += 1;
        textChars += text.textContent.trim().length;
        if (checkedPages === Math.min(3, doc.numPages) && textChars < 20) status.textContent = 'PDF escaneado: não tem texto para grifar.';
      }
      drawMarks(p);
      p.done = myGen;
    } catch (err) {
      if (err?.name !== 'RenderingCancelledException') console.error(err);
    } finally {
      if (p.busy === myGen) p.busy = null;
    }
  }

  // ---------- Grifos ----------
  function drawMarks(p) {
    p.marks.replaceChildren(...highlights.filter((x) => x.page === p.n).flatMap((x) => x.rects.map(([l, t, w, hh]) => h('span', {
      class: 'pdf-mark', 'data-id': x.id,
      style: { left: `${l * 100}%`, top: `${t * 100}%`, width: `${w * 100}%`, height: `${hh * 100}%` },
    }))));
  }
  const redraw = (n) => { const p = pages[n - 1]; if (p) drawMarks(p); };

  function updateCount() {
    countBtn.disabled = !highlights.length;
    countBtn.lastChild.textContent = highlights.length ? `Grifos (${highlights.length})` : 'Grifos';
  }

  function hidePop() {
    pop.hidden = true;
    pending = null;
  }

  function readSelection() {
    const sel = getSelection();
    if (!sel || sel.isCollapsed || !sel.rangeCount) return hidePop();
    const range = sel.getRangeAt(0);
    const pageOf = (node) => (node.nodeType === 1 ? node : node.parentElement)?.closest?.('.pdf-page');
    const start = pageOf(range.startContainer);
    const end = pageOf(range.endContainer);
    if (!start || !pagesBox.contains(start)) return hidePop();
    if (start !== end) {
      toast('Grife um trecho de cada vez, dentro de uma página.');
      return hidePop();
    }
    const text = cleanSelection(sel.toString());
    if (text.length < 2) return hidePop();
    const rects = toPageRects([...range.getClientRects()], start.getBoundingClientRect());
    if (!rects.length) return hidePop();
    pending = { page: Number(start.dataset.page), text, rects };
    const r = range.getBoundingClientRect();
    const sb = scroller.getBoundingClientRect();
    pop.hidden = false;
    // Centralizada no trecho, sem sair da área visível.
    const half = pop.offsetWidth / 2;
    const center = r.left - sb.left + scroller.scrollLeft + r.width / 2;
    const min = scroller.scrollLeft + half + 8;
    const max = scroller.scrollLeft + scroller.clientWidth - half - 8;
    pop.style.left = `${Math.min(Math.max(center, min), Math.max(min, max))}px`;
    pop.style.top = `${r.bottom - sb.top + scroller.scrollTop + 8}px`;
  }

  function saveSelection(kind) {
    const p = pending;
    if (!p) return;
    hidePop();
    getSelection().removeAllRanges();
    const hl = { id: uid('h'), lessonId: lesson.id, materialId: material.id, page: p.page, text: p.text, rects: p.rects, createdAt: new Date().toISOString() };
    highlights.push(hl);
    db.saveHighlight(hl);
    redraw(hl.page);
    updateCount();
    if (kind === 'note') onNote?.(hl);
    else if (kind === 'card') onCard?.(hl);
    else toast('Trecho grifado.');
  }

  function removeHighlight(hl) {
    highlights = highlights.filter((x) => x.id !== hl.id);
    db.deleteHighlight(hl.id);
    redraw(hl.page);
    updateCount();
  }

  function highlightMenu(anchor, hl) {
    openMenu(anchor, [
      { label: 'Mandar para as anotações', icon: 'text', onSelect: () => onNote?.(hl) },
      { label: 'Criar cartão com o trecho', icon: 'cards', onSelect: () => onCard?.(hl) },
      'sep',
      { label: 'Remover grifo', icon: 'trash', danger: true, onSelect: () => removeHighlight(hl) },
    ], { iconFn: icon });
  }

  function goToPage(n, flashId) {
    const p = pages[n - 1];
    if (!p) return;
    scroller.scrollTo({ top: p.el.offsetTop - 16, behavior: 'smooth' });
    if (flashId) setTimeout(() => p.marks.querySelectorAll(`[data-id="${flashId}"]`).forEach((m) => m.animate([{ opacity: 1 }, { opacity: 0.2 }, { opacity: 1 }], { duration: 700, iterations: 2 })), 400);
  }

  function listHighlights(anchor) {
    const sorted = [...highlights].sort((a, b) => a.page - b.page);
    openMenu(anchor, sorted.slice(0, 40).map((x) => ({
      label: `p. ${x.page} · ${x.text.length > 70 ? `${x.text.slice(0, 70)}…` : x.text}`,
      onSelect: () => goToPage(x.page, x.id),
    })));
  }

  // Seleção: ao soltar o mouse ou ao selecionar com o teclado (Shift + setas).
  scroller.addEventListener('mouseup', () => setTimeout(readSelection, 0));
  scroller.addEventListener('keyup', (e) => { if (e.shiftKey) readSelection(); });
  scroller.addEventListener('mousedown', (e) => { if (!pop.contains(e.target)) pop.hidden = true; });
  // Clique num grifo (sem seleção): opções do grifo.
  scroller.addEventListener('click', (e) => {
    if (!getSelection().isCollapsed || pop.contains(e.target)) return;
    const pageEl = e.target.closest('.pdf-page');
    if (!pageEl) return;
    const box = pageEl.getBoundingClientRect();
    const x = (e.clientX - box.left) / box.width;
    const y = (e.clientY - box.top) / box.height;
    const n = Number(pageEl.dataset.page);
    const hit = highlights.find((hl) => hl.page === n && hl.rects.some(([l, t, w, hh]) => x >= l && x <= l + w && y >= t && y <= t + hh));
    if (hit) highlightMenu(pageEl.querySelector(`.pdf-mark[data-id="${hit.id}"]`) || pageEl, hit);
  });
  let scrollTimer;
  scroller.addEventListener('scroll', () => { clearTimeout(scrollTimer); scrollTimer = setTimeout(renderVisible, 80); });
  let lastWidth = 0;
  const ro = new ResizeObserver(() => {
    const w = scroller.clientWidth;
    if (fit && base && Math.abs(w - lastWidth) > 8) { lastWidth = w; layout(); }
  });
  ro.observe(scroller);

  bindKeys(root, 'PDF', [
    { keys: ['g'], label: 'Grifar o trecho selecionado', run: () => saveSelection('mark'), when: () => !!pending },
    { keys: ['a'], label: 'Mandar o trecho para as anotações', run: () => saveSelection('note'), when: () => !!pending },
    { keys: ['c'], label: 'Criar cartão com o trecho', run: () => saveSelection('card'), when: () => !!pending },
    { keys: ['+', '='], label: 'Aumentar o PDF', run: () => zoom(1) },
    { keys: ['-'], label: 'Diminuir o PDF', run: () => zoom(-1) },
  ]);

  root.destroy = () => {
    io.disconnect();
    ro.disconnect();
    task?.destroy();
  };
  // Para os testes: estado interno sem expor nada à interface.
  root.debug = () => ({ pages: pages.length, scale, highlights: highlights.length, rendered: pages.filter((p) => p.done === gen).length, pending });
  return root;
}
