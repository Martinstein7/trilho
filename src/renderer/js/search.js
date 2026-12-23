// Busca no topo: aulas, anotações e materiais (FTS5 no processo principal, sem acentos).
import { h, clear, debounce } from './ui.js';
import { icon } from './icons.js';
import { db } from './db.js';

const KIND = { lesson: 'Aula', note: 'Anotação', material: 'Material' };

// O trecho vem com os termos achados entre [ ]; vira <mark> sem usar HTML.
function snippet(text) {
  const parts = String(text || '').split(/(\[[^\]]*\])/g);
  return parts.map((p) => (p.startsWith('[') && p.endsWith(']') ? h('mark', {}, p.slice(1, -1)) : p));
}

export function initSearch(go) {
  const input = h('input', {
    type: 'search', class: 'search-input', placeholder: 'Buscar em aulas, anotações e materiais', 'aria-label': 'Buscar',
    autocomplete: 'off', spellcheck: false, role: 'combobox', 'aria-expanded': 'false', 'aria-controls': 'search-results', 'aria-autocomplete': 'list',
  });
  const list = h('ul', { class: 'search-results', id: 'search-results', role: 'listbox', hidden: true });
  const box = h('div', { class: 'search', role: 'search' }, icon('search', 'icon search-icon'), input, list);
  document.getElementById('search-slot').replaceWith(box);

  let results = [];
  let active = -1;
  let seq = 0;

  const close = () => {
    list.hidden = true;
    input.setAttribute('aria-expanded', 'false');
    input.removeAttribute('aria-activedescendant');
    active = -1;
  };

  const open = (r) => {
    close();
    input.value = '';
    input.blur();
    go('lesson', { boardId: r.boardId, lessonId: r.lessonId });
  };

  const highlight = (i) => {
    active = i;
    [...list.children].forEach((li, j) => li.setAttribute('aria-selected', String(j === i)));
    if (i >= 0) {
      input.setAttribute('aria-activedescendant', `sr-${i}`);
      list.children[i]?.scrollIntoView({ block: 'nearest' });
    }
  };

  const render = (text) => {
    if (!results.length) {
      clear(list, h('li', { class: 'search-empty' }, `Nada encontrado para "${text}".`));
    } else {
      clear(list, results.map((r, i) => h('li', {
        id: `sr-${i}`, role: 'option', 'aria-selected': 'false', class: 'search-item',
        onmousedown: (e) => { e.preventDefault(); open(r); },
      },
      h('span', { class: 'search-kind' }, KIND[r.kind] || ''),
      h('span', { class: 'search-title' }, r.kind === 'material' ? r.title : r.lessonTitle),
      h('span', { class: 'search-where' }, r.kind === 'material' ? `${r.boardTitle} › ${r.lessonTitle}` : r.boardTitle),
      r.snippet ? h('span', { class: 'search-snippet' }, snippet(r.snippet)) : null)));
    }
    list.hidden = false;
    input.setAttribute('aria-expanded', 'true');
    highlight(results.length ? 0 : -1);
  };

  const run = debounce(async () => {
    const text = input.value.trim();
    const mine = ++seq;
    if (text.length < 2) return close();
    try {
      const r = await db.search(text);
      if (mine !== seq) return;
      results = r;
      render(text);
    } catch (e) {
      console.error(e);
    }
  }, 180);

  input.addEventListener('input', run);
  input.addEventListener('keydown', (e) => {
    if (e.key === 'ArrowDown' && results.length) { e.preventDefault(); highlight((active + 1) % results.length); }
    else if (e.key === 'ArrowUp' && results.length) { e.preventDefault(); highlight((active - 1 + results.length) % results.length); }
    else if (e.key === 'Enter' && active >= 0 && !list.hidden) { e.preventDefault(); open(results[active]); }
    else if (e.key === 'Escape') { close(); input.blur(); }
  });
  input.addEventListener('blur', () => setTimeout(close, 100));
  input.addEventListener('focus', () => { if (input.value.trim().length >= 2) run(); });
  // Ctrl+K leva à busca de qualquer tela.
  document.addEventListener('keydown', (e) => {
    if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'k') { e.preventDefault(); input.focus(); input.select(); }
  });
}
