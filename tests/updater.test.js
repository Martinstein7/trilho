import { test } from 'node:test';
import assert from 'node:assert/strict';
import { compareVersions, pickPortable, createUpdater, fakeAutoUpdater } from '../src/main/updater.js';

test('compara versões', () => {
  assert.equal(compareVersions('0.3.0', '0.2.0'), 1);
  assert.equal(compareVersions('v0.2.0', '0.2.0'), 0);
  assert.equal(compareVersions('0.2.9', '0.10.0'), -1);
  assert.equal(compareVersions('1.0', '0.9.9'), 1);
  assert.equal(compareVersions('0.3.0-beta', '0.3.0'), 0);
});

test('acha o .exe portátil no release', () => {
  const r = pickPortable({
    tag_name: 'v0.3.0',
    html_url: 'https://github.com/x/y/releases/tag/v0.3.0',
    assets: [
      { name: 'Trilho-Setup-0.3.0.exe', browser_download_url: 'setup' },
      { name: 'latest.yml', browser_download_url: 'yml' },
      { name: 'Trilho-0.3.0-portatil.exe', browser_download_url: 'portatil' },
    ],
  });
  assert.deepEqual(r, { version: '0.3.0', url: 'portatil' });
  assert.equal(pickPortable({ tag_name: 'v1', html_url: 'page', assets: [] }).url, 'page');
});

test('portátil: avisa versão nova e abre o download', async () => {
  let opened;
  const states = [];
  const u = createUpdater({
    currentVersion: '0.3.0', mode: 'portable', onState: (s) => states.push(s.status),
    fetchRelease: async () => ({ tag_name: 'v0.4.0', assets: [{ name: 'Trilho-0.4.0-portatil.exe', browser_download_url: 'url' }] }),
    openExternal: (u) => { opened = u; },
  });
  const s = await u.check();
  assert.equal(s.status, 'available');
  assert.equal(s.version, '0.4.0');
  assert.deepEqual(states, ['checking', 'available']);
  assert.equal(u.apply(), true);
  assert.equal(opened, 'url');
});

test('portátil: mesma versão ou sem rede', async () => {
  const same = createUpdater({ currentVersion: '0.3.0', mode: 'portable', fetchRelease: async () => ({ tag_name: 'v0.3.0', assets: [] }) });
  assert.equal((await same.check()).status, 'none');
  assert.equal(same.apply(), false);
  const off = createUpdater({ currentVersion: '0.3.0', mode: 'portable', fetchRelease: async () => { throw new Error('fetch failed'); } });
  const s = await off.check();
  assert.equal(s.status, 'error');
  assert.equal(s.error, 'Sem conexão com a internet.');
});

test('instalado: baixa, fica pronto e instala quando pedir', async () => {
  const au = fakeAutoUpdater('0.4.0');
  const u = createUpdater({ currentVersion: '0.3.0', mode: 'installed', autoUpdater: au });
  assert.equal(au.autoDownload, true);
  assert.equal(au.autoInstallOnAppQuit, true);
  assert.equal(u.apply(), false, 'não instala antes de baixar');
  await u.check();
  await new Promise((r) => setTimeout(r, 200));
  assert.equal(u.getState().status, 'ready');
  assert.equal(u.getState().version, '0.4.0');
  assert.equal(u.apply(), true);
  assert.equal(au.installed, true);
});

test('modo dev não procura nada', async () => {
  const u = createUpdater({ currentVersion: '0.3.0', mode: 'dev' });
  assert.equal((await u.check()).status, 'none');
});
