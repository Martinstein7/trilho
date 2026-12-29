// Etapa 3: a IA usa os materiais do aluno. Aviso do primeiro arquivo, leitura de PDF (com e sem texto),
// "Não enviar para a IA", o que realmente vai no pedido e o aviso de material cortado.
// Rodar com TRILHO_FAKE_AI=1; a pasta "arquivos" já tem apostila.pdf (com texto) e escaneado.pdf (sem texto).
const assert = (ok, msg) => { if (!ok) throw new Error(msg); };

export default async function ({ evaluate, wait, clickText, shot, relaunch }) {
  await evaluate(`return window.trilho.setKey('chave-falsa-de-teste-123456')`);
  await clickText('Continuar');
  await wait(500);
  const lessonId = await evaluate(`return document.querySelector('.notes') && window.__trilho.state.data.boards[0].lessons[0].id`);

  // Texto colado: na primeira vez aparece o aviso do Gemini.
  await clickText('Adicionar', '.panel-head button');
  await clickText('Adicionar link, vídeo, PDF ou texto', '.menu button');
  await wait(200);
  await clickText('Texto', 'dialog button');
  await evaluate(`const d = document.querySelector('dialog'); d.querySelector('textarea').value = 'Meu resumo: a curva cai rápido nas primeiras horas.'; d.querySelectorAll('input[type=text]')[0].value = 'Resumo da aula'; d.querySelector('form').requestSubmit(); return true`);
  await wait(300);
  const notice = await evaluate(`return [...document.querySelectorAll('dialog h2')].map((x) => x.textContent)`);
  assert(notice.includes('Este conteúdo vai para o Gemini'), `aviso não apareceu: ${notice}`);
  await shot('m01-aviso-gemini');
  await clickText('Entendi, pode enviar', 'dialog button');
  await wait(800);

  // PDFs: um com texto e um escaneado, como o app grava depois de escolher o arquivo.
  await evaluate(`const t = window.__trilho; const l = t.state.data.boards[0].lessons[0];
    l.materials.push({ id: 'm_apostila', type: 'pdf', title: 'Apostila', url: '', text: '', file: 'apostila.pdf', note: '', starter: false, reason: '', source: 'user', noAi: false });
    l.materials.push({ id: 'm_scan', type: 'pdf', title: 'Escaneado', url: '', text: '', file: 'escaneado.pdf', note: '', starter: false, reason: '', source: 'user', noAi: false });
    l.materials.push({ id: 'm_privado', type: 'text', title: 'Diário privado', url: '', text: 'senha 1234', file: '', note: '', starter: false, reason: '', source: 'user', noAi: true });
    return window.trilho.db('setMaterials', [l.id, l.materials])`);
  await evaluate(`window.__trilho.go('lesson', { boardId: window.__trilho.state.data.boards[0].id, lessonId: ${JSON.stringify(lessonId)} }); return true`);
  let states;
  for (let i = 0; i < 40; i++) {
    await wait(150);
    states = await evaluate(`return Object.fromEntries([...document.querySelectorAll('.material')].map((li) => [li.querySelector('.material-title')?.textContent, li.querySelector('.material-ai')?.textContent]))`);
    if (states.Apostila === 'A IA leu tudo' && states.Escaneado) break;
  }
  assert(states['Resumo da aula'] === 'A IA leu tudo', `texto: ${JSON.stringify(states)}`);
  assert(states.Apostila === 'A IA leu tudo', `PDF com texto: ${JSON.stringify(states)}`);
  assert(states.Escaneado === 'A IA lê o PDF como imagem ao criar a aula', `PDF escaneado: ${JSON.stringify(states)}`);
  assert(states['Diário privado'] === 'Não vai para a IA', `privado: ${JSON.stringify(states)}`);
  assert(Object.entries(states).some(([k, v]) => k !== 'Resumo da aula' && v === 'A IA vê só o título'), `links deveriam ser só título: ${JSON.stringify(states)}`);
  await shot('m02-acesso-materiais');

  // O texto do PDF entra na busca.
  const hits = await evaluate(`return window.trilho.db('search', ['glicose'])`);
  assert(hits.some((r) => r.refId === 'm_apostila'), 'texto do PDF não entrou na busca');

  // O chat recebe os materiais permitidos; no modo econômico, o PDF escaneado não vai anexado em cada pergunta. Nunca o privado.
  const ask = async (q) => {
    await clickText('Dúvidas', 'button');
    await evaluate(`const i = document.querySelector('.chat-input'); i.value = ${JSON.stringify(q)}; document.querySelector('.chat-form').requestSubmit(); return true`);
    for (let i = 0; i < 30; i++) {
      await wait(150);
      const last = await evaluate(`const m = [...document.querySelectorAll('.msg.model')]; return m.length ? m[m.length - 1].textContent : ''`);
      if (last.includes(q)) return last;
    }
    throw new Error('chat sem resposta');
  };
  const a1 = await ask('O que diz a apostila?');
  assert(a1.includes('Resumo da aula') && a1.includes('Apostila') && a1.includes('Escaneado'), `materiais não chegaram: ${a1}`);
  assert(a1.includes('anexos: 0'), `modo econômico não deveria anexar o PDF escaneado no chat: ${a1}`);
  assert(!a1.includes('Diário') && !a1.includes('1234'), `material privado vazou: ${a1}`);

  // Marcar a apostila como "Não enviar para a IA" tira ela do pedido.
  await evaluate(`const li = [...document.querySelectorAll('.material')].find((x) => x.textContent.includes('Apostila')); li.querySelector('.material-more').click(); return true`);
  await wait(100);
  await clickText('Não enviar para a IA', '.menu button');
  await wait(500);
  const a2 = await ask('E agora?');
  assert(!a2.includes('Apostila'), `material marcado ainda foi enviado: ${a2}`);

  // Material enorme: cortado e com aviso na tela.
  await evaluate(`const l = window.__trilho.state.data.boards[0].lessons[0];
    l.materials.push({ id: 'm_grande', type: 'text', title: 'Livro inteiro', url: '', text: 'palavra '.repeat(20000), file: '', note: '', starter: false, reason: '', source: 'user', noAi: false });
    return window.trilho.db('setMaterials', [l.id, l.materials])`);
  // Modo econômico (padrão): do livro vão só os trechos ligados à pergunta, sem aviso de corte.
  const a3eco = await ask('Resuma o livro');
  assert(a3eco.includes('trechos: sim') && a3eco.includes('parcial: não'), `modo econômico deveria mandar trechos: ${a3eco}`);
  const ecoToast = await evaluate(`return document.getElementById('toast').textContent`);
  assert(!/limite de um pedido/.test(ecoToast), `modo econômico não deveria avisar corte: ${ecoToast}`);
  await evaluate(`window.__trilho.go('settings'); return true`);
  await wait(400);
  const useLine = await evaluate(`return document.querySelector('#budget').textContent`);
  assert(/No último pedido com materiais, a IA recebeu .+ de .+ caracteres/.test(useLine), `uso em Ajustes: ${useLine}`);
  await shot('m03-ajustes-economia');
  // Modo completo: corta o livro e avisa.
  await clickText('Completo', '#budget .seg');
  await wait(200);
  await evaluate(`window.__trilho.go('lesson', { boardId: window.__trilho.state.data.boards[0].id, lessonId: ${JSON.stringify(lessonId)} }); return true`);
  await wait(500);
  const a3 = await ask('Resuma o livro de novo');
  assert(a3.includes('parcial: sim'), `material grande não foi cortado: ${a3}`);
  const toast = await evaluate(`return document.getElementById('toast').textContent`);
  assert(/limite de um pedido/.test(toast) && toast.includes('Livro inteiro'), `sem aviso de corte: ${toast}`);
  await shot('m04-aviso-corte');

  // A escolha persiste ao reabrir.
  await relaunch();
  const kept = await evaluate(`return window.__trilho.state.data.boards[0].lessons[0].materials.filter((m) => m.noAi).map((m) => m.title).sort()`);
  assert(JSON.stringify(kept) === JSON.stringify(['Apostila', 'Diário privado']), `noAi não persistiu: ${kept}`);
}
