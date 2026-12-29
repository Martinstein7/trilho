// Trechos relevantes dos materiais para cada pedido à IA (economia de cota).
// Divide o texto em pedaços, pontua cada um contra o pedido (BM25, local, sem chamar a IA)
// e escolhe os melhores dentro de um orçamento, garantindo um trecho para cada ponto essencial.

const STOP = new Set(`a o e é de do da dos das em no na nos nas um uma uns umas para pra por pelo pela pelos pelas com sem que
se ao aos à às ou como mais menos muito muita muitos muitas seu sua seus suas ele ela eles elas isso isto esse essa esses essas
este esta estes estas são ser foi era há tem ter não sim também já quando onde qual quais sobre entre até depois antes cada
the of and to in is for on with it as by an be are this that`.split(/\s+/).map((w) => w.normalize('NFD').replace(/[\u0300-\u036f]/g, '')));

// Separa os trechos de um mesmo material no texto enviado.
export const SEP = '\n\n[…]\n\n';

const norm = (s) => String(s || '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase();

// Palavras com significado, reduzidas ao começo (fotossíntese e fotossintéticos viram "fotoss").
export function terms(text) {
  return norm(text).split(/[^a-z0-9]+/).filter((w) => w.length > 2 && !STOP.has(w)).map((w) => (w.length > 6 ? w.slice(0, 6) : w));
}

// Pedaços de até `size` caracteres, respeitando parágrafos e frases.
export function chunkText(text, size = 1200) {
  const out = [];
  let cur = '';
  const flush = () => { if (cur.trim()) out.push(cur.trim()); cur = ''; };
  for (const raw of String(text || '').split(/\n\s*\n/)) {
    const p = raw.trim();
    if (!p) continue;
    if (p.length > size) {
      flush();
      for (const s of p.split(/(?<=[.!?;:])\s+/)) {
        if (s.length > size) {
          flush();
          for (let i = 0; i < s.length; i += size) out.push(s.slice(i, i + size));
        } else if (cur.length + s.length + 1 > size) {
          flush();
          cur = s;
        } else {
          cur = cur ? `${cur} ${s}` : s;
        }
      }
      flush();
    } else if (cur.length + p.length + 2 > size) {
      flush();
      cur = p;
    } else {
      cur = cur ? `${cur}\n\n${p}` : p;
    }
  }
  flush();
  return out;
}

// BM25 de cada pedaço contra os termos do pedido (termos repetidos pesam mais).
export function scoreChunks(docs, queryTerms, { k1 = 1.2, b = 0.75 } = {}) {
  const n = docs.length;
  if (!n || !queryTerms.length) return docs.map(() => 0);
  const avg = docs.reduce((s, d) => s + d.length, 0) / n || 1;
  const weight = new Map();
  for (const t of queryTerms) weight.set(t, (weight.get(t) || 0) + 1);
  const tfs = docs.map((d) => { const m = new Map(); for (const t of d) m.set(t, (m.get(t) || 0) + 1); return m; });
  const idf = new Map();
  for (const t of weight.keys()) {
    const df = tfs.reduce((s, m) => s + (m.has(t) ? 1 : 0), 0);
    idf.set(t, Math.log(1 + (n - df + 0.5) / (df + 0.5)));
  }
  return tfs.map((m, i) => {
    let score = 0;
    for (const [t, w] of weight) {
      const tf = m.get(t);
      if (tf) score += w * idf.get(t) * (tf * (k1 + 1)) / (tf + k1 * (1 - b + (b * docs[i].length) / avg));
    }
    return score;
  });
}

// pool: [{ text }]; query: { text, points: [] }. Devolve os índices escolhidos.
export function selectExcerpts(pool, query, budget) {
  const docs = pool.map((c) => terms(c.text));
  const chosen = new Set();
  let used = 0;
  const take = (i) => {
    // O separador entre trechos também conta no orçamento.
    if (i < 0 || chosen.has(i)) return;
    const cost = pool[i].text.length + SEP.length;
    if (used + cost > budget) return;
    chosen.add(i);
    used += cost;
  };
  const best = (scores) => scores.reduce((bi, s, i) => (s > 0 && (bi < 0 || s > scores[bi]) ? i : bi), -1);
  // Um trecho por ponto essencial, primeiro.
  for (const p of query.points || []) take(best(scoreChunks(docs, terms(p))));
  // Depois os mais ligados ao pedido inteiro.
  const scores = scoreChunks(docs, terms(query.text));
  for (const i of scores.map((s, i) => i).sort((a, b) => scores[b] - scores[a])) {
    if (scores[i] <= 0) break;
    take(i);
  }
  // Nada a ver com o pedido: o começo de cada material, alternando entre eles.
  if (!chosen.size) {
    const byKey = new Map();
    pool.forEach((c, i) => { if (!byKey.has(c.key)) byKey.set(c.key, []); byKey.get(c.key).push(i); });
    const queues = [...byKey.values()];
    for (let round = 0; queues.some((q) => q.length > round); round += 1) for (const q of queues) if (q[round] !== undefined) take(q[round]);
  }
  return chosen;
}

