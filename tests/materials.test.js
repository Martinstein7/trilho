import { test } from 'node:test';
import assert from 'node:assert/strict';
import { parseSearchText, groundingLinks, normalizeUrl, collectMaterials, createVerifier } from '../src/main/materials.js';

const text = `Aqui estão:
1. VIDEO | Curva do esquecimento explicada | https://www.youtube.com/watch?v=AAAAAAAAAAA | Visão geral em 8 min
- ARTIGO | Forgetting curve | https://en.wikipedia.org/wiki/Forgetting_curve | Texto de referência
PDF | Notas de aula | https://exemplo.edu/notas.pdf | Apostila
VIDEO | Inventado | https://www.youtube.com/watch?v=BBBBBBBBBBB | Não existe`;

test('lê as linhas do formato pedido', () => {
  const r = parseSearchText(text);
  assert.equal(r.length, 4);
  assert.deepEqual(r[1], { type: 'article', title: 'Forgetting curve', url: 'https://en.wikipedia.org/wiki/Forgetting_curve', note: 'Texto de referência' });
  assert.equal(r[2].type, 'pdf');
});

test('extrai links dos metadados da busca', () => {
  const data = { candidates: [{ groundingMetadata: { groundingChunks: [{ web: { uri: 'https://vertexaisearch.cloud.google.com/grounding-api-redirect/x', title: 'site.com' } }, { retrievedContext: {} }] } }] };
  assert.deepEqual(groundingLinks(data), [{ url: 'https://vertexaisearch.cloud.google.com/grounding-api-redirect/x', title: 'site.com' }]);
});

test('normaliza URLs e unifica vídeos do YouTube', () => {
  assert.equal(normalizeUrl('https://youtu.be/AAAAAAAAAAA?t=3'), 'https://www.youtube.com/watch?v=AAAAAAAAAAA');
  assert.equal(normalizeUrl('https://site.com/a/?utm_source=x#top'), 'https://site.com/a');
});

function fakeFetch(routes) {
  return async (url, opts = {}) => {
    const r = routes(url, opts);
    if (!r) throw new TypeError('fetch failed');
    return {
      ok: r.status < 400, status: r.status, url: r.url || url,
      headers: new Headers(r.headers || {}),
      json: async () => r.json,
      text: async () => r.body || '',
      body: null,
    };
  };
}

test('verifica cada link e descarta o que não abre', async () => {
  const verifier = createVerifier({
    fetchImpl: fakeFetch((url, opts) => {
      if (url.includes('oembed') && url.includes('AAAAAAAAAAA')) return { status: 200, json: { title: 'Vídeo real', author_name: 'Canal X' } };
      if (url.includes('oembed')) return { status: 404 };
      if (url.includes('grounding-api-redirect')) return opts.redirect === 'manual' ? { status: 302, headers: { location: 'https://site-real.org/pagina' } } : null;
      if (url === 'https://site-real.org/pagina') return { status: 200, headers: { 'content-type': 'text/html' }, body: '<title>Página real</title>' };
      if (url.includes('wikipedia')) return { status: 200, headers: { 'content-type': 'text/html; charset=utf-8' }, body: '<title>Forgetting curve - Wikipedia</title>' };
      if (url.endsWith('.pdf')) return { status: 404 };
      return null;
    }),
  });
  const data = { candidates: [{ groundingMetadata: { groundingChunks: [{ web: { uri: 'https://vertexaisearch.cloud.google.com/grounding-api-redirect/abc', title: 'site-real.org' } }] } }] };
  const out = await collectMaterials({ text, data, verifier, existing: ['https://en.wikipedia.org/wiki/Other'] });
  assert.deepEqual(out.map((m) => [m.type, m.title, m.url]), [
    ['video', 'Curva do esquecimento explicada', 'https://www.youtube.com/watch?v=AAAAAAAAAAA'],
    ['article', 'Forgetting curve', 'https://en.wikipedia.org/wiki/Forgetting_curve'],
    ['article', 'Página real', 'https://site-real.org/pagina'],
  ]);
});

test('não repete materiais que a aula já tem', async () => {
  const verifier = { resolve: async (u) => u, verify: async (u) => ({ type: 'article', title: 't', url: u }) };
  const out = await collectMaterials({ text: 'ARTIGO | A | https://a.com/x | n', data: {}, verifier, existing: ['https://a.com/x/'] });
  assert.equal(out.length, 0);
});
