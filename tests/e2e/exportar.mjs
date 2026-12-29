// Exportar anotações: sem anotações avisa; com anotações e um cartão próprio gera Markdown e PDF.
import fs from 'node:fs';
import path from 'node:path';

const assert = (ok, msg) => { if (!ok) throw new Error(msg); };

export default async function ({ evaluate, wait, shot, clickText, dir }) {
  await wait(800);
  const out = path.join(dir, 'exportados');
  const ids = await evaluate(`const b = window.__trilho.state.data.boards[0]; return { b: b.id, l: b.lessons[0].id, l3: b.lessons[2].id, title: b.title }`);
  const openBoard = async () => { await evaluate(`window.__trilho.go('board', { boardId: '${ids.b}' }); return true`); await wait(500); };
  const exportAs = async (label) => {
    await clickText('Exportar anotações', '.board-head button');
    await wait(200);
    await clickText(label, 'dialog[open] .seg');
    await shot(`e-dialogo-${label}`);
    await evaluate(`document.querySelector('dialog[open] form').requestSubmit(); return true`);
  };

  // Sem anotações: aviso e nada gravado.
  await openBoard();
  await exportAs('Markdown');
  await wait(400);
  const t = await evaluate(`return document.getElementById('toast').textContent`);
  assert(/ainda não tem anotações/.test(t), `aviso: ${t}`);
  assert(!fs.existsSync(out) || fs.readdirSync(out).length === 0, 'não deveria gravar nada');
  await clickText('Cancelar', 'dialog[open] button');

  // Anotações em duas aulas (pela tela, para passar pela gravação de verdade) e um cartão próprio.
  for (const [l, text] of [[ids.l, '# Resumo\n\nA curva cai **rápido** no começo.'], [ids.l3, 'Revisar em intervalos crescentes.']]) {
    await evaluate(`window.__trilho.go('lesson', { boardId: '${ids.b}', lessonId: '${l}' }); return true`);
    await wait(500);
    await evaluate(`const n = document.querySelector('.notes'); n.value = ${JSON.stringify(text)}; n.dispatchEvent(new Event('input')); n.dispatchEvent(new Event('blur')); return true`);
  }
  await evaluate(`
    const { state } = window.__trilho;
    const b = state.data.boards[0];
    return true`);
  await evaluate(`window.__trilho.go('lesson', { boardId: '${ids.b}', lessonId: '${ids.l}' }); return true`);
  await wait(500);
  await evaluate(`document.querySelectorAll('.tab')[2].click(); return true`);
  await clickText('Novo cartão', '.cards-panel button');
  await wait(200);
  await evaluate(`const [f, b] = document.querySelectorAll('dialog[open] textarea'); f.value = 'Pergunta minha'; b.value = 'Resposta minha'; document.querySelector('dialog[open] form').requestSubmit(); return true`);
  await wait(300);

  await openBoard();
  await exportAs('Markdown');
  let files = [];
  for (let i = 0; i < 30 && !files.some((f) => f.endsWith('.md')); i++) { await wait(150); files = fs.existsSync(out) ? fs.readdirSync(out) : []; }
  const mdFile = files.find((f) => f.endsWith('.md'));
  assert(mdFile && /^anotacoes-.+-\d{4}-\d{2}-\d{2}\.md$/.test(mdFile), `arquivo: ${files}`);
  const md = fs.readFileSync(path.join(out, mdFile), 'utf8');
  assert(md.startsWith(`# ${ids.title}`), 'título do quadro');
  assert(md.includes('## 1. ') && md.includes('## 3. ') && !md.includes('## 2. '), 'só as aulas com anotação, na ordem');
  assert(md.includes('A curva cai **rápido**') && md.includes('**Pontos essenciais**'), 'anotação e pontos');
  assert(md.includes('- **Pergunta minha**: Resposta minha'), 'cartão próprio');
  const toastText = await evaluate(`return document.getElementById('toast').textContent`);
  assert(toastText.includes(mdFile) && toastText.includes('Abrir pasta'), `aviso: ${toastText}`);

  await exportAs('PDF');
  let pdf = null;
  for (let i = 0; i < 60 && !pdf; i++) { await wait(200); pdf = (fs.existsSync(out) ? fs.readdirSync(out) : []).find((f) => f.endsWith('.pdf')); }
  assert(pdf, 'PDF não foi gerado');
  await wait(300);
  const bytes = fs.readFileSync(path.join(out, pdf));
  assert(bytes.subarray(0, 5).toString() === '%PDF-' && bytes.length > 3000, `PDF inválido (${bytes.length} bytes)`);
  fs.copyFileSync(path.join(out, pdf), path.join(dir, 'shots', 'e-exportado.pdf'));
}
