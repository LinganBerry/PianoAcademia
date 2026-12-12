/** Dibuja la hoja de acordes: cada acorde queda justo encima de la sílaba donde cambia. */
import { el } from '../core/dom.ts';
import type { LineaHoja } from '../types';

export function dibujarHoja(lineas: readonly LineaHoja[]): HTMLElement {
  return el('div', { className: 'hoja' }, lineas.map(l => l.t === 'v' ? el('div', { className: 'hv' })
    : l.t === 's' ? el('h3', { className: 'hs' }, l.x)
    : el('div', { className: 'hl' + (l.conAc ? ' con-ac' : '') }, l.segs.map(s => el('span', { className: 'sg' }, s.ac && el('b', { className: 'ac' }, s.ac), el('span', { className: 'tx' }, s.tx))))));
}
