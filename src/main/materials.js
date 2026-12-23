// Busca de materiais com a Busca Google do Gemini e verificação de cada link.
// A IA pode inventar links: só mostramos o que abre de verdade.
import { youtubeId, watchUrl } from '../renderer/js/core/media.js';
import { searchPrompt } from './prompts.js';

const UA = 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/140.0 Safari/537.36';
const TYPE_MAP = { VIDEO: 'video', 'VÍDEO': 'video', ARTIGO: 'article', ARTICLE: 'article', PDF: 'pdf', SITE: 'article', PAGINA: 'article', 'PÁGINA': 'article' };

// Lê as linhas "TIPO | Título | URL | nota" da resposta.
export function parseSearchText(text) {
  const out = [];
  for (const raw of String(text || '').split('\n')) {
    const line = raw.replace(/^\s*[-*\d.)]+\s*/, '').trim();
    const urlMatch = line.match(/https?:\/\/[^\s|)>\]]+/);
    if (!urlMatch) continue;
    const parts = line.split('|').map((p) => p.trim().replace(/^\*\*|\*\*$/g, ''));
    const url = urlMatch[0].replace(/[.,;]+$/, '');
    const type = TYPE_MAP[(parts[0] || '').toUpperCase()] || null;
    const title = parts.length >= 3 ? parts[1] : '';
    const note = parts.length >= 4 ? parts.slice(3).join(' ').trim() : '';
    out.push({ type, title, url, note });
  }
  return out;
}

export function groundingLinks(data) {
  const chunks = data?.candidates?.[0]?.groundingMetadata?.groundingChunks || [];
  return chunks.map((c) => c.web).filter((w) => w?.uri).map((w) => ({ url: w.uri, title: w.title || '' }));
}

const isRedirector = (url) => /vertexaisearch\.cloud\.google\.com\/grounding-api-redirect|google\.com\/url\?/.test(url);

export function normalizeUrl(url) {
  try {
    const u = new URL(url);
    u.hash = '';
    for (const k of [...u.searchParams.keys()]) if (/^utm_|^fbclid$|^gclid$/.test(k)) u.searchParams.delete(k);
    const id = youtubeId(u.href);
    if (id) return watchUrl(id);
    return u.href.replace(/\/$/, '');
  } catch {
    return null;
  }
}

export function createVerifier({ fetchImpl = globalThis.fetch, timeoutMs = 9000 } = {}) {
  const get = (url, opts = {}) => fetchImpl(url, { redirect: 'follow', headers: { 'User-Agent': UA, Accept: 'text/html,application/pdf,*/*' }, signal: AbortSignal.timeout(timeoutMs), ...opts });

  // Links de redirecionamento da busca viram o endereço final.
  async function resolve(url) {
    if (!isRedirector(url)) return url;
    try {
      const r = await get(url, { redirect: 'manual' });
      const loc = r.headers.get('location');
      r.body?.cancel?.();
      if (loc) return new URL(loc, url).href;
      const r2 = await get(url);
      r2.body?.cancel?.();
      return r2.url && !isRedirector(r2.url) ? r2.url : null;
    } catch {
      return null;
    }
  }

  // Devolve { type, title, url } se o link abre; null se não.
  async function verify(url) {
    const id = youtubeId(url);
    if (id) {
      try {
        const r = await get(`https://www.youtube.com/oembed?url=${encodeURIComponent(watchUrl(id))}&format=json`);
        if (!r.ok) return null;
        const j = await r.json();
        return { type: 'video', title: j.title || '', url: watchUrl(id), author: j.author_name || '' };
      } catch {
        return null;
      }
    }
    try {
      const r = await get(url);
      const ct = (r.headers.get('content-type') || '').toLowerCase();
      let title = '';
      if (r.ok && ct.includes('text/html')) {
        const html = await readSome(r, 60000);
        title = (html.match(/<title[^>]*>([^<]{1,200})<\/title>/i)?.[1] || '').replace(/\s+/g, ' ').trim();
        title = decodeEntities(title);
      } else {
        r.body?.cancel?.();
      }
      if (!r.ok) return null;
      if (ct.includes('application/pdf')) return { type: 'pdf', title, url: r.url || url };
      if (ct.includes('text/html')) return { type: 'article', title, url: r.url || url };
      return null;
    } catch {
      return null;
    }
  }

  return { resolve, verify };
}

async function readSome(res, max) {
  if (!res.body?.getReader) return (await res.text()).slice(0, max);
  const reader = res.body.getReader();
  const dec = new TextDecoder();
  let s = '';
  while (s.length < max) {
    const { done, value } = await reader.read();
    if (done) break;
    s += dec.decode(value, { stream: true });
  }
  reader.cancel().catch(() => {});
  return s;
}

function decodeEntities(t) {
  return t.replace(/&amp;/g, '&').replace(/&quot;/g, '"').replace(/&#39;|&#x27;/g, "'").replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&#(\d+);/g, (_, n) => String.fromCharCode(Number(n)));
}

// Junta candidatos do texto e dos metadados, resolve, verifica e devolve materiais.
export async function collectMaterials({ text, data, verifier, existing = [], max = 8 }) {
  const parsed = parseSearchText(text);
  const grounded = groundingLinks(data);
  const seen = new Set(existing.map(normalizeUrl).filter(Boolean));
  const cands = [];
  for (const c of [...parsed, ...grounded.map((g) => ({ type: null, title: '', note: '', url: g.url, groundTitle: g.title }))]) cands.push(c);

  const resolved = await Promise.all(cands.map(async (c) => ({ ...c, url: await verifier.resolve(c.url) })));
  const unique = [];
  for (const c of resolved) {
    const key = c.url && normalizeUrl(c.url);
    if (!key || seen.has(key)) continue;
    seen.add(key);
    unique.push({ ...c, url: key });
  }
  const checked = await Promise.all(unique.slice(0, 16).map(async (c) => ({ c, v: await verifier.verify(c.url) })));
  const out = [];
  for (const { c, v } of checked) {
    if (!v) continue;
    out.push({
      type: v.type,
      title: c.title || v.title || c.groundTitle || v.url,
      url: v.url,
      note: c.note || (v.author ? `Canal: ${v.author}` : ''),
      source: 'ai',
    });
    if (out.length >= max) break;
  }
  return out;
}

export function createSearch({ gemini, settings, verifier = createVerifier() }) {
  return async function searchMaterials({ board, lesson, extra, existing = [] }) {
    const r = await gemini.text(settings().searchModels, { prompt: searchPrompt({ board, lesson, extra }), tools: [{ google_search: {} }], temperature: 0.4 });
    const materials = await collectMaterials({ text: r.text, data: r.data, verifier, existing });
    return { materials, model: r.model };
  };
}
