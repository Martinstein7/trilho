// Entrada da interface: carrega os dados, aplica o tema e troca as telas.
import { h, clear, toast } from './ui.js';
import { icon } from './icons.js';
import { state, loadState, settings, pendingCards, flush } from './state.js';
import { initSession, saveActiveSession } from './session.js';
import { initSearch } from './search.js';
import { initUpdates } from './update.js';
import { initShortcuts } from './shortcuts.js';

const views = {};
let current = { name: null, params: {}, leave: null, flush: null };

export function registerView(name, mod) {
  views[name] = mod;
}

// Troca de tela. Telas podem devolver uma função de saída (para limpar timers, salvar etc.).
export async function go(name, params = {}) {
  if (current.leave) {
    try {
      current.leave();
    } catch (e) {
      console.error(e);
    }
  }
  const view = views[name];
  const main = document.getElementById('view');
  current = { name, params, leave: null, flush: null };
  const result = await view.render(params);
  const node = result?.node ?? result;
  current.leave = result?.leave ?? null;
  current.flush = result?.flush ?? null;
  node?.classList?.add('view-enter');
  clear(main, node);
  main.scrollTop = 0;
  main.focus({ preventScroll: true });
  renderNav();
}

export function currentView() {
  return current;
}

export function renderNav() {
  const nav = document.getElementById('nav');
  const due = pendingCards().length;
  const order = ['home', 'review', 'progress', 'settings'];
  const item = (name, label, ic, extra) =>
    h('button', { type: 'button', title: `${label} (Ctrl+${order.indexOf(name) + 1})`, 'aria-current': current.name === name ? 'page' : null, onclick: () => go(name) }, icon(ic), label, extra);
  clear(nav,
    item('home', 'Início', 'arrow'),
    item('review', 'Revisão', 'cards', due ? h('span', { class: 'count', title: 'Cartões para hoje' }, String(due)) : null),
    item('progress', 'Progresso', 'chart'),
    item('settings', 'Ajustes', 'gear'));
}

export function applyTheme() {
  const pref = settings().theme;
  const dark = pref === 'dark' || (pref === 'system' && matchMedia('(prefers-color-scheme: dark)').matches);
  document.documentElement.dataset.theme = dark ? 'dark' : 'light';
}

async function start() {
  try {
    await loadState();
  } catch (e) {
    toast('Não foi possível carregar seus dados.', 'error');
    console.error(e);
    return;
  }
  applyTheme();
  initSession(go);
  initSearch(go);
  initUpdates();
  initShortcuts(go);
  matchMedia('(prefers-color-scheme: dark)').addEventListener('change', applyTheme);
  document.getElementById('brand').addEventListener('click', () => go('home'));
  document.addEventListener('trilho:saved', renderNav);
  // Clique no aviso do lembrete ou no menu da bandeja: abre a tela pedida.
  window.trilho.onNavigate((view) => { if (views[view]) go(view); });
  // Ao esconder na bandeja: grava o que está nos campos.
  window.trilho.onFlush(() => { try { current.flush?.(); } finally { flush(); } });
  // Ao fechar: leva os campos da tela para o estado, grava e só então libera a janela.
  window.trilho.onBeforeClose(async () => {
    try {
      current.flush?.();
      await saveActiveSession();
      await flush();
    } finally {
      window.trilho.closeReady();
    }
  });

  const modules = await Promise.all([
    import('./views/home.js'),
    import('./views/board.js'),
    import('./views/lesson.js'),
    import('./views/settings.js'),
    import('./views/closing.js'),
    import('./views/result.js'),
    import('./views/review.js'),
    import('./views/progress.js'),
    import('./views/practice.js'),
  ]);
  for (const m of modules) registerView(m.name, m);
  go('home');
  const notice = await window.trilho.startupNotice();
  if (notice) toast(notice.message, notice.kind === 'imported' ? 'info' : 'error');
}

window.__trilho = { state, go };
start();
