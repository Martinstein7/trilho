// O que a IA consegue ler de cada material e o aviso de envio de conteúdo para o Gemini.
import { h, modal } from './ui.js';
import { settings, setSetting } from './state.js';

// Texto curto para cada situação, mostrado sob o material.
export function accessText(info, m) {
  if (m.noAi) return 'Não vai para a IA';
  if (!info) return '';
  if (info.status === 'error') return 'PDF ilegível: a IA vê só o título';
  if (info.access === 'full' && info.status === 'no_text') return settings().aiBudget === 'full' ? 'A IA lê o PDF como imagem' : 'A IA lê o PDF como imagem ao criar a aula';
  if (info.access === 'full') return 'A IA leu tudo';
  if (info.access === 'excerpts') return 'A IA usa os trechos ligados a cada pedido';
  if (info.access === 'partial') return 'A IA leu parte (material grande)';
  if (info.access === 'pending') return 'Lendo o PDF…';
  return 'A IA vê só o título';
}

// Carrega o acesso por material da aula (lê PDFs novos no processo principal).
export async function loadAccess(lessonId) {
  try {
    return await window.trilho.materialAccess(lessonId);
  } catch {
    return {};
  }
}

// Primeira vez que o aluno adiciona um arquivo ou texto: explica para onde vai o conteúdo.
// Devolve 'send', 'keep' (não enviar este) ou null (desistiu). Nas próximas vezes, 'send' direto.
export async function confirmShare() {
  if (settings().aiShareNoticeSeen) return 'send';
  const choice = await modal((close) => h('div', { class: 'modal-body' },
    h('h2', {}, 'Este conteúdo vai para o Gemini'),
    h('p', {}, 'Para usar o texto ou o PDF nas explicações, nas perguntas e no chat, o Trilho envia o conteúdo para o Gemini, do Google.'),
    h('p', {}, 'No plano gratuito da API, o Google pode usar o que é enviado para melhorar os produtos dele. Não envie nada sigiloso.'),
    h('p', { class: 'muted' }, 'Você pode marcar qualquer material como "Não enviar para a IA" a qualquer momento.'),
    h('div', { class: 'actions' },
      h('button', { type: 'button', class: 'btn ghost', onclick: () => close(null) }, 'Cancelar'),
      h('button', { type: 'button', class: 'btn', onclick: () => close('keep') }, 'Não enviar este'),
      h('button', { type: 'button', class: 'btn primary', onclick: () => close('send') }, 'Entendi, pode enviar'))));
  if (choice) setSetting('aiShareNoticeSeen', true);
  return choice;
}
