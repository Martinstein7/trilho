// Contraste de cores (WCAG): cor do texto sobre a linha e cor da linha quando vira texto.

export const INK_DARK = '#16181d';
export const INK_LIGHT = '#ffffff';
export const SURFACES = { light: ['#ffffff', '#f6f5f1', '#eeece6'], dark: ['#1b1d21', '#121316', '#0d0e10'] };

export function hexToRgb(hex) {
  const h = hex.replace('#', '');
  const n = parseInt(h.length === 3 ? h.split('').map((c) => c + c).join('') : h, 16);
  return [(n >> 16) & 255, (n >> 8) & 255, n & 255];
}

export function rgbToHex([r, g, b]) {
  return `#${[r, g, b].map((v) => Math.round(Math.min(255, Math.max(0, v))).toString(16).padStart(2, '0')).join('')}`;
}

export function luminance(hex) {
  const [r, g, b] = hexToRgb(hex).map((v) => {
    const c = v / 255;
    return c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4;
  });
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
}

export function contrast(a, b) {
  const [l1, l2] = [luminance(a), luminance(b)].sort((x, y) => y - x);
  return (l1 + 0.05) / (l2 + 0.05);
}

// Texto claro ou escuro sobre a cor da linha: o que der mais contraste.
export function onColor(bg) {
  return contrast(bg, INK_LIGHT) >= contrast(bg, INK_DARK) ? INK_LIGHT : INK_DARK;
}

function mix(hex, target, t) {
  const a = hexToRgb(hex);
  const b = hexToRgb(target);
  return rgbToHex(a.map((v, i) => v + (b[i] - v) * t));
}

// Cor da linha usada como texto: escurece (tema claro) ou clareia (tema escuro)
// o mínimo necessário para chegar a 4,5:1 em todas as superfícies do tema.
export function lineTextColor(line, theme = 'light') {
  const surfaces = SURFACES[theme];
  const target = theme === 'dark' ? '#ffffff' : '#000000';
  for (let t = 0; t <= 1.0001; t += 0.02) {
    const c = mix(line, target, t);
    if (surfaces.every((s) => contrast(c, s) >= 4.5)) return c;
  }
  return theme === 'dark' ? '#ffffff' : '#000000';
}

// Variáveis CSS de uma linha para o tema atual.
export function lineVars(line, theme = 'light') {
  return { '--line': line, '--on-line': onColor(line), '--line-text': lineTextColor(line, theme) };
}
