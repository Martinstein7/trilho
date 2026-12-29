// Bandeja (com TRILHO_CLOSE_QUITS=0): o X esconde a janela sem perder a anotação; o aviso da
// primeira vez fica marcado; Ajustes tem lembrete e bandeja; "Sair do Trilho" fecha de verdade.
const assert = (ok, msg) => { if (!ok) throw new Error(msg); };

export default async function ({ evaluate, wait, shot, clickText, closeWindow, waitExit, openAgain }) {
  await wait(800);
  const ids = await evaluate(`const b = window.__trilho.state.data.boards[0]; return { b: b.id, l: b.lessons[0].id }`);

  // Anotação digitada e, sem sair do campo, clica no X.
  await evaluate(`window.__trilho.go('lesson', { boardId: '${ids.b}', lessonId: '${ids.l}' }); return true`);
  await wait(500);
  await evaluate(`const n = document.querySelector('.notes'); n.focus(); n.value = 'anotação antes da bandeja'; n.dispatchEvent(new Event('input')); return true`);
  const exited = await closeWindow(2500);
  assert(!exited, 'o X fechou o app em vez de mandar para a bandeja');
  const st = await evaluate(`return { hidden: document.visibilityState, seen: window.__trilho.state.data.settings.trayNoticeSeen }`);
  assert(st.hidden === 'hidden', `janela deveria estar escondida: ${st.hidden}`);
  const saved = await evaluate(`return window.trilho.loadData().then((d) => ({ note: d.boards[0].lessons[0].notes, seen: d.settings.trayNoticeSeen }))`);
  assert(saved.note === 'anotação antes da bandeja', `anotação não foi gravada ao esconder: ${saved.note}`);
  assert(saved.seen === true, 'aviso da primeira vez não ficou marcado');

  // Abrir o Trilho de novo traz a janela de volta.
  await openAgain();
  const back = await evaluate(`return document.visibilityState`);
  assert(back === 'visible', `abrir de novo não mostrou a janela: ${back}`);

  // Ajustes: lembrete ligado às 19:00 e bandeja ligada por padrão.
  await evaluate(`window.__trilho.go('settings'); return true`);
  await wait(400);
  const s = await evaluate(`const sec = document.getElementById('tray'); return { boxes: [...sec.querySelectorAll('input[type=checkbox]')].map((b) => b.checked), time: sec.querySelector('input[type=time]').value, text: sec.textContent }`);
  assert(s.boxes[0] === true && s.boxes[1] === true, `padrões: ${JSON.stringify(s.boxes)}`);
  assert(s.time === '19:00', `horário: ${s.time}`);
  // Horário novo vale e libera o lembrete de hoje.
  await evaluate(`const t = document.querySelector('#tray input[type=time]'); t.value = '07:30'; t.dispatchEvent(new Event('change')); return true`);
  await wait(200);
  const after = await evaluate(`return window.trilho.loadData().then((d) => d.settings.reminderTime)`);
  assert(after === '07:30', `horário não gravou: ${after}`);
  await evaluate(`document.getElementById('tray').scrollIntoView(); return true`);
  await shot('b01-ajustes');

  // Sair do Trilho fecha de verdade.
  await clickText('Sair do Trilho', '#tray button');
  assert(await waitExit(6000), '"Sair do Trilho" não fechou o app');
}
