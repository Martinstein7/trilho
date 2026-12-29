// Atalhos de teclado com teclas de verdade: ajuda (?), navegação (Ctrl+1 a 4), aula,
// fechamento, cartões e quiz.
const assert = (ok, msg) => { if (!ok) throw new Error(msg); };

export default async function ({ evaluate, wait, shot, press }) {
  await wait(800);
  await evaluate(`return window.trilho.setKey('AIzaFAKEKEY_atalhos_1234567')`);
  const view = () => evaluate(`return document.querySelector('[aria-current=page]')?.textContent || ''`);
  const dialogText = () => evaluate(`return document.querySelector('dialog[open]')?.textContent || ''`);

  // Ajuda e navegação.
  await press('?');
  const help = await dialogText();
  assert(help.includes('Atalhos de teclado') && help.includes('Revisão'), `ajuda: ${help.slice(0, 80)}`);
  await shot('k01-ajuda');
  await press('Escape');
  assert(!(await dialogText()), 'Esc deveria fechar a ajuda');
  await press('2', { ctrl: true });
  await wait(300);
  assert((await view()).startsWith('Revisão'), `Ctrl+2: ${await view()}`);
  await press('3', { ctrl: true });
  await wait(300);
  assert((await view()).startsWith('Progresso'), `Ctrl+3: ${await view()}`);
  await press('1', { ctrl: true });
  await wait(300);
  assert((await view()).startsWith('Início'), `Ctrl+1: ${await view()}`);

  // Aula.
  const ids = await evaluate(`const b = window.__trilho.state.data.boards[0]; return { b: b.id, l: b.lessons[0].id }`);
  await evaluate(`window.__trilho.go('lesson', { boardId: '${ids.b}', lessonId: '${ids.l}' }); return true`);
  await wait(700);
  const station = () => evaluate(`return document.querySelector('.lesson-crumbs .muted').textContent`);
  const focused = () => evaluate(`return document.activeElement.className`);
  await press('n');
  assert((await focused()).includes('notes'), `N: foco em ${await focused()}`);
  await press('x');
  assert(await evaluate(`return document.querySelector('.notes').value.endsWith('x')`), 'digitar nas anotações não deveria disparar atalhos');
  await press('Escape');
  assert(!(await focused()).includes('notes'), 'Esc deveria sair do campo');
  await press('d');
  assert((await focused()).includes('chat-input'), `D: foco em ${await focused()}`);
  await press('Escape');
  await press(']');
  assert(await evaluate(`return document.querySelector('.lesson').classList.contains('right-closed')`), '] deveria recolher as anotações');
  await press(']');
  assert(await evaluate(`return !document.querySelector('.lesson').classList.contains('right-closed')`), '] deveria mostrar as anotações');
  await press('?');
  const lessonHelp = await dialogText();
  assert(lessonHelp.includes('Aula') && lessonHelp.includes('Próxima aula'), 'ajuda da aula');
  await shot('k02-ajuda-aula');
  await press('Escape');
  await press('ArrowRight', { alt: true });
  await wait(500);
  assert((await station()).startsWith('Estação 2'), `Alt+→: ${await station()}`);
  await press('ArrowLeft', { alt: true });
  await wait(500);
  assert((await station()).startsWith('Estação 1'), `Alt+←: ${await station()}`);

  // Fechamento: F abre, 3 vai para os cartões.
  await press('f');
  await wait(500);
  assert(await evaluate(`return !!document.querySelector('.close-options')`), 'F deveria abrir o fechamento');
  await shot('k03-fechamento');
  await press('3');
  let card = '';
  for (let i = 0; i < 30 && !card; i++) { await wait(150); card = await evaluate(`return document.querySelector('.trainer-count')?.textContent || ''`); }
  assert(card.startsWith('Cartão 1'), `cartões: ${card}`);
  await press(' ');
  assert(await evaluate(`return !document.querySelector('.card-back').hidden`), 'espaço deveria virar o cartão');
  await press('2');
  card = await evaluate(`return document.querySelector('.trainer-count')?.textContent || document.querySelector('h1').textContent`);
  assert(/Cartão 2|Cartões agendados/.test(card), `depois de avaliar: ${card}`);

  // Quiz: Esc volta para a aula, F de novo, 1 abre as perguntas, B escolhe, Enter avança.
  await evaluate(`window.__trilho.go('closing', { boardId: '${ids.b}', lessonId: '${ids.l}' }); return true`);
  await wait(400);
  await press('Escape');
  await wait(400);
  assert(await evaluate(`return !!document.querySelector('.lesson')`), 'Esc no fechamento deveria voltar para a aula');
  await press('f');
  await wait(400);
  await press('1');
  let q = '';
  for (let i = 0; i < 40 && !q; i++) { await wait(150); q = await evaluate(`return document.querySelector('.closing .eyebrow')?.textContent.startsWith('Pergunta') ? document.querySelector('.closing .eyebrow').textContent : ''`); }
  assert(q.startsWith('Pergunta 1'), `quiz: ${q}`);
  await press('b');
  assert(await evaluate(`return document.querySelectorAll('.option.right, .option.wrong').length >= 1`), 'B deveria responder');
  await shot('k04-quiz');
  await press('Enter');
  await wait(200);
  q = await evaluate(`return document.querySelector('.closing .eyebrow').textContent`);
  assert(q.startsWith('Pergunta 2'), `Enter: ${q}`);
}
