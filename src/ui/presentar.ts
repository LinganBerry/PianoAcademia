/** Modo presentación: la letra a pantalla completa con desplazamiento automático de velocidad ajustable. */
import { el } from '../core/dom';
import type { CancionPublica, LineaHoja } from '../types';
import { dibujarHoja } from './hoja-vista';

interface Presentacion { capa: HTMLElement; tecla: (e: KeyboardEvent) => void; raf: number }
interface Preferencias { vel: number; tam: number; ac: boolean }

const CLAVE = 'repertorio-presentar';
const lim = (v: number, a: number, b: number): number => Math.max(a, Math.min(b, v));
let presentando: Presentacion | null = null;

export function cerrarPresentar(): void {
  if (!presentando) return;
  const p = presentando; presentando = null;
  cancelAnimationFrame(p.raf); document.removeEventListener('keydown', p.tecla, true);
  p.capa.remove(); document.body.classList.remove('presentando');
  if (document.fullscreenElement) document.exitFullscreen().catch(() => { /* nada */ });
}

function leerPreferencias(): Preferencias {
  const pref: Preferencias = { vel: 28, tam: 30, ac: true };
  try { Object.assign(pref, JSON.parse(localStorage.getItem(CLAVE) ?? '{}')); } catch { /* sin preferencias guardadas */ }
  pref.vel = lim(Number(pref.vel) || 28, 5, 150);
  pref.tam = lim(Number(pref.tam) || 30, 16, 72);
  return pref;
}

export function presentar(c: Pick<CancionPublica, 'titulo'>, hoja: readonly LineaHoja[]): void {
  cerrarPresentar();
  const pref = leerPreferencias();
  const guardar = (): void => { try { localStorage.setItem(CLAVE, JSON.stringify(pref)); } catch { /* nada */ } };
  const est = { pausado: true, pausaHasta: 0, pos: 0, ult: 0 };
  const cuerpo = el('div', { className: 'pr-texto', tabIndex: -1 }, el('h2', {}, c.titulo), dibujarHoja(hoja), el('div', { className: 'pr-fin' }));
  const etVel = el('span', { className: 'pr-vel', 'aria-live': 'polite', title: 'Velocidad' });
  const bPausa = el('button', { type: 'button', className: 'pr-pausa', title: 'Pausa o seguir (Espacio)' }, '');
  const bAc = el('button', { type: 'button', 'aria-pressed': 'true', 'aria-label': 'Acordes', title: 'Mostrar u ocultar los acordes' }, 'Ac');
  const capa = el('div', { className: 'presentar', rol: 'dialog', 'aria-modal': 'true', 'aria-label': 'Presentación: ' + c.titulo });
  const pintar = (): void => {
    capa.style.setProperty('--pr-tam', pref.tam + 'px'); capa.classList.toggle('sin-ac', !pref.ac);
    bAc.setAttribute('aria-pressed', String(pref.ac)); etVel.textContent = String(Math.round(pref.vel));
    bPausa.textContent = est.pausado ? '▶' : '⏸'; bPausa.setAttribute('aria-label', est.pausado ? 'Seguir' : 'Pausa');
  };
  const alternar = (): void => { est.pausado = !est.pausado; est.pos = cuerpo.scrollTop; pintar(); };
  const vel = (d: number): void => { pref.vel = lim(pref.vel + d, 5, 150); guardar(); pintar(); };
  const tam = (d: number): void => { pref.tam = lim(pref.tam + d, 16, 72); guardar(); pintar(); };
  bPausa.onclick = alternar;
  bAc.onclick = () => { pref.ac = !pref.ac; guardar(); pintar(); };
  capa.append(
    el('div', { className: 'pr-barra' },
      el('button', { type: 'button', 'aria-label': 'Cerrar (Esc)', title: 'Cerrar (Esc)', onclick: cerrarPresentar }, '✕'), bPausa,
      el('button', { type: 'button', 'aria-label': 'Más lento', onclick: () => vel(-5) }, '−'), etVel,
      el('button', { type: 'button', 'aria-label': 'Más rápido', onclick: () => vel(5) }, '+'),
      el('button', { type: 'button', 'aria-label': 'Letra más chica', onclick: () => tam(-3) }, 'A−'),
      el('button', { type: 'button', 'aria-label': 'Letra más grande', onclick: () => tam(3) }, 'A+'), bAc),
    cuerpo);
  // Tocar el texto pausa o sigue. Mover la letra con el dedo o la rueda la deja quieta un momento.
  cuerpo.addEventListener('click', alternar);
  const manual = (): void => { est.pausaHasta = performance.now() + 2000; };
  cuerpo.addEventListener('wheel', manual, { passive: true });
  cuerpo.addEventListener('touchmove', manual, { passive: true });
  const tecla = (e: KeyboardEvent): void => {
    if (e.ctrlKey || e.metaKey || e.altKey) return;
    const k = e.key;
    const tomar = (): void => { e.preventDefault(); e.stopImmediatePropagation(); };
    if (k === 'Escape') { tomar(); cerrarPresentar(); }
    else if (k === ' ' || k === 'k') { tomar(); alternar(); }
    else if (k === '+' || k === '=') { tomar(); vel(5); }
    else if (k === '-') { tomar(); vel(-5); }
    else if (k === 'ArrowLeft' || k === 'ArrowRight') tomar();
    else if (/^(ArrowUp|ArrowDown|PageUp|PageDown|Home|End)$/.test(k)) { manual(); e.stopImmediatePropagation(); }
  };
  document.addEventListener('keydown', tecla, true);
  const paso = (t: number): void => {
    const p = presentando;
    if (!p) return;
    p.raf = requestAnimationFrame(paso);
    const dt = Math.min(0.1, Math.max(0, (t - est.ult) / 1000)); est.ult = t;
    if (est.pausado || performance.now() < est.pausaHasta) { est.pos = cuerpo.scrollTop; return; }
    est.pos += pref.vel * dt; cuerpo.scrollTop = est.pos;
    if (cuerpo.scrollTop < est.pos - 2) { est.pausado = true; est.pos = cuerpo.scrollTop; pintar(); }   // llegó al final
  };
  const nueva: Presentacion = { capa, tecla, raf: 0 };
  presentando = nueva;
  document.body.append(capa); document.body.classList.add('presentando');
  pintar(); cuerpo.focus({ preventScroll: true });
  try { capa.requestFullscreen({ navigationUI: 'hide' }).catch(() => { /* nada */ }); } catch { /* sin pantalla completa */ }
  nueva.raf = requestAnimationFrame(paso);
}
