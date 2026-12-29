// Atalhos de teclado do app. Cada tela registra os seus presos a um elemento:
// valem enquanto ele estiver na página. "?" mostra a lista do que vale agora.
import { h, modal } from './ui.js';
import { findShortcut, keyLabel } from './core/keys.js';

const groups = [];

// items: [{ keys: ['n'], label: 'Anotações', run(e), when?() }]
export function bindKeys(node, title, items) {
  const g = { node, title, items, seen: false };
  groups.push(g);
  return () => {
    const i = groups.indexOf(g);
    if (i >= 0) groups.splice(i, 1);
  };
}

// Grupos valendo agora; os de elementos que já saíram da página são descartados.
function activeGroups() {
  for (let i = groups.length - 1; i >= 0; i -= 1) {
    const g = groups[i];
    if (!g.node) continue;
    if (g.node.isConnected) g.seen = true;
    else if (g.seen) groups.splice(i, 1);
  }
  return groups.filter((g) => !g.node || g.node.isConnected);
}

const kbds = (spec) => keyLabel(spec).map((p) => h('kbd', {}, p));

export function showShortcuts() {
  const list = activeGroups().filter((g) => g.items.some((sc) => !sc.when || sc.when()));
  return modal((close) => h('div', { class: 'modal-body shortcuts' },
    h('h2', {}, 'Atalhos de teclado'),
    [...list].reverse().map((g) => h('section', {},
      h('h3', {}, g.title),
      h('dl', {}, g.items.filter((sc) => !sc.when || sc.when()).flatMap((sc) => [
        h('dt', {}, sc.keys.flatMap((k, i) => (i ? [h('span', { class: 'muted' }, ' ou '), ...kbds(k)] : kbds(k)))),
        h('dd', {}, sc.label),
      ])))),
    h('p', { class: 'muted' }, 'Enquanto você digita num campo, só valem Esc e os atalhos com Ctrl.'),
    h('div', { class: 'actions' }, h('button', { class: 'btn primary', onclick: () => close() }, 'Fechar'))));
}

export function initShortcuts(go) {
  const nav = (view) => () => go(view);
  bindKeys(null, 'Geral', [
    { keys: ['?'], label: 'Mostrar esta lista', run: showShortcuts },
    { keys: ['Ctrl+K'], label: 'Buscar em tudo' },
    { keys: ['Ctrl+1'], label: 'Início', run: nav('home') },
    { keys: ['Ctrl+2'], label: 'Revisão', run: nav('review') },
    { keys: ['Ctrl+3'], label: 'Progresso', run: nav('progress') },
    { keys: ['Ctrl+4'], label: 'Ajustes', run: nav('settings') },
  ]);
  document.addEventListener('keydown', (e) => {
    if (e.defaultPrevented || e.isComposing) return;
    // Com um diálogo aberto, o teclado é dele.
    if (document.querySelector('dialog[open]')) return;
    const sc = findShortcut(e, activeGroups());
    if (!sc) return;
    e.preventDefault();
    sc.run(e);
  });
}
