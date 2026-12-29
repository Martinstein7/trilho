// Roda todos os roteiros de tests/e2e, cada um com uma pasta de dados limpa.
// Uso: node tools/e2e-all.mjs [filtro]
import { spawnSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { makePdf } from '../tests/helpers/pdf.js';
import { stressData } from '../tests/e2e/fixtures/estresse.js';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const filter = process.argv[2] || '';
const base = fs.mkdtempSync(path.join(os.tmpdir(), 'trilho-e2e-'));

// PDF mínimo para o roteiro de extras.
const PDF = `%PDF-1.4
1 0 obj<</Type/Catalog/Pages 2 0 R>>endobj
2 0 obj<</Type/Pages/Kids[3 0 R]/Count 1>>endobj
3 0 obj<</Type/Page/Parent 2 0 R/MediaBox[0 0 400 200]/Contents 4 0 R/Resources<</Font<</F1 5 0 R>>>>>>endobj
4 0 obj<</Length 52>>stream
BT /F1 24 Tf 40 100 Td (PDF de teste do Trilho) Tj ET
endstream endobj
5 0 obj<</Type/Font/Subtype/Type1/BaseFont/Helvetica>>endobj
trailer<</Root 1 0 R>>
%%EOF
`;

const scenarios = [
  { file: 'etapa-ab.mjs' },
  { file: 'etapa-c.mjs' },
  { file: 'etapa-de.mjs', env: { TRILHO_FAKE_AI: '1' } },
  { file: 'extras.mjs', setup: (dir) => { fs.mkdirSync(path.join(dir, 'arquivos'), { recursive: true }); fs.writeFileSync(path.join(dir, 'arquivos', 'teste.pdf'), PDF); } },
  { file: 'fechar-anotacao.mjs' },
  { file: 'atualizacao.mjs', env: { TRILHO_FAKE_UPDATE: '1' } },
  { file: 'progresso.mjs', env: { TRILHO_FAKE_AI: '1' } },
  { file: 'bandeja.mjs', env: { TRILHO_CLOSE_QUITS: '0' } },
  { file: 'atalhos.mjs', env: { TRILHO_FAKE_AI: '1' } },
  { file: 'cartoes.mjs' },
  { file: 'exportar.mjs', env: { TRILHO_EXPORT_DIR: '1' } },
  { file: 'trilha.mjs', env: { TRILHO_FAKE_AI: '1' } },
  { file: 'grifos.mjs', setup: (dir) => {
    fs.mkdirSync(path.join(dir, 'arquivos'), { recursive: true });
    fs.writeFileSync(path.join(dir, 'arquivos', 'apostila.pdf'), makePdf([['Fotossintese produz glicose a partir de luz.', 'Ebbinghaus mediu o esquecimento.'], ['Segunda pagina com texto.']]));
    fs.writeFileSync(path.join(dir, 'arquivos', 'escaneado.pdf'), makePdf([[]]));
  } },
  // Dados da 0.1 na pasta: a primeira abertura migra para o SQLite.
  // PDFs na pasta de arquivos: um com texto e um sem texto (como escaneado).
  { file: 'materiais-ia.mjs', env: { TRILHO_FAKE_AI: '1' }, setup: (dir) => {
    fs.mkdirSync(path.join(dir, 'arquivos'), { recursive: true });
    fs.writeFileSync(path.join(dir, 'arquivos', 'apostila.pdf'), makePdf([['Fotossintese produz glicose a partir de luz.', 'Ebbinghaus mediu o esquecimento.']]));
    fs.writeFileSync(path.join(dir, 'arquivos', 'escaneado.pdf'), makePdf([[]]));
  } },
  // Dados extremos entram pela migração da 0.1.
  { file: 'estresse.mjs', setup: (dir) => fs.writeFileSync(path.join(dir, 'trilho-dados.json'), JSON.stringify(stressData())) },
  { file: 'migracao.mjs', setup: (dir) => fs.copyFileSync(path.join(root, 'tests', 'e2e', 'fixtures', 'dados-v01.json'), path.join(dir, 'trilho-dados.json')) },
];

let failed = 0;
for (const extra of fs.readdirSync(path.join(root, 'tests', 'e2e'))) {
  if (/\.mjs$/.test(extra) && !scenarios.some((s) => s.file === extra)) scenarios.push({ file: extra, env: { TRILHO_FAKE_AI: '1' } });
}
for (const s of scenarios.filter((x) => x.file.includes(filter))) {
  const dir = path.join(base, s.file.replace('.mjs', ''));
  fs.mkdirSync(dir, { recursive: true });
  s.setup?.(dir);
  const t0 = Date.now();
  const r = spawnSync(process.execPath, [path.join(root, 'tools', 'drive.mjs'), dir, path.join(root, 'tests', 'e2e', s.file)], {
    env: { ...process.env, ...(s.env || {}) }, encoding: 'utf8', timeout: 240000,
  });
  const out = `${r.stdout}${r.stderr}`.split('\n').filter((l) => l.trim() && !/DevTools listening|deprecated/.test(l));
  const ok = r.status === 0;
  if (!ok) failed++;
  console.log(`${ok ? 'OK   ' : 'FALHA'} ${s.file} (${((Date.now() - t0) / 1000).toFixed(1)} s)`);
  if (!ok) console.log(out.map((l) => `      ${l}`).join('\n'));
}
console.log(`Capturas em ${base}`);
process.exit(failed ? 1 : 0);
