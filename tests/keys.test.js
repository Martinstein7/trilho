import { test } from 'node:test';
import assert from 'node:assert/strict';
import { parseSpec, matches, isTyping, keyLabel, findShortcut } from '../src/renderer/js/core/keys.js';

const ev = (key, mods = {}, target = null) => ({ key, ctrlKey: false, altKey: false, shiftKey: false, metaKey: false, target, ...mods });
const field = { closest: (sel) => (sel.includes('textarea') ? {} : null) };
const plain = { closest: () => null };

test('descrição vira tecla e modificadores', () => {
  assert.deepEqual(parseSpec('Alt+ArrowLeft'), { key: 'ArrowLeft', ctrl: false, alt: true, shift: false });
  assert.deepEqual(parseSpec('Ctrl+K'), { key: 'k', ctrl: true, alt: false, shift: false });
  assert.equal(parseSpec('n').key, 'n');
  assert.deepEqual(parseSpec('+'), { key: '+', ctrl: false, alt: false, shift: false });
  assert.deepEqual(parseSpec('Ctrl++'), { key: '+', ctrl: true, alt: false, shift: false });
});

test('letra casa sem modificadores e ignora maiúscula do Caps Lock', () => {
  assert.ok(matches(ev('n'), 'n'));
  assert.ok(!matches(ev('n', { ctrlKey: true }), 'n'));
  assert.ok(!matches(ev('N', { shiftKey: true }), 'n'));
  assert.ok(matches(ev('K', { ctrlKey: true }), 'Ctrl+K'));
  assert.ok(matches(ev('k', { metaKey: true }), 'Ctrl+K'));
});

test('símbolos não dependem do Shift', () => {
  assert.ok(matches(ev('?', { shiftKey: true }), '?'));
  assert.ok(matches(ev('['), '['));
});

test('digitando num campo só valem Esc e Ctrl', () => {
  assert.ok(isTyping(field));
  assert.ok(!isTyping(plain));
  const groups = [{ items: [{ keys: ['n'], run: 'notas' }, { keys: ['Escape'], run: 'sair' }, { keys: ['Ctrl+1'], run: 'inicio' }] }];
  assert.equal(findShortcut(ev('n', {}, field), groups), null);
  assert.equal(findShortcut(ev('n', {}, plain), groups).run, 'notas');
  assert.equal(findShortcut(ev('Escape', {}, field), groups).run, 'sair');
  assert.equal(findShortcut(ev('1', { ctrlKey: true }, field), groups).run, 'inicio');
});

test('a lista mais recente vence e "when" desliga o atalho', () => {
  let on = false;
  const groups = [
    { items: [{ keys: ['1'], run: 'velho' }] },
    { items: [{ keys: ['1'], run: 'novo', when: () => on }] },
  ];
  assert.equal(findShortcut(ev('1'), groups).run, 'velho');
  on = true;
  assert.equal(findShortcut(ev('1'), groups).run, 'novo');
});

test('rótulo legível', () => {
  assert.deepEqual(keyLabel('Alt+ArrowRight'), ['Alt', '→']);
  assert.deepEqual(keyLabel(' '), ['Espaço']);
  assert.deepEqual(keyLabel('n'), ['N']);
});
