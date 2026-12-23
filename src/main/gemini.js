// Cliente da API do Gemini (generateContent), usado só no processo principal.
// Tenta os modelos em ordem e passa ao próximo em erro 429, 404 ou 5xx.

const ENDPOINT = 'https://generativelanguage.googleapis.com/v1beta/models';

export class GeminiError extends Error {
  constructor(code, message, status) {
    super(message);
    this.code = code;
    this.status = status;
  }
}

export const MESSAGES = {
  no_key: 'Sem chave do Gemini. Cole sua chave em Ajustes para usar a IA.',
  invalid_key: 'A chave do Gemini não foi aceita. Confira se copiou a chave inteira em Ajustes.',
  quota: 'Limite de uso do Gemini atingido. Espere um pouco ou tente amanhã; o limite gratuito renova todo dia.',
  offline: 'Sem internet. Verifique a conexão e tente de novo.',
  blocked: 'A IA se recusou a responder esse pedido. Tente reformular.',
  bad_response: 'A IA respondeu num formato inesperado. Tente de novo.',
  unavailable: 'O Gemini está indisponível agora. Tente de novo em alguns minutos.',
};

const err = (code, status) => new GeminiError(code, MESSAGES[code], status);

// Decide o que fazer com uma resposta de erro da API.
export function classifyError(status, body) {
  const text = JSON.stringify(body || {});
  const reason = body?.error?.details?.find?.((d) => d.reason)?.reason || '';
  if (reason === 'API_KEY_INVALID' || /API key not valid|API_KEY_INVALID|API key expired/i.test(text) || status === 401) return { fatal: err('invalid_key', status) };
  if (status === 403) {
    if (/leaked/i.test(text)) return { fatal: new GeminiError('invalid_key', 'Esta chave foi bloqueada pelo Google por ter vazado. Crie outra chave no AI Studio.', status) };
    if (/PERMISSION_DENIED|API_KEY|key/i.test(text)) return { fatal: err('invalid_key', status) };
    return { next: err('unavailable', status) };
  }
  if (status === 429) return { next: err('quota', status) };
  if (status === 404) return { next: err('unavailable', status) };
  if (status >= 500) return { next: err('unavailable', status) };
  if (status === 400 && /model.*not found|is not found|not supported for generateContent/i.test(text)) return { next: err('unavailable', status) };
  if (status === 400 && /response_?schema|response_?json_?schema|Unknown name|Invalid JSON payload/i.test(text)) return { schema: true, next: err('bad_response', status) };
  if (status === 400 && /FAILED_PRECONDITION|location is not supported/i.test(text)) return { fatal: new GeminiError('unavailable', 'O Gemini não está disponível para esta conta ou região.', status) };
  return { fatal: new GeminiError('bad_response', `Erro do Gemini (${status}): ${body?.error?.message || 'sem detalhes'}`, status) };
}

export class Gemini {
  constructor({ getKey, fetchImpl = globalThis.fetch, timeoutMs = 90000 }) {
    this.getKey = getKey;
    this.fetch = fetchImpl;
    this.timeoutMs = timeoutMs;
  }

  // body: corpo do generateContent. Devolve { data, model }.
  async generate(models, body) {
    const key = this.getKey();
    if (!key) throw err('no_key');
    let last = err('unavailable');
    let sawQuota = false;
    for (const model of models) {
      let res;
      try {
        res = await this.fetch(`${ENDPOINT}/${encodeURIComponent(model)}:generateContent`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json', 'x-goog-api-key': key },
          body: JSON.stringify(body),
          signal: AbortSignal.timeout(this.timeoutMs),
        });
      } catch (e) {
        if (e?.name === 'TimeoutError') { last = err('unavailable'); continue; }
        throw err('offline');
      }
      let data = null;
      try {
        data = await res.json();
      } catch {
        data = null;
      }
      if (res.ok) return { data, model };
      const c = classifyError(res.status, data);
      if (c.fatal) throw c.fatal;
      if (c.schema && body.generationConfig?.responseSchema) {
        // Alguns modelos pedem o schema no campo novo (responseJsonSchema).
        const { responseSchema, ...rest } = body.generationConfig;
        const retry = await this.generate([model], { ...body, generationConfig: { ...rest, responseJsonSchema: toJsonSchema(responseSchema) } }).catch((e) => e);
        if (!(retry instanceof Error)) return retry;
        last = retry;
        continue;
      }
      if (c.next.code === 'quota') sawQuota = true;
      last = c.next;
    }
    throw sawQuota ? err('quota') : last;
  }

  // parts: anexos extras (ex.: PDFs em inlineData) que vão antes do texto do pedido.
  async text(models, { system, prompt, history, temperature = 0.7, tools, parts = [] }) {
    const body = {
      contents: history || [{ role: 'user', parts: [...parts, { text: prompt }] }],
      generationConfig: { temperature },
    };
    if (system) body.systemInstruction = { parts: [{ text: system }] };
    if (tools) body.tools = tools;
    const { data, model } = await this.generate(models, body);
    return { text: extractText(data), data, model };
  }

  async json(models, { system, prompt, schema, temperature = 0.6, parts = [] }) {
    const body = {
      contents: [{ role: 'user', parts: [...parts, { text: prompt }] }],
      generationConfig: { temperature, responseMimeType: 'application/json', responseSchema: schema },
    };
    if (system) body.systemInstruction = { parts: [{ text: system }] };
    const { data } = await this.generate(models, body);
    const text = extractText(data);
    try {
      return JSON.parse(text.replace(/^```(?:json)?\s*|\s*```$/g, ''));
    } catch {
      throw err('bad_response');
    }
  }
}

export function extractText(data) {
  const cand = data?.candidates?.[0];
  if (!cand) {
    if (data?.promptFeedback?.blockReason) throw err('blocked');
    throw err('bad_response');
  }
  if (cand.finishReason === 'SAFETY' || cand.finishReason === 'PROHIBITED_CONTENT') throw err('blocked');
  const text = (cand.content?.parts || []).filter((p) => typeof p.text === 'string' && !p.thought).map((p) => p.text).join('');
  if (!text) throw err('bad_response');
  return text;
}

// Converte o schema no formato OpenAPI do Gemini (tipos em maiúsculas) para JSON Schema.
export function toJsonSchema(s) {
  if (Array.isArray(s)) return s.map(toJsonSchema);
  if (!s || typeof s !== 'object') return s;
  const out = {};
  for (const [k, v] of Object.entries(s)) {
    if (k === 'type' && typeof v === 'string') out.type = v.toLowerCase();
    else if (k === 'propertyOrdering') continue;
    else if (k === 'properties') out.properties = Object.fromEntries(Object.entries(v).map(([pk, pv]) => [pk, toJsonSchema(pv)]));
    else out[k] = toJsonSchema(v);
  }
  return out;
}
