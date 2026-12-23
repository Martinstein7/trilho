import { test } from 'node:test';
import assert from 'node:assert/strict';
import { contrast, onColor, lineTextColor, lineVars, SURFACES } from '../src/renderer/js/core/contrast.js';
import { LINE_COLORS } from '../src/renderer/js/core/model.js';

test('contraste conhecido: preto e branco 21:1', () => {
  assert.equal(Math.round(contrast('#000000', '#ffffff')), 21);
});

for (const color of LINE_COLORS) {
  test(`linha ${color}: texto sobre a linha com 4,5:1 ou mais`, () => {
    assert.ok(contrast(color, onColor(color)) >= 4.5, `${color} com ${onColor(color)}: ${contrast(color, onColor(color)).toFixed(2)}`);
  });
  test(`linha ${color}: cor como texto legível nos dois temas`, () => {
    for (const theme of ['light', 'dark']) {
      const c = lineTextColor(color, theme);
      for (const s of SURFACES[theme]) assert.ok(contrast(c, s) >= 4.5, `${color} em ${theme} sobre ${s}: ${contrast(c, s).toFixed(2)}`);
    }
  });
}

test('cores claras pedem texto escuro', () => {
  assert.equal(onColor('#E8A317'), '#16181d');
  assert.equal(lineVars('#E8A317')['--on-line'], '#16181d');
  assert.equal(lineVars('#1B6FD1')['--on-line'], '#ffffff');
});
