/** Pantalla principal: lista de canciones con búsqueda y filtro por tono. */
import { fichas, puntaje } from '../core/busqueda.ts';
import { el, requerir } from '../core/dom.ts';
import { publico } from '../state/canciones/almacen.ts';
import type { CancionPublica, RepertorioPublico } from '../types';
import { abrirCancion, cancionAbierta, cancionUltima, fijarCanciones, irA, registrarOrdenPorDefecto, zoomCancion } from './cancion.ts';
import { CLAVE_LOCAL, limpiarConfig, sesionVigente } from '../music/sync.ts';
import { colorear, NOTAS, pastilla } from './tono.ts';

/** Nombre por defecto de la página. Debe coincidir con <title> de index.html. */
const NOMBRE = 'PianoAcademia';
const ORDEN_ES = new Intl.Collator('es');   // igual que localeCompare(..., 'es'), pero mucho más rápido al ordenar en cada tecla

// Solo el dueño edita: hace falta tener en este dispositivo un pase de sincronización que el servidor dio y que todavía no venció.
const esDueno = (): boolean => {
  try { return sesionVigente(limpiarConfig(JSON.parse(localStorage.getItem(CLAVE_LOCAL) ?? 'null'))); } catch { return false; }
};
const DUENO = esDueno();
/** ?editar = modo editor (solo con tu clave). */
export const modoEditor = new URLSearchParams(location.search).has('editar') && DUENO;

/** Punto de conexión del editor: si define `acciones`, cada fila muestra sus botones (en modo editor). */
export const ganchos: { acciones: ((i: number) => HTMLElement | null) | null } = { acciones: null };

const vacio = (): RepertorioPublico => ({ version: 2, nombre: '', intro: '', canciones: [] });
const clonar = <T>(o: T): T => JSON.parse(JSON.stringify(o)) as T;
function normalizar(d: RepertorioPublico | null): RepertorioPublico {
  const x = clonar(d ?? vacio());
  if (!Array.isArray(x.canciones)) x.canciones = [];
  return x;
}

let data: RepertorioPublico = normalizar(null);
const vista = { q: '', tono: '' };

export const datos = (): RepertorioPublico => data;
/** Reemplaza el repertorio mostrado y vuelve a dibujar (lo usa el editor tras cada cambio). */
export function fijarDatos(d: RepertorioPublico): void { data = d; fijarCanciones(data.canciones); renderLista(); }

