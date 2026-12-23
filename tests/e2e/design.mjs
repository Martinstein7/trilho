// Etapa 4: regras de design medidas na tela real, o trem da aprovação e os painéis recolhíveis.
const assert = (ok, msg) => { if (!ok) throw new Error(msg); };

// Confere a tela atual: texto >= 13px, pesos 400-700, sem degradê, sem animação em loop, espaços múltiplos de 4.
const AUDIT = `
  const bad = { small: new Set(), weight: new Set(), gradient: new Set(), loop: [], spacing: new Set() };
  for (const el of document.querySelectorAll('body *')) {
    if (el.closest('.md, .reading, webview, iframe, svg')) continue;
    const cs = getComputedStyle(el);
    if (cs.display === 'none' || cs.visibility === 'hidden') continue;
    const hasText = [...el.childNodes].some((n) => n.nodeType === 3 && n.textContent.trim());
    const id = el.tagName.toLowerCase() + (el.className && typeof el.className === 'string' ? '.' + el.className.split(' ')[0] : '');
    if (hasText && parseFloat(cs.fontSize) < 13) bad.small.add(id + ' ' + cs.fontSize);
    if (hasText && (+cs.fontWeight < 400 || +cs.fontWeight > 700)) bad.weight.add(id + ' ' + cs.fontWeight);
    if (/gradient/.test(cs.backgroundImage)) bad.gradient.add(id);
    for (const p of ['paddingTop', 'paddingRight', 'paddingBottom', 'paddingLeft', 'rowGap', 'columnGap']) {
      const v = parseFloat(cs[p]);
      if (v && v % 4 !== 0 && !el.closest('.md')) bad.spacing.add(id + ' ' + p + '=' + cs[p]);
    }
  }
  for (const a of document.getAnimations()) if (a.effect?.getTiming().iterations === Infinity) bad.loop.push(a.animationName || 'anim');
  return { small: [...bad.small], weight: [...bad.weight], gradient: [...bad.gradient], loop: bad.loop, spacing: [...bad.spacing].slice(0, 12) };
`;

async function audit(evaluate, where) {
  const r = await evaluate(AUDIT);
  assert(!r.small.length, `${where}: texto menor que 13px: ${r.small.join(', ')}`);
  assert(!r.weight.length, `${where}: peso fora de 400-700: ${r.weight.join(', ')}`);
  assert(!r.gradient.length, `${where}: degradê: ${r.gradient.join(', ')}`);
  assert(!r.loop.length, `${where}: animação em loop: ${r.loop.join(', ')}`);
  assert(!r.spacing.length, `${where}: espaço fora do múltiplo de 4px: ${r.spacing.join(', ')}`);
}

