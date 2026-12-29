// Cartões à mão: criar pela aba Cartões (tecla C), editar, sobreviver ao reinício,
// entrar na revisão quando a aula já está concluída e editar/apagar no meio do treino.
const assert = (ok, msg) => { if (!ok) throw new Error(msg); };

export default async function ({ evaluate, wait, shot, press, relaunch, clickText }) {
  await wait(800);
  const ids = await evaluate(`const b = window.__trilho.state.data.boards[0]; return { b: b.id, l: b.lessons[0].id, l2: b.lessons[1].id, kp: b.lessons[0].keyPoints }`);
  const openLesson = async (l) => { await evaluate(`window.__trilho.go('lesson', { boardId: '${ids.b}', lessonId: '${l}' }); return true`); await wait(700); };
  const fill = (front, back, point) => evaluate(`
    const d = document.querySelector('dialog[open]');
    const [f, b] = d.querySelectorAll('textarea');
    f.value = ${JSON.stringify(front)}; b.value = ${JSON.stringify(back)};
    if (${JSON.stringify(point)} !== null) d.querySelector('select').value = ${JSON.stringify(point)};
    return d.querySelector('h2').textContent`);
  const submit = () => evaluate(`document.querySelector('dialog[open] form').requestSubmit(); return true`);
  const mine = () => evaluate(`return window.__trilho.state.data.cards.filter((c) => c.source === 'user')`);

  // Criar com a tecla C.
  await openLesson(ids.l);
  const before = await evaluate(`return window.__trilho.state.data.cards.filter((c) => c.lessonId === '${ids.l}').length`);
  await press('c');
  const title = await fill('O que é a curva do esquecimento?', 'A queda da memória com o tempo.', ids.kp[0]);
  assert(title === 'Novo cartão', `diálogo: ${title}`);
  await shot('c01-novo');
  await submit();
  await wait(300);
  let list = await mine();
  assert(list.length === 1 && list[0].point === ids.kp[0] && list[0].due === null, `cartão criado: ${JSON.stringify(list)}`);
  const items = await evaluate(`return [...document.querySelectorAll('.card-item')].map((b) => b.textContent)`);
  assert(items.length === before + 1 && items.some((t) => t.includes('Feito por você')), `lista: ${items.length}`);
  await shot('c02-lista');

  // Editar pelo item da lista.
  await clickText('O que é a curva', '.card-item');
  await wait(200);
  await fill('O que é a curva do esquecimento?', 'A perda da memória com o tempo, rápida no começo.', null);
  await submit();
  await wait(300);
  list = await mine();
  assert(list[0].back.startsWith('A perda'), `edição: ${list[0].back}`);

  // Campo vazio não salva.
  await press('c');
  await fill('', 'só verso', null);
  await submit();
  await wait(200);
  assert(await evaluate(`return !!document.querySelector('dialog[open]')`), 'frente vazia não deveria salvar');
  await press('Escape');

  // Reinício: o cartão continua lá, com origem e ponto.
  await relaunch();
  await wait(800);
  list = await mine();
  assert(list.length === 1 && list[0].back.startsWith('A perda') && list[0].point === ids.kp[0], `depois de reiniciar: ${JSON.stringify(list)}`);

  // Aula concluída: o cartão novo vai para a revisão de amanhã.
  await evaluate(`window.__trilho.state.data.boards[0].lessons[1].done = true; return true`);
  await openLesson(ids.l2);
  await press('c');
  await fill('Cartão de aula concluída', 'Entra amanhã.', null);
  await submit();
  await wait(300);
  const tomorrow = await evaluate(`const d = new Date(); d.setDate(d.getDate() + 1); return d.toLocaleDateString('sv-SE')`);
  const due = await evaluate(`return window.__trilho.state.data.cards.find((c) => c.front === 'Cartão de aula concluída').due`);
  assert(due === tomorrow, `vencimento: ${due} (esperado ${tomorrow})`);

  // Treino: E edita, e dá para apagar o cartão.
  await openLesson(ids.l);
  await press('f');
  await wait(300);
  await press('3');
  await wait(500);
  const count = await evaluate(`return document.querySelector('.trainer-count').textContent`);
  const total = Number(count.match(/de (\d+)/)[1]);
  await press('e');
  await wait(200);
  assert(await evaluate(`return document.querySelector('dialog[open] h2').textContent === 'Editar cartão'`), 'E deveria abrir o editor');
  await shot('c03-editar-no-treino');
  await clickText('Apagar', 'dialog[open] button');
  await wait(200);
  await clickText('Apagar', 'dialog[open] .btn.primary');
  await wait(300);
  const after = await evaluate(`return document.querySelector('.trainer-count')?.textContent || ''`);
  assert(after === `Cartão 1 de ${total - 1}`, `depois de apagar: ${after} (antes ${count})`);
}
