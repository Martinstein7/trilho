// Migração da 0.1: com trilho-dados.json na pasta, a primeira abertura importa tudo para o SQLite.
import fs from 'node:fs';
import path from 'node:path';

const assert = (ok, msg) => { if (!ok) throw new Error(msg); };

export default async function ({ evaluate, wait, relaunch, shot, dir }) {
  await wait(600);
  const d = await evaluate(`const d = window.__trilho.state.data; return {
    boards: d.boards.map((b) => [b.title, b.lessons.length]),
    cards: d.cards.length,
    note: d.boards[0].lessons[0].notes,
    chat: d.boards[0].lessons[0].chat.length,
    attempts: d.boards[0].lessons[0].attempts.length,
    done: d.boards[0].lessons[0].done,
    reinforcement: d.boards[0].lessons[1].reinforcement?.content,
    theme: d.settings.theme, threshold: d.settings.passThreshold,
    last: d.lastBoardId === d.boards[1].id,
    reviewed: d.cards.filter((c) => c.reps > 0).length,
  }`);
  assert(d.boards.length === 2 && d.boards[0][1] === 5 && d.boards[1][1] === 2, `quadros: ${JSON.stringify(d.boards)}`);
  assert(d.cards === 16, `cartões: ${d.cards}`);
  assert(d.note.startsWith('Anotação antiga'), `anotação: ${d.note}`);
  assert(d.chat === 2 && d.attempts === 1 && d.done, 'conversa, tentativa ou progresso perdidos');
  assert(d.reinforcement === 'Reforço antigo', 'reforço perdido');
  assert(d.theme === 'light' && d.threshold === 75 && d.last, 'ajustes perdidos');
  assert(d.reviewed === 1, 'revisão do cartão perdida');
  const toast = await evaluate(`return document.getElementById('toast').textContent`);
  assert(/migrados/.test(toast), `aviso da migração não apareceu: ${toast}`);
  await shot('migracao-aviso');

  if (dir) {
    assert(!fs.existsSync(path.join(dir, 'trilho-dados.json')), 'JSON antigo deveria ter sido renomeado');
    assert(fs.existsSync(path.join(dir, 'trilho-dados.importado.json')), 'JSON importado não encontrado');
    assert(fs.existsSync(path.join(dir, 'trilho.db')), 'banco não criado');
    assert(fs.readdirSync(path.join(dir, 'backups')).some((f) => /^trilho-\d{4}-\d{2}-\d{2}\.db$/.test(f)), 'cópia diária não criada');
  }

  // A busca acha conteúdo migrado.
  const r = await evaluate(`return window.trilho.db('search', ['acentuacao'])`);
  assert(r.length === 1 && r[0].kind === 'note', 'busca não achou a anotação migrada');

  // Reabrir não importa de novo.
  await relaunch();
  const again = await evaluate('return [window.__trilho.state.data.boards.length, window.__trilho.state.data.cards.length]');
  assert(again[0] === 2 && again[1] === 16, `dados duplicados ao reabrir: ${again}`);
}
