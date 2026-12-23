import { test } from 'node:test';
import assert from 'node:assert/strict';
import { youtubeId, guessType } from '../src/renderer/js/core/media.js';

test('reconhece formatos de link do YouTube', () => {
  const id = 'dQw4w9WgXcQ';
  for (const u of [
    `https://www.youtube.com/watch?v=${id}`,
    `https://youtube.com/watch?v=${id}&t=30s`,
    `https://youtu.be/${id}`,
    `https://www.youtube.com/shorts/${id}`,
    `https://www.youtube.com/embed/${id}`,
    `https://m.youtube.com/watch?v=${id}`,
  ]) assert.equal(youtubeId(u), id, u);
});

test('rejeita o que não é vídeo do YouTube', () => {
  assert.equal(youtubeId('https://www.youtube.com/results?search_query=x'), null);
  assert.equal(youtubeId('https://evil.com/watch?v=dQw4w9WgXcQ'), null);
  assert.equal(youtubeId('não é url'), null);
});

test('adivinha o tipo do material pelo link', () => {
  assert.equal(guessType('https://youtu.be/dQw4w9WgXcQ'), 'video');
  assert.equal(guessType('https://site.com/a.pdf'), 'pdf');
  assert.equal(guessType('https://site.com/artigo'), 'article');
});
