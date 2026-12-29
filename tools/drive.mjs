// Conduz o app pelo protocolo de depuração do Chromium para testes de ponta a ponta.
// Uso: node tools/drive.mjs <pastaDeDados> <roteiro.mjs> [pastaDeCapturas]
// O roteiro exporta default async ({ evaluate, shot, wait, click, clickText, relaunch, setSize, closeWindow, waitExit, openAgain, dir }) => {...}
// TRILHO_EXE: testar o app já empacotado (ex.: dist/win-unpacked/Trilho.exe).
import { spawn } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const [userData, scriptPath, shotsDir = path.join(userData, 'shots')] = process.argv.slice(2);
fs.mkdirSync(shotsDir, { recursive: true });
const electron = path.join(root, 'node_modules', 'electron', 'dist', 'electron.exe');
const exe = process.env.TRILHO_EXE;
const wait = (ms) => new Promise((r) => setTimeout(r, ms));

let child;
let ws;
let seq = 0;
const pending = new Map();

async function launch() {
  const port = 9300 + Math.floor(Math.random() * 500);
  const args = exe ? [`--remote-debugging-port=${port}`] : [root, `--remote-debugging-port=${port}`];
  child = spawn(exe || electron, args, { env: { TRILHO_CLOSE_QUITS: '1', ...process.env, TRILHO_USER_DATA: userData }, stdio: 'inherit' });
  child.exited = new Promise((r) => child.once('exit', r));
  let page;
  for (let i = 0; i < 80 && !page; i++) {
    try {
      const list = await (await fetch(`http://127.0.0.1:${port}/json`)).json();
      page = list.find((t) => t.type === 'page' && t.url.includes('index.html'));
    } catch {}
    if (!page) await wait(500);
  }
  if (!page) throw new Error('Janela não apareceu');
  ws = new WebSocket(page.webSocketDebuggerUrl);
  await new Promise((r) => ws.addEventListener('open', r, { once: true }));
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
  await send('Runtime.enable');
  await send('Page.enable');
  await wait(1500);
}

// Cada comando tem 30 s: se o app travar, o roteiro falha logo dizendo qual comando ficou sem resposta.
const send = (method, params = {}) => new Promise((resolve, reject) => {
  const id = ++seq;
  const timer = setTimeout(() => {
    pending.delete(id);
    reject(new Error(`sem resposta em 30 s: ${method}${params.expression ? ` (${String(params.expression).slice(14, 90)}…)` : ''}`));
  }, 30_000);
  pending.set(id, (msg) => { clearTimeout(timer); resolve(msg); });
  ws.send(JSON.stringify({ id, method, params }));
});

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
  return evaluate(`const el = [...document.querySelectorAll(${JSON.stringify(selector)})].find(b => b.textContent.trim().includes(${JSON.stringify(text)}) && b.offsetParent !== null); if (!el) throw new Error('não achei botão ${text.replace(/'/g, '')}'); el.click(); return true;`);
}
// Aperta uma tecla de verdade (CDP), ex.: press('n'), press('ArrowRight', { alt: true }), press('?').
const KEY_CODES = { ' ': 32, Enter: 13, Escape: 27, ArrowLeft: 37, ArrowUp: 38, ArrowRight: 39, ArrowDown: 40, '?': 191, '[': 219, ']': 221 };
async function press(key, { ctrl = false, alt = false, shift = false } = {}) {
  const modifiers = (alt ? 1 : 0) | (ctrl ? 2 : 0) | (shift || key === '?' ? 8 : 0);
  const code = KEY_CODES[key] ?? key.toUpperCase().charCodeAt(0);
  const text = key.length === 1 && !ctrl && !alt ? key : undefined;
  await send('Input.dispatchKeyEvent', { type: text ? 'keyDown' : 'rawKeyDown', key, text, modifiers, windowsVirtualKeyCode: code });
  await send('Input.dispatchKeyEvent', { type: 'keyUp', key, modifiers, windowsVirtualKeyCode: code });
  await wait(120);
}// Simula o tamanho da janela (largura x altura da área da página).
async function setSize(width, height) {
  await send('Emulation.setDeviceMetricsOverride', { width, height, deviceScaleFactor: 1, mobile: false });
  await wait(250);
}
// Envia WM_CLOSE à janela, o mesmo que clicar no X.
function closeWindowLikeUser() {
  const ps = `Add-Type -Name W -Namespace U -MemberDefinition '[DllImport("user32.dll")] public static extern bool PostMessage(IntPtr h, uint m, IntPtr w, IntPtr l);';
    $p = Get-Process -Id ${child.pid}; [U.W]::PostMessage($p.MainWindowHandle, 0x10, [IntPtr]::Zero, [IntPtr]::Zero) | Out-Null`;
  spawn('powershell', ['-NoProfile', '-Command', ps], { stdio: 'ignore' });
}

// Clica no X e diz se o app saiu dentro do prazo (com a bandeja, ele só esconde a janela).
async function closeWindow(ms = 4000) {
  closeWindowLikeUser();
  return waitExit(ms);
}

// Abre o Trilho de novo, como clicar no atalho com ele já aberto: a instância nova sai e a antiga aparece.
async function openAgain() {
  const second = spawn(exe || electron, exe ? [] : [root], { env: { ...process.env, TRILHO_USER_DATA: userData }, stdio: 'ignore' });
  await Promise.race([new Promise((r) => second.once('exit', r)), wait(8000)]);
  await wait(500);
}

async function waitExit(ms = 6000) {
  return Promise.race([child.exited.then(() => true), wait(ms).then(() => false)]);
}

// Fecha o app como o usuário faria (X da janela), espera sair e abre de novo.
async function relaunch() {
  closeWindowLikeUser();
  const code = await Promise.race([child.exited.then(() => 'saiu'), wait(6000).then(() => 'travou')]);
  if (code === 'travou') {
    child.kill();
    throw new Error('o app não fechou em 6 s');
  }
  ws.close();
  pending.clear();
  await launch();
}

let code = 0;
try {
  await launch();
  const script = await import(pathToFileURL(path.resolve(scriptPath)).href);
  await script.default({ evaluate, shot, wait, click, clickText, send, relaunch, setSize, closeWindow, waitExit, openAgain, press, dir: userData });
  console.log('ROTEIRO OK');
} catch (e) {
  console.error('ROTEIRO FALHOU:', e.message);
  await shot('falha').catch(() => {});
  code = 1;
}
ws?.close();
child?.kill();
process.exit(code);
