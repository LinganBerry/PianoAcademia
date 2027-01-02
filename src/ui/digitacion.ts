// Recordatorio para armar escalas: fórmulas y reglas básicas de dedos. Sin sonido ni datos guardados.
import { el } from '../core/dom.ts';
import type { ModuloDigitacion } from '../types';

const TARJETAS: ReadonlyArray<readonly [string, readonly string[]]> = [
  ['Para recordar', ['T = tono, S = semitono', 'Cada letra sale una sola vez: C D E F G A B']],
  ['Dedos', ['El pulgar evita las teclas negras', 'Alterna grupos de 3 (1-2-3) y de 4 (1-2-3-4)', 'Do mayor, derecha: 123 12345 · izquierda: 54321 321', 'Si empieza en negra, usa 2, 3 o 4 y entra el pulgar en la primera blanca']]
];

const NS = 'http://www.w3.org/2000/svg';
const svg = (tag: string, a: Record<string, string | number>, texto = ''): SVGElement => {
  const e = document.createElementNS(NS, tag); for (const [k, v] of Object.entries(a)) e.setAttribute(k, String(v)); e.textContent = texto; return e;
};
/** Escalas de ejemplo: semitonos desde Do y dedos de la mano derecha. */
const ESCALAS = [
  ['C mayor', 'T T S T T T S', [0, 2, 4, 5, 7, 9, 11, 12]],
  ['C menor natural', 'T S T T S T T', [0, 2, 3, 5, 7, 8, 10, 12]],
  ['C menor armónica', 'la natural con la 7.ª subida', [0, 2, 3, 5, 7, 8, 11, 12]]
] as const;
const DEDOS = [1, 2, 3, 1, 2, 3, 4, 5];

function dibujo(nombre: string, notas: readonly number[]): SVGElement {
  const s = svg('svg', { viewBox: '0 0 320 130', width: '100%', role: 'img', 'aria-label': nombre });
  const marca = (midi: number, x: number, y: number, color: string, tinta: string): void => {
    const i = notas.indexOf(midi); if (i < 0) return;
    s.append(svg('circle', { cx: x, cy: y, r: 11, fill: color }), svg('text', { x, y: y + 5, fill: tinta, 'font-size': 14, 'font-weight': 700, 'text-anchor': 'middle' }, String(DEDOS[i])));
  };
  [0, 2, 4, 5, 7, 9, 11, 12].forEach((m, i) => {
    s.append(svg('rect', { x: i * 40, y: 0, width: 39, height: 110, rx: 4, fill: '#fffdf8', stroke: '#8d857a' }),
      svg('text', { x: i * 40 + 20, y: 126, 'font-size': 13, fill: 'currentColor', 'text-anchor': 'middle' }, 'CDEFGABC'.charAt(i)));
    marca(m, i * 40 + 20, 88, '#a8432c', '#fff');
  });
  for (const [p, m] of [[1, 1], [2, 3], [4, 6], [5, 8], [6, 10]] as const) {
    s.append(svg('rect', { x: p * 40 - 12, y: 0, width: 24, height: 64, rx: 3, fill: '#2a2620' }));
    marca(m, p * 40, 48, '#e9b45c', '#2a2620');
  }
  return s;
}

export const digitacion: ModuloDigitacion = {
  abrir(caja, volver, inicio) {
    const tono = inicio ? ' · hoy: ' + (['Do', 'Re♭', 'Re', 'Mi♭', 'Mi', 'Fa', 'Fa♯', 'Sol', 'La♭', 'La', 'Si♭', 'Si'][inicio.pc] ?? '') + ' ' + inicio.modo : '';
    caja.replaceChildren(
      el('div', { className: 'cbarra' }, el('button', { type: 'button', onclick: volver }, '← Volver'), el('span', { className: 'ctitulo' }, 'Armar escalas' + tono)),
      el('div', { className: 'ccuerpo' }, ...ESCALAS.map(([t, f, n]) => el('div', { className: 'parte' }, el('h3', {}, t), el('p', {}, f), dibujo(t, n))),
        ...TARJETAS.map(([t, l]) => el('div', { className: 'parte' }, el('h3', {}, t), ...l.map(x => el('p', {}, x))))));
    caja.scrollTop = 0; caja.focus({ preventScroll: true });
  },
  atras: () => false
};
