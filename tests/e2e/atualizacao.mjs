// Atualização automática com atualizador falso (TRILHO_FAKE_UPDATE): aviso, "Depois", Ajustes e "Procurar".
const assert = (ok, msg) => { if (!ok) throw new Error(msg); };

export default async function ({ evaluate, wait, shot, clickText }) {
  // O atualizador falso começa 0,5 s depois de abrir e "baixa" a 9.9.9.
  let st;
  for (let i = 0; i < 40; i++) {
    await wait(150);
    st = await evaluate(`const n = document.getElementById('update-note'); return n && !n.hidden ? n.textContent : ''`);
    if (st) break;
  }
  assert(/Versão 9\.9\.9 disponível/.test(st) && /Reinicie/.test(st), `aviso não apareceu: ${st}`);
  await shot('u01-aviso');

  // Depois: some e não volta ao trocar de tela.
  await clickText('Depois', '#update-note button');
  await wait(200);
  await evaluate(`window.__trilho.go('home'); return true`);
  await wait(200);
  const hidden = await evaluate(`return document.getElementById('update-note').hidden && window.__trilho.state.data.settings.updateDismissed === '9.9.9'`);
  assert(hidden, 'o aviso voltou depois de "Depois"');

  // Ajustes mostra a versão e o estado.
  await evaluate(`window.__trilho.go('settings'); return true`);
  await wait(400);
  const s = await evaluate(`const b = document.getElementById('updates'); return { text: b.textContent, buttons: [...b.querySelectorAll('button')].map((x) => x.textContent) }`);
  assert(/Versão instalada: \d+\.\d+\.\d+/.test(s.text) && /9\.9\.9 está pronta/.test(s.text), `ajustes: ${s.text}`);
  assert(s.buttons.includes('Reiniciar e atualizar'), `botões: ${s.buttons}`);
  await evaluate(`document.getElementById('updates').scrollIntoView(); return true`);
  await shot('u02-ajustes');

  // Procurar de propósito traz o aviso de volta.
  await clickText('Procurar atualização', '#updates button');
  await wait(300);
  const back = await evaluate(`return !document.getElementById('update-note').hidden`);
  assert(back, 'procurar de novo não mostrou o aviso');
}
