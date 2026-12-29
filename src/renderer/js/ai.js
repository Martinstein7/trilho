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
  // Quanto dos materiais foi no pedido (mostrado em Ajustes).
  const use = r.data?.materials;
  if (use?.total) {
    try { sessionStorage.setItem('trilho:materialUse', JSON.stringify({ task, sent: use.sent, total: use.total })); } catch { /* sem espaço: ignora */ }
  }
  // Material grande demais para um pedido (modo completo): a IA leu só uma parte. Avisa quais.
  const cut = r.data?.materials?.cut || [];
  if (cut.length) {
    const names = cut.slice(0, 3).map((t) => `\u201C${t}\u201D`).join(', ') + (cut.length > 3 ? ` e mais ${cut.length - 3}` : '');
    toast(`Os materiais passaram do limite de um pedido: a IA leu só parte de ${names}.`);
  }
  return r.data;
}

export function lastMaterialUse() {
  try {
    return JSON.parse(sessionStorage.getItem('trilho:materialUse') || 'null');
  } catch {
    return null;
  }
}

// Mostra o erro de forma clara; sem chave, leva para Ajustes.
export function showAiError(err) {
  toast(err.message, 'error');
  if (err.code === 'no_key' || err.code === 'invalid_key') setTimeout(() => go('settings', { focusKey: true }), 600);
}
