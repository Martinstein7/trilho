// Digita uma anotação, fecha o app em 200 ms, reabre e confere que o texto inteiro ficou.
const assert = (ok, msg) => { if (!ok) throw new Error(msg); };
const TEXTO = 'Primeira frase salva. Última frase digitada logo antes de fechar.';

export default async function ({ evaluate, wait, relaunch, clickText }) {
  await clickText('Continuar');
  await wait(400);
  await evaluate(`const t = document.querySelector('.notes'); t.focus(); t.value = ${JSON.stringify(TEXTO)}; t.dispatchEvent(new Event('input')); return true`);
  await wait(200);
  await relaunch();
  await clickText('Continuar');
  await wait(400);
  const got = await evaluate(`return document.querySelector('.notes').value`);
  assert(got === TEXTO, `anotação perdida ao fechar: ${JSON.stringify(got)}`);
}
