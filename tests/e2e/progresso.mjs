// Progresso e pontos fracos: errar perguntas de um ponto, ver o ponto na lista e no Início,
// treinar com o reforço da IA (falsa), buscar material novo e ver o ponto sair da lista.
const assert = (ok, msg) => { if (!ok) throw new Error(msg); };

export default async function ({ evaluate, wait, shot, clickText, setSize }) {
  await wait(800);
  await evaluate(`return window.trilho.setKey('AIzaFAKEKEY_progresso_123456')`);
  const ids = await evaluate(`const b = window.__trilho.state.data.boards[0]; const l = b.lessons[0]; return { b: b.id, l: l.id, kp: l.keyPoints }`);
  const point = ids.kp[0];

  // Sem histórico: nenhum ponto fraco.
  await evaluate(`window.__trilho.go('progress'); return true`);
  await wait(600);
  assert(await evaluate(`return !!document.querySelector('.empty-note') && document.querySelectorAll('.cal-cell').length > 100`), 'progresso vazio deveria mostrar o aviso e o calendário');

  // Fechamento com 4 erros no primeiro ponto essencial.
  const review = JSON.stringify(Array.from({ length: 7 }, (_, i) => ({ question: `P${i}`, options: ['a', 'b', 'c', 'd'], chosen: i < 4 ? 1 : 0, answer: 0, correct: i >= 4, explanation: '', point: i < 4 ? point : ids.kp[1] })));
  await evaluate(`window.__trilho.go('result', { boardId: '${ids.b}', lessonId: '${ids.l}', kind: 'quiz', result: { percent: 43, correct: 3, total: 7, review: ${review} } }); return true`);
  await wait(1200);

  await evaluate(`window.__trilho.go('progress'); return true`);
  await wait(700);
  const list = await evaluate(`return [...document.querySelectorAll('.weak-item')].map((li) => ({ label: li.querySelector('h3').textContent, why: li.querySelector('.weak-why').textContent, buttons: [...li.querySelectorAll('button')].map((b) => b.textContent) }))`);
  assert(list.length === 1, `pontos fracos: ${JSON.stringify(list)}`);
  assert(list[0].label === point, `ponto: ${list[0].label}`);
  assert(list[0].why === 'Você errou 4 de 4 perguntas.', `motivo: ${list[0].why}`);
  assert(list[0].buttons.some((t) => /Revisar com material/.test(t)), 'sem botão de revisar');
  const streak = await evaluate(`return document.querySelector('.stat strong').textContent`);
  assert(streak === '1 dia', `dias seguidos: ${streak}`);
  await shot('p01-progresso');

  // O Início mostra o ponto mais fraco.
  await evaluate(`window.__trilho.go('home'); return true`);
  await wait(700);
  const hint = await evaluate(`const el = document.querySelector('.weak-hint'); return el && !el.hidden ? el.textContent : ''`);
  assert(hint.includes(point), `aviso no início: ${hint}`);
  await shot('p02-inicio');

  // Revisar com material: reforço, material novo e 3 perguntas.
  await clickText('Revisar', '.weak-hint button');
  let body = '';
  for (let i = 0; i < 30 && !body; i++) { await wait(150); body = await evaluate(`return document.querySelector('.practice-body')?.textContent || ''`); }
  assert(body.includes(`Reforço só de: ${point}`), `reforço: ${body}`);
  await clickText('Buscar material novo', '.practice button');
  let found = 0;
  for (let i = 0; i < 30 && !found; i++) { await wait(150); found = await evaluate(`return document.querySelectorAll('.found-list li').length`); }
  assert(found >= 1, 'não achou material novo');
  const before = await evaluate(`return window.__trilho.state.data.boards[0].lessons[0].materials.length`);
  await clickText('Adicionar à aula', '.found-list button');
  await wait(200);
  const after = await evaluate(`return window.__trilho.state.data.boards[0].lessons[0].materials.length`);
  assert(after === before + 1, `material não entrou na aula: ${before} -> ${after}`);
  await shot('p03-reforco');

  await clickText('Responder 3 perguntas', '.practice button');
  for (let i = 0; i < 3; i++) {
    await wait(200);
    await clickText('Certa', '.option');
    await wait(150);
    await clickText(i === 2 ? 'Ver resultado' : 'Próxima', '.practice button');
  }
  let res = '';
  for (let i = 0; i < 30 && !res; i++) { await wait(150); res = await evaluate(`return document.querySelector('.practice-result')?.textContent || ''`); }
  assert(/acertou 3 de 3/.test(res) && /saiu da sua lista/.test(res), `resultado do treino: ${res}`);
  await shot('p04-treino-ok');

  await evaluate(`window.__trilho.go('progress'); return true`);
  await wait(700);
  assert(await evaluate(`return !!document.querySelector('.empty-note')`), 'o ponto deveria ter saído da lista');

  // Telas nos dois temas e tamanhos, sem rolagem lateral.
  for (const [w, hh] of [[960, 640], [1920, 1080]]) {
    await setSize(w, hh);
    for (const theme of ['light', 'dark']) {
      await evaluate(`document.documentElement.dataset.theme = '${theme}'; window.__trilho.go('progress'); return true`);
      await wait(500);
      const over = await evaluate(`const v = document.getElementById('view'); return v.scrollWidth > v.clientWidth + 1`);
      assert(!over, `progresso rola para o lado em ${w} ${theme}`);
      await shot(`p05-${w}-${theme}`);
    }
  }
}
