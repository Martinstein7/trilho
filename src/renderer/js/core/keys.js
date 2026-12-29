// Atalhos de teclado: descrição ("Alt+ArrowLeft", "n", "?") e comparação com o evento.
// Sem DOM, para dar para testar.

const MODS = ['ctrl', 'alt', 'shift'];

// "Ctrl+Shift+K" -> { key: 'k', ctrl: true, alt: false, shift: true }
export function parseSpec(spec) {
  // A própria tecla pode ser + ("+" ou "Ctrl++").
  const parts = spec.endsWith('+') ? [...spec.slice(0, -1).split('+').filter(Boolean), '+'] : spec.split('+');
  const out = { key: '', ctrl: false, alt: false, shift: false };
  for (const p of parts) {
    const low = p.toLowerCase();
    if (MODS.includes(low) && parts.length > 1) out[low] = true;
    else out.key = p.length === 1 ? p.toLowerCase() : p;
  }
  return out;
}

// Teclas de símbolo (?, [, ]) já dependem do Shift do teclado: não exigem nem proíbem Shift.
const isSymbol = (key) => key.length === 1 && !/[a-z0-9 ]/i.test(key);

export function matches(event, spec) {
  const s = typeof spec === 'string' ? parseSpec(spec) : spec;
  const key = event.key?.length === 1 ? event.key.toLowerCase() : event.key;
  if (key !== s.key) return false;
  if (!!(event.ctrlKey || event.metaKey) !== s.ctrl) return false;
  if (!!event.altKey !== s.alt) return false;
  if (!isSymbol(s.key) && !!event.shiftKey !== s.shift) return false;
  return true;
}

// Digitando num campo: atalhos de uma tecla não valem (só Esc e combinações com Ctrl).
export function isTyping(target) {
  if (!target || typeof target.closest !== 'function') return false;
  return !!target.closest('input, textarea, select, [contenteditable=""], [contenteditable="true"], webview, iframe');
}

export function allowedWhileTyping(spec) {
  const s = typeof spec === 'string' ? parseSpec(spec) : spec;
  return s.ctrl || s.key === 'Escape';
}

const NAMES = { ' ': 'Espaço', ArrowLeft: '←', ArrowRight: '→', ArrowUp: '↑', ArrowDown: '↓', Escape: 'Esc', Enter: 'Enter' };

// "Alt+ArrowLeft" -> ['Alt', '←'] (cada parte vira um <kbd>)
export function keyLabel(spec) {
  const s = parseSpec(spec);
  const parts = [];
  if (s.ctrl) parts.push('Ctrl');
  if (s.alt) parts.push('Alt');
  if (s.shift) parts.push('Shift');
  parts.push(NAMES[s.key] ?? (s.key.length === 1 ? s.key.toUpperCase() : s.key));
  return parts;
}

// Primeiro atalho que casa com o evento, olhando as listas da mais recente para a mais antiga.
export function findShortcut(event, groups) {
  const typing = isTyping(event.target);
  for (let g = groups.length - 1; g >= 0; g -= 1) {
    for (const sc of groups[g].items) {
      // Sem run: aparece só na ajuda (o atalho é tratado em outro lugar, ex.: Ctrl+K).
      if (!sc.run || (sc.when && !sc.when())) continue;
      for (const spec of sc.keys) {
        if (typing && !allowedWhileTyping(spec)) continue;
        if (matches(event, spec)) return sc;
      }
    }
  }
  return null;
}
