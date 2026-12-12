// Tarjeta «Usar sin internet»: con internet, baja y guarda de una vez todo lo que la página necesita (piano, Tone, Tonal, la fuente de las notas
// y los archivos de la página) y comprueba que quedó guardado. La lógica está en music/preparar. Va en la pantalla principal, debajo de la lista.
import { guardar, leer } from '../core/almacenamiento.ts';
import { $, el } from '../core/dom.ts';
import { armarLista, ejecutar } from '../music/preparar.ts';
import { archivosAudio } from './piano.ts';

const CLAVE = 'repertorio-preparado';
interface Preparado { f: string; n: number }
const esPreparado = (v: unknown): v is Preparado => typeof v === 'object' && v !== null && typeof (v as Preparado).f === 'string' && typeof (v as Preparado).n === 'number';
const cuando = (iso: string): string => { const d = new Date(iso); return isNaN(d.getTime()) ? '' : d.toLocaleDateString('es', { day: 'numeric', month: 'short' }); };
const mismo = (u: string | null): string | null => { if (!u) return null; try { return new URL(u, location.href).origin === location.origin ? u : null; } catch { return null; } };

function tarjeta(): HTMLElement {
  const previo = leer<unknown>(CLAVE, null);
  const estado = el('p', { id: 'pp-estado', className: 'a' }, esPreparado(previo) && previo.f ? `Lista el ${cuando(previo.f)} · ${previo.n} archivos` : 'Aún sin preparar');
  estado.setAttribute('aria-live', 'polite');
  const boton = el('button', { type: 'button', className: 'primario', id: 'pp-ir', title: 'Con señal, guarda el piano y toda la página para usarla sin internet' }, 'Preparar');
  boton.addEventListener('click', () => { void preparar(boton, estado); });
  return el('div', { className: 'pr-fila', id: 'pr-preparar' }, el('div', { className: 'pr-fila-txt' }, el('b', {}, 'Usar sin internet'), estado), boton);
}

async function preparar(boton: HTMLButtonElement, estado: HTMLElement): Promise<void> {
  if (!navigator.onLine) { estado.textContent = 'Necesitas internet para prepararla. Hazlo con señal y vuelve.'; return; }
  if (!('caches' in window) || !navigator.serviceWorker) { estado.textContent = 'Este navegador no guarda archivos para usar sin internet.'; return; }
  if (!navigator.serviceWorker.controller) { estado.textContent = 'Recarga la página una vez con internet y vuelve a intentarlo.'; return; }
  boton.disabled = true; estado.textContent = 'Guardando…';
  try { await navigator.storage?.persist?.(); } catch { /* pedir que no lo borren es opcional */ }
  const pagina = [...document.querySelectorAll('script[src], link[rel~="stylesheet"][href], link[rel="manifest"][href], link[rel="apple-touch-icon"][href]')]
    .map(n => mismo(n.getAttribute('src') ?? n.getAttribute('href'))).filter((u): u is string => u !== null);
  const urls = armarLista({ origen: location.origin, pagina, audio: archivosAudio() });
  const r = await ejecutar({
    urls, paralelo: 4,
    pedir: u => fetch(u, { cache: 'no-store' }),
    guardado: u => caches.match(u),
    alAvanzar: (h, t) => { estado.textContent = `Guardando… ${h} / ${t}`; }
  });
  boton.disabled = false;
  if (r.faltan.length) estado.textContent = `Faltaron ${r.faltan.length} de ${r.total} archivos. Prueba de nuevo con mejor señal.`;
  else { guardar(CLAVE, { f: new Date().toISOString(), n: r.total }); estado.textContent = `Lista · ${r.total} archivos. Ya puedes practicar sin internet.`; }
}

/** Pone la tarjeta en la pantalla principal, debajo de la lista (para cualquiera, sin entrar a Practicar). */
export function iniciarPreparar(): void {
  const pie = $('pie');
  if (!pie?.parentNode || $('sin-internet')) return;
  const caja = el('section', { id: 'sin-internet', className: 'parte pr-filas' }, tarjeta());
  const hr = pie.previousElementSibling;
  pie.parentNode.insertBefore(caja, hr?.tagName === 'HR' ? hr : pie);
}
