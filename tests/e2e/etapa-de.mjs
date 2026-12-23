// Etapas (d) e (e) com Gemini falso: criar quadro, preparar aula, materiais verificados,
// chat, nota da explicação, reforço com materiais novos e perguntas novas na nova tentativa.
// Rodar com TRILHO_FAKE_AI=1.
const assert = (ok, msg) => { if (!ok) throw new Error(msg); };

export default async function ({ evaluate, shot, wait, click, clickText }) {
  // Sem chave: criar quadro avisa e leva para Ajustes
  await clickText('Novo quadro');
  await wait(200);
  await evaluate(`document.querySelector('dialog input').value = 'Física Quântica'; document.querySelector('dialog form').requestSubmit(); return true`);
  let r;
  for (let i = 0; i < 30; i++) {
    await wait(100);
    r = await evaluate(`return { toast: document.getElementById('toast').textContent, view: document.querySelector('.settings h1')?.textContent }`);
    if (r.view === 'Ajustes') break;
  }
  assert(r.toast.startsWith('Sem chave do Gemini') && r.view === 'Ajustes', `aviso sem chave errado: ${JSON.stringify(r)}`);
  await shot('d01-sem-chave');

  // Salva uma chave (criptografada no main) e confirma que a interface não recebe a chave
  await evaluate(`document.querySelector('input[type=password]').value = 'AIzaTesteFalso1234'; document.querySelector('.card-section form').requestSubmit(); return true`);
  await wait(800);
  r = await evaluate(`return { status: await window.trilho.keyStatus(), text: document.querySelector('.key-ok')?.textContent }`);
  assert(r.status.hasKey && r.status.hint === '…1234' && !JSON.stringify(r.status).includes('AIza'), `chave mal guardada: ${JSON.stringify(r)}`);
  await shot('d02-chave-salva');

  // Criar quadro com a IA
  await evaluate(`window.__trilho.go('home'); return true`);
  await wait(200);
  await clickText('Novo quadro');
  await wait(200);
  await evaluate(`const d = document.querySelector('dialog'); d.querySelector('input').value = 'Física Quântica'; d.querySelector('select').value = 'intermediário'; d.querySelector('form').requestSubmit(); return true`);
  await wait(1200);
  r = await evaluate(`const b = window.__trilho.state.data.boards.find(b => b.title === 'Física Quântica'); return { n: b?.lessons.length, color: b?.color, view: document.querySelector('.board-head h1')?.textContent, kp: b?.lessons[0].keyPoints.length }`);
  assert(r.n === 6 && r.view === 'Física Quântica' && r.kp === 3, `quadro não criado: ${JSON.stringify(r)}`);
  await shot('d03-quadro-criado');

  // Abrir a primeira aula: a IA escreve, busca materiais, testa links e escolhe por onde começar
  await clickText('Continuar');
  await wait(2500);
  r = await evaluate(`const b = window.__trilho.state.data.boards.find(b => b.title === 'Física Quântica'); const l = b.lessons[0]; return { content: !!l.content, mats: l.materials.map(m => m.type + ':' + m.url), starter: l.materials.filter(m => m.starter).length, reason: l.materials.find(m => m.starter)?.reason, cards: window.__trilho.state.data.cards.filter(c => c.lessonId === l.id).length, html: document.querySelector('.content-pane .md')?.textContent.includes('E = mc²') }`);
  assert(r.content && r.html, 'explicação não apareceu');
  assert(r.mats.length === 3 && !r.mats.some((m) => m.includes('FAKE')), `materiais errados (inventado deveria sumir): ${r.mats}`);
  assert(r.starter === 1 && r.reason === 'Curto e claro.', `Comece por aqui errado: ${JSON.stringify(r)}`);
  assert(r.cards === 4, 'cartões da aula não criados');
  await shot('d04-aula-preparada');

  // Material do usuário entra na avaliação
  await clickText('Adicionar', '.panel-head button');
  await clickText('Adicionar link, vídeo, PDF ou texto', '.menu button');
  await wait(200);
  await evaluate(`const d = document.querySelector('dialog'); d.querySelectorAll('.seg')[3].click(); d.querySelector('textarea').value = 'Meu resumo'; d.querySelector('form').requestSubmit(); return true`);
  await wait(300);
  await clickText('Entendi, pode enviar', 'dialog button');
  await wait(800);
  r = await evaluate(`const l = window.__trilho.state.data.boards.find(b => b.title === 'Física Quântica').lessons[0]; return { n: l.materials.length, starter: l.materials.find(m => m.starter)?.type }`);
  assert(r.n === 4 && r.starter === 'text', `material do usuário não foi avaliado: ${JSON.stringify(r)}`);

  // Tirar dúvida
  await clickText('Tirar dúvida', '.tab');
  await evaluate(`const t = document.querySelector('.chat-input'); t.value = 'O que é um fóton?'; document.querySelector('.chat-form').requestSubmit(); return true`);
  await wait(600);
  r = await evaluate(`return [...document.querySelectorAll('.msg')].map(m => m.className + ':' + m.textContent)`);
  assert(r.length === 2 && r[1].includes('O que é um fóton?'), `chat falhou: ${r}`);
  await shot('d05-chat');

  // Explicar com as próprias palavras: nota baixa gera reforço com materiais novos
  await clickText('Fechar aula');
  await wait(200);
  await clickText('Explicar com as próprias palavras', '.close-option');
  await evaluate(`document.querySelector('textarea.explain').value = 'Uma explicação incompleta, mas com mais de quarenta caracteres no total.'; document.querySelector('.closing form').requestSubmit(); return true`);
  await wait(2000);
  r = await evaluate(`const l = window.__trilho.state.data.boards.find(b => b.title === 'Física Quântica').lessons[0]; return { score: document.querySelector('.score-num')?.textContent, ready: document.querySelector('.reinforce-status.ready h2')?.textContent, rf: !!l.reinforcement?.content, rfMats: l.reinforcement?.materials.length, missing: document.querySelectorAll('.review-list li').length }`);
  assert(r.score === '40%' && r.ready === 'Reforço pronto' && r.rf, `reforço não criado: ${JSON.stringify(r)}`);
  await shot('d06-reforco');
  await clickText('Estudar o reforço');
  await wait(500);
  r = await evaluate(`return { box: !!document.querySelector('.reinforcement'), tag: [...document.querySelectorAll('.material .tag')].length }`);
  assert(r.box, 'reforço não aparece na aula');
  await shot('d07-aula-com-reforco');

  // Perguntas criadas pela IA e aprovação libera a próxima
  await clickText('Fechar aula');
  await wait(200);
  await clickText('Perguntas', '.close-option');
  await wait(800);
  for (let i = 0; i < 7; i++) {
    await evaluate(`document.querySelectorAll('.option')[0].click(); return true`);
    await click('.row.end .btn');
    await wait(60);
  }
  await wait(500);
  r = await evaluate(`const b = window.__trilho.state.data.boards.find(b => b.title === 'Física Quântica'); return { score: document.querySelector('.score-num')?.textContent, done: b.lessons[0].done, q: b.lessons[0].quiz.length }`);
  assert(r.score === '100%' && r.done && r.q === 7, `quiz da IA falhou: ${JSON.stringify(r)}`);
  await shot('d08-aprovado');
}
