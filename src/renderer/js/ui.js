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
