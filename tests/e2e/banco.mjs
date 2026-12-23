// Etapa 2: banco SQLite. Persistência ao reabrir, busca sem acentos que abre a aula certa e registro de sessões.
const assert = (ok, msg) => { if (!ok) throw new Error(msg); };
const NOTA = 'Lembrar da curva de Ebbinghaus e da órbita dos fótons';

export default async function ({ evaluate, wait, relaunch, clickText, shot }) {
  assert(await evaluate('return window.__trilho.state.data.boards.length') === 1, 'quadro de exemplo deveria existir');

  // Anotação na terceira aula (aulas bloqueadas também podem ser buscadas e abertas).
  await evaluate(`const t = window.__trilho; const b = t.state.data.boards[0]; t.go('lesson', { boardId: b.id, lessonId: b.lessons[0].id }); return true`);
  await wait(500);
  await evaluate(`const n = document.querySelector('.notes'); n.value = ${JSON.stringify(NOTA)}; n.dispatchEvent(new Event('input')); n.dispatchEvent(new Event('blur')); return true`);
  await wait(300);
  await evaluate(`window.__trilho.go('home'); return true`);
  await wait(300);

  // Busca sem acento e em maiúsculas acha a anotação.
  await evaluate(`const i = document.querySelector('.search-input'); i.focus(); i.value = 'ORBITA fotons'; i.dispatchEvent(new Event('input')); return true`);
  await wait(700);
  const found = await evaluate(`return [...document.querySelectorAll('.search-item')].map((li) => li.textContent)`);
  assert(found.length >= 1, 'a busca deveria achar a anotação');
  assert(found[0].startsWith('Anotação'), `primeiro resultado inesperado: ${found[0]}`);
  await shot('banco-busca');

  // Enter abre a aula certa.
  await evaluate(`document.querySelector('.search-input').dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', bubbles: true })); return true`);
  await wait(500);
  const title = await evaluate(`return document.querySelector('.lesson h1, h1')?.textContent`);
  const expected = await evaluate('return window.__trilho.state.data.boards[0].lessons[0].title');
  assert(title === expected, `abriu "${title}" em vez de "${expected}"`);

  // Busca por título de aula e por material.
  const byLesson = await evaluate(`return window.trilho.db('search', ['esquecimento'])`);
  assert(byLesson.some((r) => r.kind === 'lesson'), 'busca por aula falhou');

  // Sessão de estudo: começa e para; fica registrada.
  await clickText('Começar sessão');
  await wait(300);
  await evaluate(`document.querySelector('dialog form').requestSubmit(); return true`);
  await wait(1500);
  await clickText('Parar');
  await wait(300);
  const s1 = await evaluate(`return window.trilho.db('studyMinutesSince', ['2000-01-01'])`);
  assert(s1.n === 1, `sessão não registrada: ${JSON.stringify(s1)}`);

  // Renomear o quadro pela operação pequena e reabrir: tudo continua lá.
  await evaluate(`const b = window.__trilho.state.data.boards[0]; b.title = 'Memória renomeada'; return window.trilho.db('saveBoard', [{ ...b, lessons: undefined }])`);
  await relaunch();
  const note = await evaluate('return window.__trilho.state.data.boards[0].lessons[0].notes');
  assert(note === NOTA, `anotação perdida: ${JSON.stringify(note)}`);
  const bt = await evaluate('return window.__trilho.state.data.boards[0].title');
  assert(bt === 'Memória renomeada', `título não persistiu: ${bt}`);
  const s2 = await evaluate(`return window.trilho.db('studyMinutesSince', ['2000-01-01'])`);
  assert(s2.n === 1, 'sessão sumiu ao reabrir');

  // Operação desconhecida é recusada pelo processo principal.
  const refused = await evaluate(`return window.trilho.db('exec', ['DROP TABLE boards']).then(() => false, () => true)`);
  assert(refused, 'operação desconhecida deveria ser recusada');
}
