// Aviso de versão nova (canto inferior direito) e o estado usado na tela de Ajustes.
import { h, clear } from './ui.js';
import { icon } from './icons.js';
import { settings, setSetting } from './state.js';

let current = { status: 'idle' };
const listeners = new Set();

export function updateState() {
  return current;
}

export function onUpdateChange(fn) {
  listeners.add(fn);
  return () => listeners.delete(fn);
}

// Texto curto do estado, para Ajustes.
export function updateText(s = current) {
  switch (s.status) {
    case 'checking': return 'Procurando atualização…';
    case 'none': return 'Você está na versão mais recente.';
    case 'downloading': return `Baixando a versão ${s.version}${s.progress ? ` (${s.progress}%)` : ''}…`;
    case 'ready': return `A versão ${s.version} está pronta. Ela é instalada quando você sair do Trilho.`;
    case 'available': return `A versão ${s.version} está disponível para baixar.`;
    case 'error': return s.error || 'Não foi possível procurar atualização agora.';
    default: return '';
  }
}

export function applyLabel(s = current) {
  if (s.status === 'ready') return 'Reiniciar e atualizar';
  if (s.status === 'available') return 'Baixar versão nova';
  return null;
}

function note() {
  let el = document.getElementById('update-note');
  if (!el) {
    el = h('aside', { id: 'update-note', class: 'update-note', 'aria-live': 'polite', hidden: true });
    document.body.append(el);
  }
  return el;
}

function renderNote() {
  const el = note();
  const s = current;
  const show = (s.status === 'ready' || s.status === 'available') && settings().updateDismissed !== s.version;
  el.hidden = !show;
  if (!show) return clear(el);
  const msg = s.status === 'ready'
    ? 'A atualização já foi baixada. Reinicie para usar a nova versão.'
    : 'Esta é a versão portátil: baixe o arquivo novo e use no lugar deste.';
  clear(el,
    h('p', { class: 'update-title' }, icon('arrow'), `Versão ${s.version} disponível`),
    h('p', { class: 'update-msg' }, msg),
    h('div', { class: 'row' },
      h('button', { class: 'btn primary small', type: 'button', onclick: () => window.trilho.applyUpdate() }, s.status === 'ready' ? 'Atualizar agora' : 'Baixar'),
      h('button', { class: 'btn ghost small', type: 'button', onclick: () => { setSetting('updateDismissed', s.version); renderNote(); } }, 'Depois')));
}

function set(s) {
  current = s || { status: 'idle' };
  renderNote();
  listeners.forEach((fn) => fn(current));
}

export async function initUpdates() {
  window.trilho.onUpdate(set);
  try {
    set(await window.trilho.updateState());
  } catch {
    /* sem atualizador: segue sem aviso */
  }
}

// Ajustes: procurar agora. O resultado chega pelos avisos de mudança.
export async function checkNow() {
  // Quem procura de propósito quer ver o aviso de novo, mesmo que tenha clicado "Depois" antes.
  if (settings().updateDismissed) {
    setSetting('updateDismissed', '');
    renderNote();
  }
  return window.trilho.checkUpdate();
}
