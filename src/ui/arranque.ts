/** Cosas de arranque que no son de ninguna pantalla en particular. */
import { requerir } from '../core/dom.ts';

/** Vibración corta al tocar (Android; el iPhone no la permite y simplemente no vibra). */
export function activarVibracionClic(): void {
  document.addEventListener('click', e => {
    const b = e.target instanceof Element ? e.target.closest('button') : null;
    if (!b) return;
    try { navigator.vibrate?.(Number(b.dataset['h']) || 10); } catch { /* nada */ }
  });
}

/** Franja de 12 tonos (los mismos colores de las pastillas): C, C#, D … B. */
export function pintarFranja(): void {
  const franja = requerir('franja');
  for (let i = 0; i < 12; i++) {
    const seg = document.createElement('span');
    seg.style.setProperty('--h', String(i * 30));
    seg.style.setProperty('--s', '34%');
    franja.append(seg);
  }
}

/**
 * Pide que el navegador no borre la copia guardada si falta espacio. Solo con la app instalada:
 * ahí Chrome lo concede sin preguntar (y Firefox no muestra un aviso con la página en pestaña).
 */
export function pedirPersistenciaSiInstalada(): void {
  const pedir = (): void => {
    try { void navigator.storage?.persisted().then(ya => ya || navigator.storage.persist()).catch(() => { /* nada */ }); } catch { /* nada */ }
  };
  const instalada = (typeof matchMedia === 'function' && matchMedia('(display-mode: standalone)').matches) || (navigator as Navigator & { standalone?: boolean }).standalone === true;
  if (instalada) pedir();
  addEventListener('appinstalled', pedir);
}

/** Modo offline: sw.js guarda la página y las canciones en el dispositivo (con internet siempre manda lo más nuevo). */
export function registrarServiceWorker(): void {
  if ('serviceWorker' in navigator) addEventListener('load', () => { navigator.serviceWorker.register('/sw.js').catch(() => { /* nada */ }); });
}
