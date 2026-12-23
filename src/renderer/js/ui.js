// Utilitários de interface: criação de elementos, markdown seguro, avisos e diálogos.
import { marked } from '../vendor/marked.esm.js';
import DOMPurify from '../vendor/purify.es.mjs';
import { lineVars } from './core/contrast.js';

// Variáveis de cor da linha (fundo, texto sobre ela e texto na cor dela) para o tema atual.
export function lineStyle(color) {
  return color ? lineVars(color, document.documentElement.dataset.theme === 'dark' ? 'dark' : 'light') : null;
}

// h('div', { class: 'x', onclick: fn }, 'texto', filho)
export function h(tag, props = {}, ...children) {
  const el = document.createElement(tag);
  for (const [k, v] of Object.entries(props || {})) {
    if (v == null || v === false) continue;
    if (k.startsWith('on') && typeof v === 'function') el.addEventListener(k.slice(2).toLowerCase(), v);
    else if (k === 'class') el.className = v;
    else if (k === 'style' && typeof v === 'object') {
      // Variáveis CSS (--x) precisam de setProperty.
      for (const [p, val] of Object.entries(v)) p.startsWith('--') ? el.style.setProperty(p, val) : (el.style[p] = val);
    }
    else if (k === 'dataset') Object.assign(el.dataset, v);
    else if (k in el && typeof v !== 'string') el[k] = v;
    else el.setAttribute(k, v === true ? '' : v);
  }
  append(el, children);
  return el;
}

function append(el, children) {
  for (const c of children.flat(Infinity)) {
    if (c == null || c === false) continue;
    el.append(c instanceof Node ? c : document.createTextNode(String(c)));
  }
}

export function clear(el, ...children) {
  el.replaceChildren();
  append(el, children);
  return el;
}

marked.setOptions({ gfm: true, breaks: false });

// Todo markdown vindo da IA passa por marked e depois DOMPurify.
export function markdown(md) {
  const html = marked.parse(String(md || ''));
  const clean = DOMPurify.sanitize(html, { USE_PROFILES: { html: true }, FORBID_TAGS: ['style', 'iframe', 'form', 'input'], FORBID_ATTR: ['style'] });
  const div = h('div', { class: 'md' });
  div.innerHTML = clean;
  // Links do conteúdo abrem dentro do app, não substituem a interface.
  div.querySelectorAll('a[href]').forEach((a) => {
    a.addEventListener('click', (e) => {
      e.preventDefault();
      const href = a.getAttribute('href');
      if (/^https?:\/\//i.test(href)) document.dispatchEvent(new CustomEvent('trilho:open-url', { detail: { url: href, title: a.textContent } }));
    });
  });
  return div;
}

let toastTimer;
export function toast(message, kind = 'info') {
  const el = document.getElementById('toast');
  el.textContent = message;
  el.dataset.kind = kind;
  el.hidden = false;
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => (el.hidden = true), kind === 'error' ? 7000 : 3500);
}

// Abre um diálogo modal. build recebe close() e devolve o conteúdo.
export function modal(build, { wide = false, color = null } = {}) {
  const dlg = h('dialog', { class: `modal${wide ? ' wide' : ''}`, style: lineStyle(color) });
  const close = (value) => {
    dlg.close();
    dlg.remove();
    resolver?.(value);
  };
  let resolver;
  const done = new Promise((r) => (resolver = r));
  dlg.append(build(close));
  dlg.addEventListener('cancel', (e) => {
    e.preventDefault();
    close(null);
  });
  document.body.append(dlg);
  dlg.showModal();
  return done;
}

export function confirmDialog(title, text, okLabel = 'Confirmar') {
  return modal((close) =>
    h('div', { class: 'modal-body' },
      h('h2', {}, title),
      h('p', {}, text),
      h('div', { class: 'actions' },
        h('button', { class: 'btn ghost', onclick: () => close(false) }, 'Cancelar'),
        h('button', { class: 'btn primary', onclick: () => close(true) }, okLabel))));
}

