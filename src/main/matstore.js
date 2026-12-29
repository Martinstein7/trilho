// Acesso aos materiais para a IA: lê PDFs pendentes (uma vez), informa tamanho e bytes dos arquivos
// e diz, por material, se a IA lê tudo, parte ou só o título.
import fs from 'node:fs';
import path from 'node:path';
import { extractPdfText } from './pdftext.js';
import { planMaterials } from './matcontext.js';

const SAFE_FILE = /^[\w.-]+\.pdf$/i;

// run(op, args) é o executor do serviço de dados; filesDir é a pasta "arquivos".
// settings(): ajustes do app (aiBudget decide se o acesso é por trechos).
export function createMaterialStore({ run, filesDir, extract = extractPdfText, settings = () => ({}) }) {
  const inFlight = new Map();

  const filePath = (m) => (m.file && SAFE_FILE.test(m.file) ? path.join(filesDir, path.basename(m.file)) : null);

  function fileSize(m) {
    const f = filePath(m);
    try {
      return f ? fs.statSync(f).size : null;
    } catch {
      return null;
    }
  }

  function readFile(m) {
    const f = filePath(m);
    try {
      return f ? fs.readFileSync(f) : null;
    } catch {
      return null;
    }
  }

  // Extrai o texto de um PDF e grava no banco. Erros viram status 'error' (a IA vê só o título).
  function extractOne(m) {
    if (inFlight.has(m.id)) return inFlight.get(m.id);
    const p = (async () => {
      const f = filePath(m);
      let out;
      try {
        if (!f || !fs.existsSync(f)) throw new Error('arquivo não encontrado');
        out = await extract(f);
      } catch (e) {
        console.error(`Não foi possível ler o PDF ${m.file}:`, e.message);
        out = { text: '', pages: null, status: 'error' };
      }
      run('setMaterialContent', [m.id, out]);
      return out;
    })().finally(() => inFlight.delete(m.id));
    inFlight.set(m.id, p);
    return p;
  }

  // Materiais da aula prontos para a IA (PDFs ainda não lidos são lidos agora).
  async function load(lessonId) {
    const list = run('materialsForAi', [lessonId]);
    for (const m of list) {
      // Só PDFs guardados no computador; PDFs da web (só link) ficam no título.
      if (m.type === 'pdf' && m.file && !m.contentStatus && !m.noAi) {
        const out = await extractOne(m);
        Object.assign(m, { contentText: out.text, contentStatus: out.status, contentPages: out.pages });
      }
    }
    return list;
  }

  // O que a IA consegue ler de cada material, para mostrar na tela.
  async function access(lessonId) {
    const list = await load(lessonId);
    const { access: a } = planMaterials(list, { fileSize, excerpts: settings().aiBudget !== 'full' });
    const out = {};
    for (const m of list) out[m.id] = { access: a[m.id], status: m.contentStatus || '', pages: m.contentPages ?? null };
    return out;
  }

  return { load, access, fileSize, readFile };
}
