/**
 * Mientras hay una capa abierta (canción, Teoría, editor) el fondo no recibe foco ni toques.
 * Recuerda hasta dónde habías bajado en la lista y vuelve ahí al cerrar la capa (no al inicio).
 */
import { $ } from '../core/dom.ts';

let yFondo = 0, habiaCapa = false;

export function sincronizarFondo(): void {
  const f = $('app'), hay = document.body.classList.contains('fija');
  if (f) f.inert = hay;
  if (hay && !habiaCapa) yFondo = window.scrollY;
  if (!hay && habiaCapa && window.scrollY !== yFondo) window.scrollTo(0, yFondo);
  habiaCapa = hay;
}

export function activarFondo(): void {
  new MutationObserver(sincronizarFondo).observe(document.body, { attributes: true, attributeFilter: ['class'] });
}
