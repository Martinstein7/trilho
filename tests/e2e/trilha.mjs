// Editar a trilha (IA falsa): refazer com pedido, dividir, inserir, mover, e tudo continua após reiniciar.
const assert = (ok, msg) => { if (!ok) throw new Error(msg); };

export default async function ({ evaluate, wait, shot, clickText, relaunch }) {
  await wait(800);
  await evaluate(`return window.trilho.setKey('AIzaFAKEKEY_trilha_12345678')`);
  const boardId = await evaluate(`return window.__trilho.state.data.boards[0].id`);
  const lessons = () => evaluate(`return window.__trilho.state.data.boards[0].lessons.map((l) => ({ id: l.id, title: l.title, content: l.content, keyPoints: l.keyPoints, done: l.done }))`);
  const openBoard = async () => { await evaluate(`window.__trilho.go('board', { boardId: '${boardId}' }); return true`); await wait(400); };
  const stopMenu = async (i, label) => {
    await evaluate(`document.querySelectorAll('.vstop-actions button')[${i}].click(); return true`);
    await wait(150);
    await clickText(label, '.menu-item');
    await wait(250);
  };
  const waitFor = async (expr, ms = 6000) => { for (let t = 0; t < ms; t += 150) { if (await evaluate(`return !!(${expr})`)) return true; await wait(150); } return false; };

  const before = await lessons();
  const l0 = before[0];
  // Um cartão do aluno, que tem de sobreviver ao refazer.
  await evaluate(`
    const s = window.__trilho.state;
    s.data.cards.push({ id: 'c_meu', boardId: '${boardId}', lessonId: '${l0.id}', front: 'Meu', back: 'Meu verso', point: '', source: 'user', due: null, interval: 0, ease: 2.5, reps: 0, lapses: 0 });
    return window.trilho.db('saveCards', [[s.data.cards.at(-1)]])`);

  // Refazer com pedido.
  await openBoard();
  await stopMenu(0, 'Refazer com a IA');
  await evaluate(`document.querySelector('dialog[open] textarea').value = 'mais exemplos, nível básico'; return true`);
  await shot('t01-refazer');
  await evaluate(`document.querySelector('dialog[open] form').requestSubmit(); return true`);
  assert(await waitFor(`!document.querySelector('dialog[open]')`), 'o diálogo de refazer não fechou');
  let now = await lessons();
  assert(now[0].content.includes('Refeita a pedido: mais exemplos, nível básico'), `conteúdo: ${now[0].content}`);
  assert(now[0].keyPoints[0] === 'Novo ponto 1', `pontos: ${now[0].keyPoints}`);
  let cards = await evaluate(`return window.__trilho.state.data.cards.filter((c) => c.lessonId === '${l0.id}').map((c) => c.front)`);
  assert(cards.includes('Meu') && cards.includes('Nova frente 1') && cards.length === 5, `cartões depois de refazer: ${cards}`);

  // Dividir a estação 2.
  await openBoard();
  await stopMenu(1, 'Dividir em duas');
  assert(await waitFor(`document.querySelectorAll('dialog[open] .split-part').length === 2`), 'sugestão de divisão não apareceu');
  await shot('t02-dividir');
  await evaluate(`document.querySelector('dialog[open] form').requestSubmit(); return true`);
  await wait(400);
  now = await lessons();
  assert(now.length === before.length + 1, `aulas depois de dividir: ${now.length}`);
  assert(now[1].id === before[1].id && now[1].title === `${before[1].title} parte 1` && now[1].content === '', `parte 1: ${JSON.stringify(now[1])}`);
  assert(now[2].title === `${before[1].title} parte 2` && now[2].keyPoints.join() === 'Ponto 2a,Ponto 2b', `parte 2: ${JSON.stringify(now[2])}`);
  assert(now[3].id === before[2].id, 'a aula seguinte deveria vir depois da parte 2');

  // Inserir depois da estação 4 e mover a estação 1 para baixo.
  await openBoard();
  await stopMenu(3, 'Inserir aula depois');
  await evaluate(`document.querySelector('dialog[open] input').value = 'Aula inserida'; document.querySelector('dialog[open] form').requestSubmit(); return true`);
  await wait(400);
  now = await lessons();
  assert(now[4].title === 'Aula inserida' && now.length === before.length + 2, `inserir: ${now.map((l) => l.title)}`);
  await openBoard();
  await stopMenu(0, 'Mover para baixo');
  await wait(300);
  now = await lessons();
  assert(now[1].id === l0.id, `mover: ${now.map((l) => l.title)}`);
  await shot('t03-quadro');
  const order = now.map((l) => l.id);

  // Reiniciar: ordem, títulos e cartões continuam.
  await relaunch();
  await wait(800);
  now = await lessons();
  assert(now.map((l) => l.id).join() === order.join(), `ordem depois de reiniciar: ${now.map((l) => l.title)}`);
  assert(now[1].content.includes('Refeita a pedido'), 'conteúdo refeito perdido');
  cards = await evaluate(`return window.__trilho.state.data.cards.filter((c) => c.lessonId === '${l0.id}').map((c) => c.front)`);
  assert(cards.length === 5 && cards.includes('Meu') && !cards.some((f) => /^Quem|^Quando/.test(f)), `cartões depois de reiniciar: ${cards}`);

  // Pela própria aula: Refazer sem pedido.
  await evaluate(`window.__trilho.go('lesson', { boardId: '${boardId}', lessonId: '${l0.id}' }); return true`);
  await wait(600);
  await evaluate(`document.querySelector('.lesson-more').click(); return true`);
  await wait(150);
  await clickText('Refazer com a IA', '.menu-item');
  await wait(200);
  await evaluate(`document.querySelector('dialog[open] form').requestSubmit(); return true`);
  assert(await waitFor(`document.querySelector('.content-pane')?.textContent.includes('Refeita a pedido: sem pedido')`), 'a aula não mostrou o texto novo');
  await shot('t04-aula-refeita');
}