export function promptDialog(title, label, value = '') {
  return modal((close) => {
    const input = h('input', { type: 'text', value, class: 'field' });
    const form = h('form', { class: 'modal-body', onsubmit: (e) => { e.preventDefault(); close(input.value.trim() || null); } },
      h('h2', {}, title),
      h('label', { class: 'label' }, label, input),
      h('div', { class: 'actions' },
        h('button', { type: 'button', class: 'btn ghost', onclick: () => close(null) }, 'Cancelar'),
        h('button', { type: 'submit', class: 'btn primary' }, 'Salvar')));
    setTimeout(() => input.select(), 0);
    return form;
  });
}

export function debounce(fn, ms) {
  let t;
  const d = (...args) => {
    clearTimeout(t);
    t = setTimeout(() => fn(...args), ms);
  };
  d.flush = (...args) => {
    clearTimeout(t);
    return fn(...args);
  };
  return d;
}

// Junta partes de texto com um separador visual de espaçamento estável.
export function joinSep(parts) {
  const out = [];
  parts.filter(Boolean).forEach((p, i) => {
    if (i) out.push(h('span', { class: 'sep', 'aria-hidden': 'true' }, '·'));
    out.push(p);
  });
  return out;
}

export function pct(n) {
  return `${Math.round(n)}%`;
}

export function plural(n, one, many) {
  return `${n} ${n === 1 ? one : many}`;
}

// Menu suspenso preso a um botão. items: [{ label, icon, onSelect, danger }] ou 'sep'.
// Fecha com Esc, clique fora, rolagem ou ao escolher; setas e Home/End navegam.
let openMenuClose = null;
export function openMenu(anchor, items, { iconFn = null } = {}) {
  openMenuClose?.();
  const buttons = [];
  const menu = h('div', { class: 'menu', role: 'menu' },
    items.map((it) => {
      if (it === 'sep') return h('div', { class: 'menu-sep', role: 'separator' });
      const b = h('button', { type: 'button', role: 'menuitem', class: `menu-item${it.danger ? ' danger' : ''}`, tabindex: '-1', onclick: () => { close(); it.onSelect(); } },
        it.icon && iconFn ? iconFn(it.icon) : null, it.label);
      buttons.push(b);
      return b;
    }));
  const focusAt = (i) => buttons[(i + buttons.length) % buttons.length]?.focus();
  const onKey = (e) => {
    const i = buttons.indexOf(document.activeElement);
    if (e.key === 'Escape') { e.preventDefault(); close(); anchor.focus(); }
    else if (e.key === 'ArrowDown') { e.preventDefault(); focusAt(i + 1); }
    else if (e.key === 'ArrowUp') { e.preventDefault(); focusAt(i - 1); }
    else if (e.key === 'Home') { e.preventDefault(); focusAt(0); }
    else if (e.key === 'End') { e.preventDefault(); focusAt(buttons.length - 1); }
    else if (e.key === 'Tab') close();
  };
  const onDown = (e) => { if (!menu.contains(e.target) && !anchor.contains(e.target)) close(); };
  const onScroll = (e) => { if (!menu.contains(e.target)) close(); };
  function close() {
    if (!menu.isConnected) return;
    menu.remove();
    anchor.setAttribute('aria-expanded', 'false');
    document.removeEventListener('pointerdown', onDown, true);
    document.removeEventListener('scroll', onScroll, true);
    window.removeEventListener('resize', close);
    openMenuClose = null;
  }
  menu.addEventListener('keydown', onKey);
  document.body.append(menu);
  // Abaixo do botão; vira para cima ou para a esquerda se faltar espaço.
  const r = anchor.getBoundingClientRect();
  const m = menu.getBoundingClientRect();
  const left = Math.min(r.left, window.innerWidth - m.width - 8);
  const top = r.bottom + 4 + m.height > window.innerHeight - 8 ? r.top - 4 - m.height : r.bottom + 4;
  menu.style.left = `${Math.max(8, left)}px`;
  menu.style.top = `${Math.max(8, top)}px`;
  anchor.setAttribute('aria-haspopup', 'menu');
  anchor.setAttribute('aria-expanded', 'true');
  document.addEventListener('pointerdown', onDown, true);
  document.addEventListener('scroll', onScroll, true);
  window.addEventListener('resize', close);
  openMenuClose = close;
  focusAt(0);
  return close;
}
