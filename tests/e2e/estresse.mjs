// Etapa 5: teste de estresse. Temas claro e escuro em 960×640 e 1920×1080, com 12 quadros,
// um quadro de 30 aulas, títulos de 120 caracteres, aula sem materiais, anotação de 50 mil caracteres e 0 quadros.
// A pasta de dados já vem com o JSON de estresse (importado na primeira abertura).
const assert = (ok, msg) => { if (!ok) throw new Error(msg); };

// Procura o que vaza da tela: página com rolagem lateral e elementos que passam da borda
// sem estar dentro de algo que role ou corte de propósito.
const OVERFLOW = `
  const view = document.getElementById('view');
  const W = innerWidth;
  const problems = [];
  if (view.scrollWidth > view.clientWidth + 1) problems.push('a página rola para o lado: ' + view.scrollWidth + ' > ' + view.clientWidth);
  for (const p of document.querySelectorAll('.lesson-left, .lesson-right')) if (p.scrollWidth > p.clientWidth + 1) problems.push('painel com rolagem lateral: ' + p.className);
  if (document.querySelector('.topbar').scrollWidth > document.querySelector('.topbar').clientWidth + 1) problems.push('barra superior estoura');
  const clipped = (el) => {
    for (let p = el.parentElement; p && p !== document.body; p = p.parentElement) {
      const cs = getComputedStyle(p);
      if (/(auto|scroll|hidden|clip)/.test(cs.overflowX)) return true;
    }
    return false;
  };
  for (const el of document.querySelectorAll('button, h1, h2, p, a, input, textarea, .tag, .eyebrow, li')) {
    const r = el.getBoundingClientRect();
    if (!r.width || getComputedStyle(el).visibility === 'hidden') continue;
    if ((r.right > W + 1 || r.left < -1) && !clipped(el)) problems.push((el.className || el.tagName) + ' sai da tela (' + Math.round(r.left) + '..' + Math.round(r.right) + ')');
  }
  // Botões lado a lado não podem se sobrepor.
  for (const row of document.querySelectorAll('.row, .lesson-title-row, .panel-head, .hero-actions, .nav')) {
    const kids = [...row.children].filter((k) => k.getBoundingClientRect().width);
    for (let i = 1; i < kids.length; i++) {
      const a = kids[i - 1].getBoundingClientRect(), b = kids[i].getBoundingClientRect();
      if (a.top < b.bottom - 2 && b.top < a.bottom - 2 && a.right > b.left + 1 && b.left >= a.left) problems.push('sobreposição em ' + (row.className || row.tagName) + ': ' + (kids[i - 1].textContent || '').slice(0, 20) + ' / ' + (kids[i].textContent || '').slice(0, 20));
    }
  }
  return problems.slice(0, 8);
`;

export default async function ({ evaluate, wait, shot, setSize }) {
  await wait(800);
  const counts = await evaluate(`const d = window.__trilho.state.data; return { boards: d.boards.length, max: Math.max(...d.boards.map((b) => b.lessons.length)), note: d.boards[0].lessons[7].notes.length }`);
  assert(counts.boards === 12 && counts.max === 30 && counts.note === 50000, `dados de estresse: ${JSON.stringify(counts)}`);

  const ids = await evaluate(`const b = window.__trilho.state.data.boards[0]; return { b: b.id, cur: b.lessons[7].id, first: b.lessons[0].id, small: window.__trilho.state.data.boards[9].id }`);
  const screens = [
    ['inicio', `t.go('home')`],
    ['quadro-30-aulas', `t.go('board', { boardId: '${ids.b}' })`],
    ['aula-sem-materiais-nota-50k', `t.go('lesson', { boardId: '${ids.b}', lessonId: '${ids.cur}' })`],
    ['aula-materiais-longos', `t.go('lesson', { boardId: '${ids.b}', lessonId: '${ids.first}' })`],
    ['fechamento', `t.go('closing', { boardId: '${ids.b}', lessonId: '${ids.cur}' })`],
    ['resultado', `t.go('result', { boardId: '${ids.b}', lessonId: '${ids.cur}', kind: 'quiz', result: { percent: 40, correct: 3, total: 7, review: [] } })`],
    ['revisao-vazia', `t.go('review')`],
    ['ajustes', `t.go('settings')`],
  ];
  const failures = [];
  for (const [w, hgt] of [[960, 640], [1920, 1080]]) {
    await setSize(w, hgt);
    for (const theme of ['light', 'dark']) {
      await evaluate(`document.documentElement.dataset.theme = '${theme}'; return true`);
      for (const [name, js] of screens) {
        const t0 = Date.now();
        await evaluate(`const t = window.__trilho; ${js}; return true`);
        await wait(name.startsWith('resultado') ? 300 : 450);
        const problems = await evaluate(OVERFLOW);
        await shot(`e-${w}-${theme}-${name}`);
        if (problems.length) failures.push(`${w}×${hgt} ${theme} ${name}: ${problems.join(' | ')}`);
        if (name === 'inicio') {
          const seen = await evaluate(`const n = document.querySelector('.stop.next').getBoundingClientRect(); const s = document.querySelector('.map-scroll').getBoundingClientRect(); const l = document.querySelector('.map-label').getBoundingClientRect(); return n.left >= l.right - 1 && n.right <= s.right + 1`);
          if (!seen) failures.push(` : a próxima parada não aparece no mapa`);
        }
        if (name.includes('50k')) {
          const ms = Date.now() - t0;
          const len = await evaluate(`return document.querySelector('.notes').value.length`);
          assert(len === 50000, `anotação de 50 mil caracteres cortada: ${len}`);
          if (ms > 2500) failures.push(`aula com anotação enorme demorou ${ms} ms para abrir`);
        }
      }
    }
  }

  // Digitar na anotação enorme continua leve e salva.
  await evaluate(`const t = window.__trilho; t.go('lesson', { boardId: '${ids.b}', lessonId: '${ids.cur}' }); return true`);
  await wait(400);
  const typing = await evaluate(`const n = document.querySelector('.notes'); const t0 = performance.now(); for (let i = 0; i < 50; i++) { n.value += 'x'; n.dispatchEvent(new Event('input')); } n.dispatchEvent(new Event('blur')); return performance.now() - t0`);
  if (typing > 500) failures.push(`digitar na anotação enorme levou ${Math.round(typing)} ms para 50 teclas`);

  // Zero quadros: apaga tudo e recarrega.
  await evaluate(`return Promise.all(window.__trilho.state.data.boards.map((b) => window.trilho.db('deleteBoard', [b.id])))`);
  await evaluate(`location.reload(); return true`);
  await wait(1500);
  for (const [w, hgt] of [[960, 640], [1920, 1080]]) {
    await setSize(w, hgt);
    for (const theme of ['light', 'dark']) {
      await evaluate(`document.documentElement.dataset.theme = '${theme}'; window.__trilho.go('home'); return true`);
      await wait(400);
      const r = await evaluate(`return { boards: window.__trilho.state.data.boards.length, h1: document.querySelector('.hero h1')?.textContent, empty: !document.querySelector('.map') && document.querySelectorAll('button').length > 0 }`);
      assert(r.boards === 0 && r.empty && /primeiro quadro/.test(r.h1 || ''), `tela sem quadros: ${JSON.stringify(r)}`);
      const problems = await evaluate(OVERFLOW);
      await shot(`e-${w}-${theme}-zero-quadros`);
      if (problems.length) failures.push(`${w}×${hgt} ${theme} zero quadros: ${problems.join(' | ')}`);
    }
  }
  assert(!failures.length, `\n${failures.join('\n')}`);
}
