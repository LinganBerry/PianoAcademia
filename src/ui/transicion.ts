/** Cambio suave entre pantallas de una misma capa: antes de redibujar, `cambiar(caja)` marca la capa y lo nuevo entra con fade + pequeño slide (CSS `.cambia`). */
const sinMovimiento = (): boolean => { try { return matchMedia('(prefers-reduced-motion: reduce)').matches; } catch { return true; } };
const reloj = new WeakMap<HTMLElement, number>();

export function cambiar(caja: HTMLElement): void {
  if (caja.hidden || !caja.childElementCount || sinMovimiento()) return;     // al abrir la capa ya entra con su propia animación
  window.clearTimeout(reloj.get(caja));
  caja.classList.add('cambia');
  reloj.set(caja, window.setTimeout(() => caja.classList.remove('cambia'), 420));
}
