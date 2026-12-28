// Recordatorio para armar escalas: fórmulas y reglas básicas de dedos. Sin sonido ni datos guardados.
import { el } from '../core/dom.ts';
import type { ModuloDigitacion } from '../types';

const TARJETAS: ReadonlyArray<readonly [string, readonly string[]]> = [
  ['Fórmulas (T = tono, S = semitono)', ['Mayor: T T S T T T S', 'Menor natural: T S T T S T T', 'Menor armónica: la natural con la 7.ª subida', 'Cada letra sale una sola vez: C D E F G A B']],
  ['Dedos', ['El pulgar evita las teclas negras', 'Alterna grupos de 3 (1-2-3) y de 4 (1-2-3-4)', 'Do mayor, derecha: 123 12345 · izquierda: 54321 321', 'Si empieza en negra, usa 2, 3 o 4 y entra el pulgar en la primera blanca']]
];

export const digitacion: ModuloDigitacion = {
  abrir(caja, volver, inicio) {
    const tono = inicio ? ' · hoy: ' + (['Do', 'Re♭', 'Re', 'Mi♭', 'Mi', 'Fa', 'Fa♯', 'Sol', 'La♭', 'La', 'Si♭', 'Si'][inicio.pc] ?? '') + ' ' + inicio.modo : '';
    caja.replaceChildren(
      el('div', { className: 'cbarra' }, el('button', { type: 'button', onclick: volver }, '← Volver'), el('span', { className: 'ctitulo' }, 'Armar escalas' + tono)),
      el('div', { className: 'ccuerpo' }, ...TARJETAS.map(([t, l]) => el('div', { className: 'parte' }, el('h3', {}, t), ...l.map(x => el('p', {}, x))))));
    caja.scrollTop = 0; caja.focus({ preventScroll: true });
  },
  atras: () => false
};