export default async function ({ evaluate, wait, shot, clickText, send, relaunch }) {
  const nav = (view, extra = '') => evaluate(`const t = window.__trilho; const b = t.state.data.boards[0]; t.go(${JSON.stringify(view)}, { boardId: b.id, lessonId: b.lessons[0].id ${extra} }); return true`);

  for (const theme of ['light', 'dark']) {
    await evaluate(`window.__trilho.state.data.settings.theme = '${theme}'; document.documentElement.dataset.theme = '${theme}'; return true`);
    await evaluate(`window.__trilho.go('home'); return true`);
    await wait(400);
    await audit(evaluate, `início ${theme}`);
    await nav('board');
    await wait(300);
    await audit(evaluate, `quadro ${theme}`);
    await nav('lesson');
    await wait(500);
    await audit(evaluate, `aula ${theme}`);
    await evaluate(`window.__trilho.go('settings'); return true`);
    await wait(300);
    await audit(evaluate, `ajustes ${theme}`);
    await nav('closing');
    await wait(300);
    await audit(evaluate, `fechamento ${theme}`);
  }

  // Menu de materiais: abre, mostra as três opções e fecha com Esc.
  await nav('lesson');
  await wait(400);
  await clickText('Adicionar', '.panel-head button');
  await wait(100);
  const items = await evaluate(`return [...document.querySelectorAll('.menu .menu-item')].map((b) => b.textContent)`);
  assert(items.join('|') === 'Adicionar link, vídeo, PDF ou texto|Buscar no YouTube|Buscar materiais com IA', `menu: ${items}`);
  await shot('g01-menu-materiais');
  await evaluate(`document.activeElement.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true })); return true`);
  await wait(100);
  assert(await evaluate(`return !document.querySelector('.menu')`), 'menu não fechou com Esc');

  // Painéis recolhem, o centro cresce e a escolha persiste.
  const before = await evaluate(`return document.querySelector('.lesson-center').getBoundingClientRect().width`);
  await evaluate(`document.querySelector('.lesson-left .panel-head .panel-toggle').click(); document.querySelector('.lesson-right .tabs .panel-toggle').click(); return true`);
  await wait(200);
  const after = await evaluate(`return document.querySelector('.lesson-center').getBoundingClientRect().width`);
  assert(after > before + 400, `painéis não recolheram: ${before} -> ${after}`);
  await shot('g02-paineis-recolhidos');
  await wait(300);
  await relaunch();
  await nav('lesson');
  await wait(400);
  assert(await evaluate(`return document.querySelector('.lesson').classList.contains('left-closed') && document.querySelector('.lesson').classList.contains('right-closed')`), 'painéis recolhidos não persistiram');
  await evaluate(`document.querySelector('.lesson-left .panel-rail .panel-toggle').click(); document.querySelector('.lesson-right .panel-rail .panel-toggle').click(); return true`);

  // Trem: sai da estação 1, chega à 2 e ela acende em até 900 ms.
  const result = `, kind: 'quiz', result: { percent: 100, correct: 7, total: 7, review: [] }`;
  await nav('result', result);
  await wait(250);
  const mid = await evaluate(`const t = document.querySelector('.train'); return { tr: getComputedStyle(t).transform, lit: !!document.querySelector('.stop.lit') }`);
  await shot('g03-trem-andando');
  assert(!mid.lit, 'estação acendeu antes do trem chegar');
  await wait(650);
  const end = await evaluate(`const li = document.querySelector('.stop.lit'); return { lit: li ? [...li.parentNode.children].indexOf(li) : -1 }`);
  assert(end.lit === 1, `próxima estação não acendeu em 900 ms: ${JSON.stringify(end)}`);
  await shot('g04-trem-chegou');

  // Pular: uma tecla leva ao fim na hora.
  await evaluate(`const t = window.__trilho; const b = t.state.data.boards[0]; t.go('result', { boardId: b.id, lessonId: b.lessons[1].id, kind: 'quiz', result: { percent: 100, correct: 7, total: 7, review: [] } }); return true`);
  await wait(60);
  await evaluate(`document.dispatchEvent(new KeyboardEvent('keydown', { key: ' ' })); return true`);
  await wait(60);
  assert(await evaluate(`return !!document.querySelector('.stop.lit')`), 'pular não levou ao fim');

  // Movimento reduzido: chega direto, sem deslocamento.
  await send('Emulation.setEmulatedMedia', { features: [{ name: 'prefers-reduced-motion', value: 'reduce' }] });
  await evaluate(`const t = window.__trilho; const b = t.state.data.boards[0]; t.go('result', { boardId: b.id, lessonId: b.lessons[2].id, kind: 'quiz', result: { percent: 100, correct: 7, total: 7, review: [] } }); return true`);
  await wait(120);
  const reduced = await evaluate(`return { lit: !!document.querySelector('.stop.lit'), anims: document.getAnimations().filter((a) => a.playState === 'running').length }`);
  assert(reduced.lit && reduced.anims === 0, `movimento reduzido não respeitado: ${JSON.stringify(reduced)}`);
  await send('Emulation.setEmulatedMedia', { features: [] });
}
