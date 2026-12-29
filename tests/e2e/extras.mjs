// Vídeo do YouTube embutido, PDF do usuário dentro do app e tema claro.
const assert = (ok, msg) => { if (!ok) throw new Error(msg); };

export default async function ({ evaluate, shot, wait }) {
  await evaluate(`
    const s = window.__trilho.state.data; s.settings.theme = 'light'; document.documentElement.dataset.theme = 'light';
    const l = s.boards[0].lessons[0];
    l.materials.push({ id: 'm_video', type: 'video', title: 'Vídeo de teste', url: 'https://www.youtube.com/watch?v=dQw4w9WgXcQ', text: '', file: '', note: '', starter: false, reason: '', source: 'user' });
    l.materials.push({ id: 'm_pdf', type: 'pdf', title: 'PDF de teste', url: '', text: '', file: 'teste.pdf', note: '', starter: false, reason: '', source: 'user' });
    window.__trilho.go('home'); return true`);
  await wait(400);
  await shot('x01-inicio-claro');
  await evaluate(`const b = window.__trilho.state.data.boards[0]; window.__trilho.go('lesson', { boardId: b.id, lessonId: b.lessons[0].id }); return true`);
  await wait(400);
  await shot('x02-aula-clara');

  await evaluate(`[...document.querySelectorAll('.material-open')].find(b => b.textContent.includes('Vídeo de teste')).click(); return true`);
  await wait(5000);
  const v = await evaluate(`const f = document.querySelector('iframe.video'); return { src: f?.src, origin: location.origin }`);
  assert(v.src?.startsWith('https://www.youtube-nocookie.com/embed/dQw4w9WgXcQ') && v.origin.startsWith('http://localhost:'), `vídeo não embutido: ${JSON.stringify(v)}`);
  await shot('x03-video');

  await evaluate(`document.querySelector('.viewer-bar .btn').click(); [...document.querySelectorAll('.material-open')].find(b => b.textContent.includes('PDF de teste')).click(); return true`);
  // PDF do aluno abre no visualizador próprio (com grifos); o padrão do Chromium fica a um clique.
  let pages = 0;
  for (let i = 0; i < 40 && !pages; i++) { await wait(150); pages = await evaluate(`return document.querySelectorAll('.viewer-pane .pdf-page canvas[width]').length`); }
  assert(pages >= 1, 'o visualizador de PDF não desenhou a página');
  await shot('x04-pdf-grifos');
  await evaluate(`[...document.querySelectorAll('.viewer-bar button')].find((b) => b.textContent.includes('Visualizador padrão')).click(); return true`);
  await wait(3000);
  const p = await evaluate(`const w = document.querySelector('.viewer-pane webview'); return { src: w?.getAttribute('src'), url: w?.getURL?.() }`);
  assert(p.src?.includes('/arquivos/teste.pdf'), `PDF não abriu: ${JSON.stringify(p)}`);
  await shot('x04-pdf');
}