/** Tecla (0–11) de un tono: mayor y menor comparten tecla; -1 si no tiene. */
const tecla = (t: string | undefined): number => NOTAS[/^[A-G][#b]?/.exec(t ?? '')?.[0] ?? ''] ?? -1;
const TECLAS = ['C', 'C#', 'D', 'Eb', 'E', 'F', 'F#', 'G', 'Ab', 'A', 'Bb', 'B'];
/** Posición de cada tecla negra, en teclas blancas desde la izquierda. */
const NEGRAS: Readonly<Record<number, number>> = { 1: 1, 3: 2, 6: 4, 8: 5, 10: 6 };

interface Fila { c: CancionPublica; i: number; p: number }
function visibles(): Fila[] {
  const palabras = fichas(vista.q), filas: Fila[] = [];
  data.canciones.forEach((c, i) => {
    if (vista.tono && tecla(c.tono) !== tecla(vista.tono)) return;
    const p = puntaje(c, palabras);
    if (p !== null) filas.push({ c, i, p });
  });
  const porTitulo = (a: Fila, b: Fila): number => ORDEN_ES.compare(a.c.titulo, b.c.titulo);
  return filas.sort(palabras.length ? (a, b) => a.p - b.p || porTitulo(a, b) : porTitulo);
}

/** Búsqueda para el editor: mejores coincidencias primero. */
export function buscar(q: string): CancionPublica[] {
  const palabras = fichas(q);
  return data.canciones
    .map(c => ({ c, p: puntaje(c, palabras) }))
    .filter((x): x is { c: CancionPublica; p: number } => x.p !== null)
    .sort((a, b) => a.p - b.p || a.c.titulo.localeCompare(b.c.titulo, 'es'))
    .map(x => x.c);
}

function teclado(): void {
  const caja = requerir('pastillas');
  const presentes = new Set(data.canciones.map(c => tecla(c.tono)));
  if (vista.tono && !presentes.has(tecla(vista.tono))) vista.tono = '';
  const enfocada = document.activeElement instanceof HTMLElement && caja.contains(document.activeElement) ? document.activeElement.textContent : null;
  caja.replaceChildren(...TECLAS.map((t, n) => {
    const negra = NEGRAS[n];
    const b = colorear(el('button', {
      type: 'button', className: negra ? 'negra' : 'blanca', disabled: !presentes.has(n), 'aria-pressed': String(vista.tono === t),
      onclick: () => { vista.tono = vista.tono === t ? '' : t; renderLista(); }
    }, t), t);
    if (negra) b.style.left = `${negra * 100 / 7}%`;
    return b;
  }));
  if (enfocada) [...caja.querySelectorAll('button')].find(b => b.textContent === enfocada)?.focus();
}

function fila({ c, i }: Fila): HTMLElement {
  const cuerpo = el('button', { type: 'button', className: 'abrir' },
    el('span', { className: 't' }, c.titulo),
    c.artista && el('span', { className: 'a' }, c.artista),
    c.nota && el('span', { className: 'a' }, c.nota));
  cuerpo.onclick = () => abrirCancion(c, cuerpo);
  const fila = colorear(el('div', { className: 'fila' + (c === cancionUltima() ? ' ultima' : '') }, cuerpo, pastilla(c.tono), modoEditor && ganchos.acciones ? ganchos.acciones(i) : null), c.tono);
  // el tono (y el resto de la fila) también abre la canción; los botones de la fila siguen siendo solo suyos
  fila.addEventListener('click', e => { if (e.target instanceof Element && !e.target.closest('button, a, .fila-acciones')) abrirCancion(c, cuerpo); });
  return fila;
}

let tonoPintado: string | null = null;   // para animar la entrada de las filas solo al abrir o al cambiar de tono (no en cada letra que escribes)

export function renderLista(): void {
  document.title = data.nombre && data.nombre !== NOMBRE ? data.nombre + ' · ' + NOMBRE : NOMBRE;   // p. ej. "Mi lista · PianoAcademia"
  requerir('titulo').textContent = data.nombre || NOMBRE;
  requerir('intro').textContent = data.intro || '';
  requerir('pie').textContent = data.actualizado ? 'Actualizado: ' + data.actualizado + '.' : '';
  teclado();
  const rows = visibles(), buscador = requerir<HTMLInputElement>('q');
  requerir('cuenta').textContent = `${rows.length} de ${data.canciones.length}`;
  requerir('cuenta').classList.toggle('activo', Boolean(vista.q.trim() || vista.tono));
  requerir('todas').hidden = !vista.tono;
  const animar = tonoPintado !== vista.tono;
  tonoPintado = vista.tono;
  requerir('lista').replaceChildren(...(rows.length
    ? rows.map((r, k) => { const f = fila(r); if (animar) { f.classList.add('entra'); f.style.setProperty('--i', String(Math.min(k, 10))); } return f; })
    : [el('p', { className: 'vacio' }, data.canciones.length ? 'No hay canciones con esos filtros. ' : 'Aún no hay canciones.',
      data.canciones.length > 0 && el('button', { type: 'button', onclick: () => { vista.q = ''; vista.tono = ''; buscador.value = ''; renderLista(); } }, 'Quitar filtros'))]));
  document.dispatchEvent(new Event('repertorio-render'));
}

/** Atajos de teclado (PC y tablet con teclado). No actúan si escribes en un campo o hay una ventana del editor abierta. */
function atajos(e: KeyboardEvent): void {
  if (e.defaultPrevented || e.ctrlKey || e.metaKey || e.altKey) return;
  const t = e.target, escribiendo = t instanceof HTMLElement && (t.isContentEditable || /^(INPUT|TEXTAREA|SELECT)$/.test(t.tagName));
  if (document.querySelector('.capa')) return;
  const teoriaAbierta = !!document.querySelector('#teoria:not([hidden]), #practica:not([hidden]), #timer:not([hidden])');
  const abierta = cancionAbierta();
  if (e.key === 'Escape' && (abierta || teoriaAbierta)) { history.back(); return; }
  if (escribiendo) return;
  if (abierta) {
    if (e.key === 'ArrowLeft') { irA(-1); e.preventDefault(); }
    else if (e.key === 'ArrowRight') { irA(1); e.preventDefault(); }
    else if (e.key === '+' || e.key === '=') zoomCancion(0.15);
    else if (e.key === '-') zoomCancion(-0.15);
  } else if (e.key === '/' && !teoriaAbierta) {
    e.preventDefault();
    const q = requerir<HTMLInputElement>('q'); q.focus(); q.select();
  }
}

export function iniciarLista(): void {
  if (modoEditor) requerir('enlace-editor').hidden = true;   // ya estás en el editor: ahí el botón es "Salir"
  registrarOrdenPorDefecto(() => visibles().map(r => r.c));
  // Acceso secreto al editor: 5 toques seguidos al título (en 3 segundos). No hay enlace visible.
  try { localStorage.removeItem('repertorio-editor'); } catch { /* nada */ }
  let toques: number[] = [];
  document.querySelector('.marca')?.addEventListener('click', () => {
    const t = Date.now();
    toques = toques.filter(x => t - x < 3000).concat(t);
    if (!modoEditor && esDueno() && toques.length >= 5) location.search = '?editar';
  });
  requerir<HTMLInputElement>('q').addEventListener('input', e => { vista.q = (e.target as HTMLInputElement).value; renderLista(); });
  requerir('todas').addEventListener('click', () => { vista.tono = ''; renderLista(); });
  document.addEventListener('keydown', atajos);
  // Barra de abajo: Canciones es la pantalla principal; tocarla lleva al principio de la lista.
  requerir('nav-canciones').addEventListener('click', () => window.scrollTo(0, 0));
  requerir('cuenta').textContent = '…';
  fijarDatos(normalizar(publico()));
}
