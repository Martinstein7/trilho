import { test } from 'node:test';
import assert from 'node:assert/strict';
import { Gemini, classifyError, toJsonSchema } from '../src/main/gemini.js';

const ok = (text) => ({ ok: true, status: 200, json: async () => ({ candidates: [{ content: { parts: [{ text }] }, finishReason: 'STOP' }] }) });
const fail = (status, body = {}) => ({ ok: false, status, json: async () => body });

function fakeFetch(responses) {
  const calls = [];
  const fn = async (url, opts) => {
    calls.push({ url, body: JSON.parse(opts.body), key: opts.headers['x-goog-api-key'] });
    const r = responses.shift();
    if (r instanceof Error) throw r;
    return r;
  };
  fn.calls = calls;
  return fn;
}

test('sem chave dá erro no_key sem chamar a API', async () => {
  const f = fakeFetch([]);
  const g = new Gemini({ getKey: () => null, fetchImpl: f });
  await assert.rejects(g.text(['m1'], { prompt: 'oi' }), { code: 'no_key' });
  assert.equal(f.calls.length, 0);
});

test('passa ao próximo modelo em 429, 404 e 5xx', async () => {
  const f = fakeFetch([fail(429), fail(404), fail(503), ok('resposta')]);
  const g = new Gemini({ getKey: () => 'k', fetchImpl: f });
  const r = await g.text(['a', 'b', 'c', 'd'], { prompt: 'oi' });
  assert.equal(r.text, 'resposta');
  assert.equal(r.model, 'd');
  assert.deepEqual(f.calls.map((c) => c.url.match(/models\/(\w+):/)[1]), ['a', 'b', 'c', 'd']);
  assert.equal(f.calls[0].key, 'k');
});

test('todos com 429 vira erro de limite', async () => {
  const g = new Gemini({ getKey: () => 'k', fetchImpl: fakeFetch([fail(429), fail(500)]) });
  await assert.rejects(g.text(['a', 'b'], { prompt: 'x' }), { code: 'quota' });
});

test('chave inválida para na hora', async () => {
  const body = { error: { code: 400, message: 'API key not valid. Please pass a valid API key.', status: 'INVALID_ARGUMENT', details: [{ reason: 'API_KEY_INVALID' }] } };
  const f = fakeFetch([fail(400, body), ok('nunca')]);
  const g = new Gemini({ getKey: () => 'k', fetchImpl: f });
  await assert.rejects(g.text(['a', 'b'], { prompt: 'x' }), { code: 'invalid_key' });
  assert.equal(f.calls.length, 1);
});

test('sem internet vira erro offline', async () => {
  const g = new Gemini({ getKey: () => 'k', fetchImpl: fakeFetch([new TypeError('fetch failed')]) });
  await assert.rejects(g.text(['a'], { prompt: 'x' }), { code: 'offline' });
});

test('json envia schema e interpreta a resposta', async () => {
  const f = fakeFetch([ok('{"a": 1}')]);
  const g = new Gemini({ getKey: () => 'k', fetchImpl: f });
  const r = await g.json(['a'], { prompt: 'x', schema: { type: 'OBJECT', properties: { a: { type: 'INTEGER' } } } });
  assert.deepEqual(r, { a: 1 });
  assert.equal(f.calls[0].body.generationConfig.responseMimeType, 'application/json');
  assert.equal(f.calls[0].body.generationConfig.responseSchema.type, 'OBJECT');
});

test('se o modelo recusar responseSchema, tenta responseJsonSchema', async () => {
  const f = fakeFetch([fail(400, { error: { message: 'Invalid JSON payload received. Unknown name "responseSchema"' } }), ok('{"a": 2}')]);
  const g = new Gemini({ getKey: () => 'k', fetchImpl: f });
  const r = await g.json(['a'], { prompt: 'x', schema: { type: 'OBJECT', properties: { a: { type: 'INTEGER' } } } });
  assert.deepEqual(r, { a: 2 });
  assert.equal(f.calls[1].body.generationConfig.responseJsonSchema.type, 'object');
  assert.equal(f.calls[1].body.generationConfig.responseSchema, undefined);
});

test('resposta bloqueada', async () => {
  const g = new Gemini({ getKey: () => 'k', fetchImpl: fakeFetch([{ ok: true, status: 200, json: async () => ({ promptFeedback: { blockReason: 'SAFETY' } }) }]) });
  await assert.rejects(g.text(['a'], { prompt: 'x' }), { code: 'blocked' });
});

test('classifyError e toJsonSchema', () => {
  assert.equal(classifyError(403, { error: { message: 'Your API key was reported as leaked.' } }).fatal.code, 'invalid_key');
  assert.equal(classifyError(500, {}).next.code, 'unavailable');
  assert.deepEqual(toJsonSchema({ type: 'ARRAY', items: { type: 'STRING' } }), { type: 'array', items: { type: 'string' } });
});

test('anexos (PDF em inlineData) vão antes do texto do pedido', async () => {
  const f = fakeFetch([ok('{"a": 3}')]);
  const g = new Gemini({ getKey: () => 'k', fetchImpl: f });
  const pdf = { inlineData: { mimeType: 'application/pdf', data: 'JVBERg==' } };
  await g.json(['a'], { prompt: 'tarefa', schema: { type: 'OBJECT', properties: { a: { type: 'INTEGER' } } }, parts: [pdf] });
  assert.deepEqual(f.calls[0].body.contents[0].parts, [pdf, { text: 'tarefa' }]);
});
