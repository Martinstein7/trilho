// Etapa (c): fechamento, nota, liberação, reforço sem chave, flashcards e revisão espaçada.
const assert = (ok, msg) => { if (!ok) throw new Error(msg); };

export default async function ({ evaluate, shot, wait, click, clickText }) {
  const go = (name, params = {}) => evaluate(`const s = window.__trilho.state.data; const b = s.boards[0]; window.__trilho.go(${JSON.stringify(name)}, Object.assign({ boardId: b.id, lessonId: b.lessons[${params.lesson ?? 0}].id }, ${JSON.stringify(params)})); return true`);

  // Perguntas: erra 3 de 7 (57%) e não passa
  await go('closing');
  await wait(300);
  await shot('c01-fechamento');
  await clickText('Perguntas', '.close-option');
  await wait(200);
  for (let i = 0; i < 7; i++) {
    await evaluate(`const q = window.__trilho.state.data.boards[0].lessons[0].quiz[${i}]; const opts = document.querySelectorAll('.option'); opts[${i} < 4 ? q.answer : (q.answer + 1) % 4].click(); return true`);
    if (i === 0) await shot('c02-pergunta-corrigida');
    await click('.row.end .btn');
    await wait(80);
  }
  await wait(600);
  let r = await evaluate(`return { score: document.querySelector('.score-num')?.textContent, h1: document.querySelector('.result h1')?.textContent, review: document.querySelectorAll('.review-list li').length, reinforce: document.querySelector('.reinforce-status h2')?.textContent, done: window.__trilho.state.data.boards[0].lessons[0].done }`);
  assert(r.score === '57%' && r.review === 7 && r.done === false, `resultado reprovado errado: ${JSON.stringify(r)}`);
  assert(r.reinforce === 'Reforço indisponível agora', `sem chave o reforço devia avisar: ${r.reinforce}`);
  await shot('c03-resultado-reprovado');

  // Tentar de novo: acerta tudo (100%) e libera a próxima
  await clickText('Tentar de novo');
  await wait(200);
  await clickText('Perguntas', '.close-option');
  await wait(200);
  for (let i = 0; i < 7; i++) {
    await evaluate(`const q = window.__trilho.state.data.boards[0].lessons[0].quiz[${i}]; document.querySelectorAll('.option')[q.answer].click(); return true`);
    await click('.row.end .btn');
    await wait(60);
  }
  await wait(500);
  r = await evaluate(`const s = window.__trilho.state.data; const b = s.boards[0]; return { score: document.querySelector('.score-num')?.textContent, done: b.lessons[0].done, attempts: b.lessons[0].attempts.length, scheduled: s.cards.filter(c => c.lessonId === b.lessons[0].id && c.due).length, total: s.cards.filter(c => c.lessonId === b.lessons[0].id).length, next: document.querySelector('.result .btn.line')?.textContent }`);
  assert(r.score === '100%' && r.done && r.attempts === 2, `aprovação errada: ${JSON.stringify(r)}`);
  assert(r.scheduled === r.total && r.total === 4, `cartões não foram agendados: ${JSON.stringify(r)}`);
  assert(r.next.includes('Recuperação ativa'), `botão da próxima estação errado: ${r.next}`);
  await shot('c04-resultado-aprovado');

  // Corte ajustável: com 80%, 71% não passa
  await evaluate(`window.__trilho.state.data.settings.passThreshold = 80; return true`);
  await go('closing', { lesson: 1 });
  await wait(200);
  await clickText('Perguntas', '.close-option');
  await wait(200);
  for (let i = 0; i < 7; i++) {
    await evaluate(`const q = window.__trilho.state.data.boards[0].lessons[1].quiz[${i}]; document.querySelectorAll('.option')[${i} < 5 ? q.answer : (q.answer + 1) % 4].click(); return true`);
    await click('.row.end .btn');
    await wait(60);
  }
  await wait(400);
  r = await evaluate(`return { score: document.querySelector('.score-num')?.textContent, done: window.__trilho.state.data.boards[0].lessons[1].done }`);
  assert(r.score === '71%' && r.done === false, `corte de 80% não respeitado: ${JSON.stringify(r)}`);

  // Passar mesmo assim
  await clickText('Passar mesmo assim');
  await wait(400);
  r = await evaluate(`const b = window.__trilho.state.data.boards[0]; return { done: b.lessons[1].done, forced: b.lessons[1].forced, title: document.querySelector('.lesson-title-row h1')?.textContent }`);
  assert(r.done && r.forced && r.title === 'Repetição espaçada', `Passar mesmo assim falhou: ${JSON.stringify(r)}`);
  await evaluate(`window.__trilho.state.data.settings.passThreshold = 70; return true`);

  // Flashcards no fechamento da aula 3
  await go('closing', { lesson: 2 });
  await wait(200);
  await clickText('Flashcards', '.close-option');
  await wait(200);
  await shot('c05-flashcard');
  for (const rating of ['1', '2', '3', '2']) {
    await evaluate(`document.querySelector('.card-actions:not([hidden]) .btn').click(); return true`);
    await wait(50);
    await evaluate(`document.querySelector('[data-key="${rating}"]').click(); return true`);
    await wait(50);
  }
  r = await evaluate(`const s = window.__trilho.state.data; const l = s.boards[0].lessons[2]; return { h1: document.querySelector('.closing h1')?.textContent, due: s.cards.filter(c => c.lessonId === l.id).map(c => c.due) }`);
  assert(r.h1 === 'Cartões agendados.', `treino não terminou: ${JSON.stringify(r)}`);
  assert(r.due.every(Boolean), 'cartões do treino sem data');

  // Revisão espaçada: faz os cartões vencerem hoje e revisa
  await evaluate(`const s = window.__trilho.state.data; const today = new Date(); const d = today.getFullYear() + '-' + String(today.getMonth()+1).padStart(2,'0') + '-' + String(today.getDate()).padStart(2,'0'); s.cards.forEach(c => { if (c.due) c.due = d; }); window.__trilho.go('home'); return true`);
  await wait(300);
  const badge = await evaluate(`return document.querySelector('.nav .count')?.textContent`);
  assert(Number(badge) >= 7, `contador de revisão errado: ${badge}`);
  await shot('c06-inicio-com-revisao');
  await clickText('Revisão', '.nav button');
  await wait(400);
  await shot('c07-revisao');
  const before = await evaluate(`return document.querySelector('.review h1').textContent`);
  let guard = 0;
  while (guard++ < 40 && await evaluate(`return !!document.querySelector('.trainer')`)) {
    await evaluate(`const b = document.querySelector('.card-actions:not([hidden]) .btn'); if (b && !b.dataset.key?.match(/[123]/)) b.click(); return true`);
    await evaluate(`const r = document.querySelector('[data-key="2"]'); if (r) r.click(); return true`);
    await wait(30);
  }
  r = await evaluate(`const s = window.__trilho.state.data; return { h1: document.querySelector('.review h1')?.textContent, pending: document.querySelector('.nav .count')?.textContent || '0' }`);
  assert(r.h1 === 'Feito por hoje.' && r.pending === '0', `revisão não zerou: ${before} -> ${JSON.stringify(r)}`);
  await shot('c08-revisao-concluida');

  // Tudo persiste no arquivo
  await wait(800);
}
