/** Color por tono: misma nota = mismo matiz; el menor, más frío (hacia azul) y más apagado. */
import { el, type Hijo } from '../core/dom.ts';

export const NOTAS: Readonly<Record<string, number>> = { C: 0, 'C#': 1, Db: 1, D: 2, 'D#': 3, Eb: 3, E: 4, F: 5, 'F#': 6, Gb: 6, G: 7, 'G#': 8, Ab: 8, A: 9, 'A#': 10, Bb: 10, B: 11 };
const TONO_RE = /^([A-G][#b]?)(m?)/;

export const posTono = (k: string | undefined): number => {
  const m = TONO_RE.exec(k ?? '');
  return m ? (NOTAS[m[1] ?? ''] ?? 0) * 2 + (m[2] ? 1 : 0) : 99;
};

export function colorear<T extends HTMLElement>(nodo: T, tono: string | undefined): T {
  const m = TONO_RE.exec(tono ?? '');
  if (!m) return nodo;
  let h = (NOTAS[m[1] ?? ''] ?? 0) * 30;
  if (m[2]) h = (h + (((220 - h + 540) % 360) - 180) * 0.2 + 360) % 360;
  nodo.style.setProperty('--h', String(Math.round(h)));
  nodo.style.setProperty('--s', m[2] ? '22%' : '34%');
  return nodo;
}

export const rotulo = (t: string | undefined): Hijo[] => {
  const m = TONO_RE.exec(t ?? '');
  return m ? [m[1], m[2] ? el('small', {}, 'm') : false] : [t || '—'];
};
export const pastilla = (t: string | undefined): HTMLSpanElement => colorear(el('span', { className: 'tono' }, ...rotulo(t)), t);
