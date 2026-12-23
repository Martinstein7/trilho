// Cliente de IA da interface. A chave fica no processo principal;
// aqui só pedimos tarefas e recebemos o resultado ou um erro com código.
import { toast } from './ui.js';
import { go } from './app.js';

export class AiError extends Error {
  constructor(code, message) {
    super(message);
    this.code = code;
  }
}

export async function ai(task, payload) {
  let r;
  try {
    r = await window.trilho.ai(task, payload);
  } catch (e) {
    throw new AiError('internal', 'Algo deu errado ao falar com a IA. Tente de novo.');
  }
  if (!r?.ok) throw new AiError(r?.error?.code || 'internal', r?.error?.message || 'Erro desconhecido.');
  return r.data;
}

// Mostra o erro de forma clara; sem chave, leva para Ajustes.
export function showAiError(err) {
  toast(err.message, 'error');
  if (err.code === 'no_key' || err.code === 'invalid_key') setTimeout(() => go('settings', { focusKey: true }), 600);
}
