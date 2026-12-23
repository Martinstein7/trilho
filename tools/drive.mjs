// Conduz o app pelo protocolo de depuração do Chromium para testes manuais e automáticos.
// Uso: node tools/drive.mjs <pastaDeDados> <roteiro.mjs> [pastaDeCapturas]
// O roteiro exporta default async ({ evaluate, shot, wait, click }) => {...}
import { spawn } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const [userData, scriptPath, shotsDir = path.join(userData, 'shots')] = process.argv.slice(2);
fs.mkdirSync(shotsDir, { recursive: true });
const port = 9300 + Math.floor(Math.random() * 500);
const electron = path.join(root, 'node_modules', 'electron', 'dist', 'electron.exe');
// TRILHO_EXE: testar o app já empacotado (ex.: dist/win-unpacked/Trilho.exe).
const exe = process.env.TRILHO_EXE;
const child = spawn(exe || electron, exe ? [`--remote-debugging-port=${port}`] : [root, `--remote-debugging-port=${port}`], { env: { ...process.env, TRILHO_USER_DATA: userData }, stdio: 'inherit' });

const wait = (ms) => new Promise((r) => setTimeout(r, ms));

async function target() {
  for (let i = 0; i < 60; i++) {
    try {
      const list = await (await fetch(`http://127.0.0.1:${port}/json`)).json();
      const page = list.find((t) => t.type === 'page' && t.url.includes('index.html'));
      if (page) return page;
    } catch {}
    await wait(500);
  }
  throw new Error('Janela não apareceu');
}

const page = await target();
const ws = new WebSocket(page.webSocketDebuggerUrl);
await new Promise((r) => ws.addEventListener('open', r, { once: true }));
let seq = 0;
const pending = new Map();
ws.addEventListener('message', (ev) => {
  const msg = JSON.parse(ev.data);
  if (msg.id && pending.has(msg.id)) {
    pending.get(msg.id)(msg);
    pending.delete(msg.id);
  }
  if (msg.method === 'Runtime.consoleAPICalled' && ['error', 'warning'].includes(msg.params.type)) {
    console.log(`[console.${msg.params.type}]`, msg.params.args.map((a) => a.value ?? a.description).join(' '));
  }
  if (msg.method === 'Runtime.exceptionThrown') console.log('[exceção]', msg.params.exceptionDetails.exception?.description || msg.params.exceptionDetails.text);
});
const send = (method, params = {}) => new Promise((r) => { const id = ++seq; pending.set(id, r); ws.send(JSON.stringify({ id, method, params })); });
await send('Runtime.enable');
await send('Page.enable');

async function evaluate(expr) {
  const r = await send('Runtime.evaluate', { expression: `(async () => { ${expr} })()`, awaitPromise: true, returnByValue: true });
  if (r.result?.exceptionDetails) throw new Error(r.result.exceptionDetails.exception?.description || 'erro no evaluate');
  return r.result?.result?.value;
}
async function shot(name) {
  const r = await send('Page.captureScreenshot', { format: 'png' });
  const file = path.join(shotsDir, `${name}.png`);
  fs.writeFileSync(file, Buffer.from(r.result.data, 'base64'));
  return file;
}
async function click(selector) {
  return evaluate(`const el = document.querySelector(${JSON.stringify(selector)}); if (!el) throw new Error('não achei ${selector.replace(/'/g, '')}'); el.click(); return true;`);
}
async function clickText(text, selector = 'button') {
  return evaluate(`const el = [...document.querySelectorAll(${JSON.stringify(selector)})].find(b => b.textContent.trim().includes(${JSON.stringify(text)})); if (!el) throw new Error('não achei botão ${text.replace(/'/g, '')}'); el.click(); return true;`);
}

await wait(1500);
let code = 0;
try {
  const script = await import(pathToFileURL(path.resolve(scriptPath)).href);
  await script.default({ evaluate, shot, wait, click, clickText, send });
  console.log('ROTEIRO OK');
} catch (e) {
  console.error('ROTEIRO FALHOU:', e.message);
  await shot('falha').catch(() => {});
  code = 1;
}
ws.close();
child.kill();
process.exit(code);
