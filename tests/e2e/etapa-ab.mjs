// Etapas (a) e (b): quadros, aulas, sessão e anotações com o quadro de exemplo.
const assert = (ok, msg) => { if (!ok) throw new Error(msg); };

export default async function ({ evaluate, shot, wait, click, clickText }) {
  // Início com o quadro de exemplo
  const home = await evaluate(`return { hero: document.querySelector('.hero h1')?.textContent, lines: document.querySelectorAll('.line-card').length, stops: document.querySelectorAll('.strip .stop').length }`);
  assert(home.hero === 'A curva do esquecimento', `próxima parada errada: ${home.hero}`);
  assert(home.lines === 1 && home.stops === 5, 'linha de exemplo ausente');
  await shot('01-inicio');

  // Quadro
  await click('.line-title');
  await wait(300);
  const board = await evaluate(`return [...document.querySelectorAll('.vstop')].map(e => e.className)`);
  assert(board[0].includes('next') && board[1].includes('locked'), `estados errados: ${board}`);
  await shot('02-quadro');

  // Aula
  await clickText('Continuar');
  await wait(400);
  const lesson = await evaluate(`return { title: document.querySelector('.lesson-title-row h1')?.textContent, md: !!document.querySelector('.content-pane .md h2'), mats: document.querySelectorAll('.material').length, starter: document.querySelector('.starter-flag')?.textContent }`);
  assert(lesson.title === 'A curva do esquecimento' && lesson.md, 'conteúdo não apareceu');
  assert(lesson.mats === 2 && lesson.starter === 'Comece por aqui', 'materiais errados');
  await shot('03-aula');

  // Anotações salvam sozinhas
  await evaluate(`const t = document.querySelector('.notes'); t.value = 'Curva cai rápido no início.'; t.dispatchEvent(new Event('input')); return true`);
  await wait(1200);
  const saved = await evaluate(`return { status: document.querySelector('.saved').textContent, notes: window.__trilho.state.data.boards[0].lessons[0].notes }`);
  assert(saved.status === 'Salvo' && saved.notes === 'Curva cai rápido no início.', `anotação não salvou: ${JSON.stringify(saved)}`);

  // Sessão Pomodoro: o timer não pode recriar a tela da aula
  await evaluate(`document.querySelector('.lesson').__marca = 'mesma'; document.querySelector('.notes').__marca = 'mesma'; return true`);
  await clickText('Começar sessão');
  await wait(300);
  await evaluate(`const f = document.querySelector('dialog form'); const n = f.querySelectorAll('input[type=number]'); n[0].value = 1; n[1].value = 1; n[2].value = 2; f.requestSubmit(); return true`);
  await wait(2500);
  const s = await evaluate(`return { bar: !document.getElementById('sessionbar').hidden, clock: document.querySelector('.sessionbar .clock').textContent, phase: document.querySelector('.sessionbar .phase').textContent, same: document.querySelector('.lesson').__marca === 'mesma' && document.querySelector('.notes').__marca === 'mesma' }`);
  assert(s.bar && /^00:5\d$/.test(s.clock), `timer não correu: ${JSON.stringify(s)}`);
  assert(s.same, 'o timer recriou a tela da aula');
  assert(s.phase.startsWith('Foco, ciclo 1 de 2'), `fase errada: ${s.phase}`);
  await shot('04-sessao');

  // Abrir material dentro do app (webview)
  await click('.material.starter .material-open');
  await wait(2500);
  const viewer = await evaluate(`return { wv: !!document.querySelector('.viewer-pane webview'), title: document.querySelector('.viewer-title')?.textContent }`);
  assert(viewer.wv, 'material não abriu na webview');
  await shot('05-material');
  await clickText('Voltar ao conteúdo');

  // 80/20 com Tenho 10 minutos
  await clickText('Parar');
  await click('#brand');
  await wait(300);
  await clickText('Tenho 10 minutos');
  await wait(1500);
  const pareto = await evaluate(`return { pareto: document.querySelector('.lesson').classList.contains('pareto'), clock: document.querySelector('.sessionbar .clock').textContent, hiddenFull: getComputedStyle(document.querySelector('.full-only')).display }`);
  assert(pareto.pareto && pareto.clock.startsWith('09:') && pareto.hiddenFull === 'none', `80/20 errado: ${JSON.stringify(pareto)}`);
  await shot('06-8020');
  await clickText('Parar');

  // Ajustes e tema escuro
  await evaluate(`window.__trilho.go('settings'); return true`);
  await wait(400);
  await clickText('Escuro', '.seg');
  await shot('07-ajustes-escuro');
  await click('#brand');
  await wait(300);
  await shot('08-inicio-escuro');
  await clickText('Claro', '.seg').catch(() => {});
}
