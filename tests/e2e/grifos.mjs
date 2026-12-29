// Grifos no PDF: abrir no visualizador próprio, grifar (G), mandar para as anotações, virar cartão (C),
// remover pelo clique no grifo, zoom, PDF escaneado e grifos de volta depois de reiniciar.
const assert = (ok, msg) => { if (!ok) throw new Error(msg); };

export default async function ({ evaluate, wait, shot, press, clickText, relaunch }) {
  await wait(800);
  const ids = await evaluate(`
    const b = window.__trilho.state.data.boards[0];
    const l = b.lessons[0];
    const mk = (id, title, file) => ({ id, type: 'pdf', title, file, url: '', text: '', note: '', starter: false, reason: '', source: 'user', noAi: true });
    l.materials.push(mk('m_apostila', 'Apostila', 'apostila.pdf'), mk('m_scan', 'Escaneado', 'escaneado.pdf'));
    await window.trilho.db('setMaterials', [l.id, l.materials]);
    return { b: b.id, l: l.id }`);
  const open = async (title) => {
    await evaluate(`window.__trilho.go('lesson', { boardId: '${ids.b}', lessonId: '${ids.l}' }); return true`);
    await wait(600);
    await clickText(title, '.material-open');
  };
  const waitFor = async (expr, ms = 8000) => { for (let t = 0; t < ms; t += 150) { if (await evaluate(`return !!(${expr})`)) return true; await wait(150); } return false; };
  const select = (word) => evaluate(`
    const span = [...document.querySelectorAll('.pdf-page .textLayer span')].find((s) => s.textContent.includes(${JSON.stringify(word)}));
    if (!span) throw new Error('não achei o texto ${word}');
    const r = document.createRange(); r.selectNodeContents(span);
    const sel = getSelection(); sel.removeAllRanges(); sel.addRange(r);
    document.querySelector('.pdf-scroll').dispatchEvent(new MouseEvent('mouseup', { bubbles: true }));
    return true`);
  const popVisible = () => evaluate(`return !document.querySelector('.pdf-pop').hidden`);
  const marks = () => evaluate(`return new Set([...document.querySelectorAll('.pdf-mark')].map((m) => m.dataset.id)).size`);

  await open('Apostila');
  assert(await waitFor(`document.querySelectorAll('.pdf-page').length === 2 && document.querySelector('.pdf-page .textLayer span')`), 'o PDF não abriu com texto');
  assert(await evaluate(`return document.querySelector('.pdf-status').textContent === '2 páginas'`), 'contagem de páginas');

  // Grifar com G.
  await select('Ebbinghaus');
  await wait(100);
  assert(await popVisible(), 'a barra do trecho não apareceu');
  await shot('g01-selecao');
  await press('g');
  await wait(200);
  assert(await marks() === 1, `grifos na tela: ${await marks()}`);

  // Anotar: vai para as anotações com página e material.
  await select('Fotossintese');
  await wait(100);
  await clickText('Anotar', '.pdf-pop button');
  await wait(300);
  const notes = await evaluate(`return document.querySelector('.notes').value`);
  assert(notes.includes('> Fotossintese produz glicose a partir de luz.') && notes.includes('(Apostila, p. 1)'), `anotações: ${notes}`);

  // Cartão com C: editor com o trecho no verso.
  await select('Segunda');
  await wait(100);
  await press('c');
  await wait(300);
  const back = await evaluate(`return document.querySelectorAll('dialog[open] textarea')[1].value`);
  assert(back.includes('Segunda pagina'), `verso: ${back}`);
  await evaluate(`document.querySelector('dialog[open] textarea').value = 'O que diz a segunda página?'; document.querySelector('dialog[open] form').requestSubmit(); return true`);
  await wait(300);
  const card = await evaluate(`return window.__trilho.state.data.cards.find((c) => c.front === 'O que diz a segunda página?')`);
  assert(card?.source === 'highlight' && card.back.includes('Segunda'), `cartão: ${JSON.stringify(card)}`);
  assert(await marks() === 3, `grifos depois de anotar e criar cartão: ${await marks()}`);
  await shot('g02-grifos');

  // Clique num grifo: remover.
  await evaluate(`
    const m = document.querySelector('.pdf-mark'); const r = m.getBoundingClientRect();
    m.closest('.pdf-page').dispatchEvent(new MouseEvent('click', { bubbles: true, clientX: r.left + r.width / 2, clientY: r.top + r.height / 2 }));
    return true`);
  await wait(200);
  await clickText('Remover grifo', '.menu-item');
  await wait(300);
  assert(await marks() === 2, `depois de remover: ${await marks()}`);

  // Zoom pelo teclado.
  const before = await evaluate(`return document.querySelector('.pdf-zoom').textContent`);
  await evaluate(`document.querySelector('.pdf-scroll').focus(); return true`);
  await press('+');
  await wait(300);
  const after = await evaluate(`return document.querySelector('.pdf-zoom').textContent`);
  assert(parseInt(after, 10) > parseInt(before, 10), `zoom: ${before} -> ${after}`);
  assert(await waitFor(`document.querySelectorAll('.pdf-mark').length >= 2`), 'grifos sumiram depois do zoom');

  // PDF escaneado: avisa que não dá para grifar.
  await open('Escaneado');
  assert(await waitFor(`/escaneado/.test(document.querySelector('.pdf-status')?.textContent || '')`), 'aviso de PDF escaneado');

  // Reiniciar: os grifos continuam.
  await relaunch();
  await wait(800);
  await open('Apostila');
  assert(await waitFor(`new Set([...document.querySelectorAll('.pdf-mark')].map((m) => m.dataset.id)).size === 2`), 'grifos não voltaram depois de reiniciar');
  assert(await evaluate(`return document.querySelector('.notes').value.includes('(Apostila, p. 1)')`), 'anotação do grifo perdida');
  await shot('g03-reaberto');
}
