/** Pantalla de canción (capa completa). El gesto de atrás del teléfono la cierra. */
import { guardar, leer } from '../core/almacenamiento.ts';
import { el, requerir, $ } from '../core/dom.ts';
import { norm } from '../core/busqueda.ts';
import { relacionadas } from '../music/analisis.ts';
import { interpretar } from '../music/hoja.ts';
import { compases, nashville, romano } from '../music/romanos.ts';
import { cancion as transponerCancion } from '../music/transponer.ts';
import { cambiarZoom, obtenerZoom } from '../state/zoom.ts';
import type { CancionPublica, LineaHoja, Parte, VistaAcordes } from '../types';
import { ZOOM_MAX, ZOOM_MIN } from '../types/zoom.ts';
import { sincronizarFondo } from './fondo.ts';
import { dibujarHoja } from './hoja-vista.ts';
import { cascada } from './movimiento.ts';
import { pastilla } from './tono.ts';

const VISTAS_ACORDES: ReadonlyArray<readonly [VistaAcordes, string]> = [['letras', 'Letras'], ['romanos', 'Romanos'], ['numeros', 'Números']];
const VISIBLES_REL = 3;
const ENFOQUE = 'repertorio-enfoque-visto';
const PASO_ZOOM = 0.15;

let canciones: readonly CancionPublica[] = [];
let ordenPorDefecto: () => CancionPublica[] = () => [];
let actual: CancionPublica | null = null;
let ultima: CancionPublica | null = null;
let orden: CancionPublica[] = [];
let transp = 0, transpDe: CancionPublica | null = null;   // transposición: solo cambia lo que se ve, nunca lo guardado
let foco = -1;                                            // parte enfocada (-1 = ninguna)
let desde: CancionPublica[] = [];                         // canciones por las que vienes al saltar a una con la misma progresión
let vistaLetra = false;
let tapado = false;                                       // «Sácala de oído»: acordes ocultos hasta que los tocas
const destapados = new Set<string>();                     // parte-compás-acorde: sobrevive a transponer y cambiar la vista
let origenFoco: HTMLElement | null = null;
let ultimoY = 0, cerroEn = -1e9;
let obsTitulo: IntersectionObserver | null = null;
let candado: WakeLockSentinel | null = null;

const guardadaVista = leer<string>('repertorio-acordes-vista', 'letras');
let vistaAcordes: VistaAcordes = VISTAS_ACORDES.find(v => v[0] === guardadaVista)?.[0] ?? 'letras';

const norm12 = (n: number): number => { const r = ((Number(n) || 0) % 12 + 12) % 12; return r > 6 ? r - 12 : r; };

// ---- estado que lee la lista ----
export const cancionAbierta = (): boolean => actual !== null;
export const cancionUltima = (): CancionPublica | null => ultima;
/** Momento (performance.now) en que el atrás cerró la canción: Timer/Practicar lo usan para no tomarlo como suyo. */
export const cerroCancionEn = (): number => cerroEn;
export function registrarOrdenPorDefecto(f: () => CancionPublica[]): void { ordenPorDefecto = f; }
/** La lista cambió: si la canción abierta sigue existiendo, se muestra su versión nueva. */
export function fijarCanciones(lista: readonly CancionPublica[]): void {
  canciones = lista;
  if (!actual) return;
  // También el orden de Anterior/Siguiente y el «Volver a…»: si guardaran los objetos viejos, se perdería tu sitio.
  const nueva = (v: CancionPublica): CancionPublica => lista.find(c => c.id && c.id === v.id) ?? v;
  const antes = actual;
  actual = ultima = nueva(actual); orden = orden.map(nueva); desde = desde.map(nueva);
  if (transpDe === antes) transpDe = actual;   // sigue siendo la misma canción: no vuelve al tono original
}

// Pantalla encendida mientras la canción está abierta (si el navegador lo permite).
async function pantallaEncendida(): Promise<void> {
  try {
    if (candado || !('wakeLock' in navigator)) return;
    const c = await navigator.wakeLock.request('screen');
    if (!actual) { void c.release(); return; }   // se cerró mientras se pedía
    candado = c;
    c.addEventListener('release', () => { candado = null; });
  } catch { /* nada */ }
}
function soltarPantalla(): void { try { void candado?.release(); } catch { /* nada */ } candado = null; }

const yaVisto = (): boolean => { try { return localStorage.getItem(ENFOQUE) === '1'; } catch { return false; } };
function marcarVisto(): void {
  try { localStorage.setItem(ENFOQUE, '1'); } catch { /* nada */ }
  document.querySelectorAll('.pista-enfoque').forEach(n => n.remove());
}

// Enfoque: un toque en una parte atenúa las demás; otro toque en la misma restaura.
function aplicarFoco(): void {
  const caja = requerir('cancion');
  caja.classList.toggle('enfoque', foco >= 0);
  caja.querySelectorAll('.parte').forEach((x, i) => { x.classList.toggle('activa', i === foco); x.setAttribute('aria-pressed', String(i === foco)); });
}

function parte(p: Parte, k: number, tonoCancion: string): HTMLElement {
  const tono = p.tono || tonoCancion;
  const gs = compases(p.prog);
  // Cada compás va junto (no se parte entre dos líneas) y la barra | lo cierra.
  const hijos = gs.map((g, i) => el('span', { className: 'compas' },
    ...g.map((a, j) => {
      const chip = el('span', { className: 'chip' }, el('b', {}, a), el('i', { className: 'rom' }, romano(a, tono)), el('i', { className: 'nas' }, nashville(a, tono)));
      const id = k + '-' + i + '-' + j;
      if (destapados.has(id)) chip.classList.add('destapado');
      else if (tapado) {
        chip.tabIndex = 0;
        chip.setAttribute('role', 'button');
        chip.setAttribute('aria-label', 'Destapar acorde');
        const destapar = (e: Event): void => {
          if (chip.classList.contains('destapado')) return;
          e.stopPropagation();   // destapar no enfoca la parte
          destapados.add(id);
          chip.classList.add('destapado');
          chip.removeAttribute('aria-label');
        };
        chip.addEventListener('click', destapar);
        chip.addEventListener('keydown', e => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); destapar(e); } });
      }
      return chip;
    }),
    i < gs.length - 1 && el('span', { className: 'barra' }, '|')));
  const alternar = (): void => { marcarVisto(); foco = foco === k ? -1 : k; aplicarFoco(); };
  return el('section', {
    className: 'parte' + (norm(p.nombre).trim() === 'coro' ? ' coro' : ''), tabIndex: 0, rol: 'button', 'aria-pressed': 'false',
    'aria-label': 'Enfocar parte ' + (p.nombre || (k + 1)), onclick: alternar,
    onkeydown: e => { if ((e.key === 'Enter' || e.key === ' ') && e.target === e.currentTarget) { e.preventDefault(); alternar(); } }
  },
  el('h3', {}, p.nombre || '', p.tono && el('small', {}, ' · ' + p.tono)),
  el('div', { className: 'chips' }, ...hijos),
  p.letra && el('p', { className: 'letra' }, p.letra),
  p.pista && el('p', { className: 'pista' }, p.pista));
}

function mostrarOtra(c: CancionPublica): void {
  actual = ultima = c; foco = -1;
  history.replaceState({ cancion: true }, '', '#cancion/' + encodeURIComponent(c.id));
  mostrar();
  requerir('cancion').scrollTop = 0;
}
/** Anterior / Siguiente siguen el orden y el filtro con los que abriste la canción. */
export function irA(d: number): void {
  if (!actual) return;
  const sig = orden[orden.indexOf(actual) + d];
  if (!sig) return;
  desde = [];
  mostrarOtra(sig);
}
/** Salta a otra canción sin cerrar la pantalla (el atrás sigue cerrando todo; «Volver a…» regresa). */
export function irARelacionada(c: CancionPublica): void {
  if (actual) desde.push(actual);
  mostrarOtra(c);
}
function volverARelacionada(): void {
  const previa = desde.pop();
  if (previa) mostrarOtra(previa);
}

function bloqueRelacionadas(c: CancionPublica): HTMLElement | null {
  const rel = relacionadas(c, canciones);
  if (!rel.length) return null;
  const fila = (r: (typeof rel)[number], i: number): HTMLElement => {
    const m = r.coincidencias[0];
    return el('div', { className: 'fila', hidden: i >= VISIBLES_REL },
      el('button', { type: 'button', className: 'abrir', onclick: () => irARelacionada(r.c) },
        el('span', { className: 't' }, r.c.titulo),
        r.c.artista && el('span', { className: 'a' }, r.c.artista),
        m && el('span', { className: 'a' }, m.suya + ' · ' + m.romanos + (m.tipo === 'ciclo' ? ' · mismo ciclo' : ''))),
      pastilla(r.c.tono));
  };
  const filas = rel.map(fila);
  let mas: HTMLButtonElement | null = null;
  if (rel.length > VISIBLES_REL) {
    const boton = el('button', { type: 'button', className: 'rel-mas', 'aria-expanded': 'false' }, 'Ver las ' + rel.length);
    boton.onclick = () => {
      const abierto = boton.getAttribute('aria-expanded') === 'true';
      filas.forEach((f, i) => { if (i >= VISIBLES_REL) f.hidden = abierto; });
      boton.setAttribute('aria-expanded', String(!abierto));
      boton.textContent = abierto ? 'Ver las ' + rel.length : 'Ver menos';
    };
    mas = boton;
  }
  return el('details', { className: 'rel noimp' },
    el('summary', {}, 'Canciones con la misma progresión', el('span', { className: 'rel-n' }, String(rel.length))),
    el('p', { className: 'a' }, 'Misma secuencia de acordes (en números romanos), en cualquier tono.'),
    ...filas, mas);
}

function mostrar(animar = true): void {
  if (!actual) return;
  if (transpDe !== actual) { transpDe = actual; transp = 0; tapado = false; destapados.clear(); }   // otra canción: tono original y acordes a la vista
  const orig = actual, c = transponerCancion(orig, transp), caja = requerir('cancion');

  const fijarTr = (n: number): void => {   // transponer redibuja la canción, pero te deja donde estabas
    const y = caja.scrollTop; transp = norm12(n); mostrar(false);
    caja.scrollTop = y; ultimoY = y;
  };

  const hoja: LineaHoja[] = c.letra ? interpretar(c.letra) : [];
  const conHoja = hoja.length > 0, verLetra = conHoja && vistaLetra && !tapado;   // la letra trae los acordes: no vale al sacarla de oído
  const cambiarVista = (letra: boolean): void => {
    vistaLetra = letra;
    const cu = caja.querySelector('.ccuerpo'); if (!cu) return;
    cu.classList.toggle('v-letra', letra); cu.classList.toggle('v-acordes', !letra);
    caja.querySelectorAll<HTMLElement>('.vistas button').forEach(b => b.setAttribute('aria-pressed', String((b.dataset['v'] === 'letra') === letra)));
  };
  const partes = (c.partes || []).filter(p => p.prog);
  const pos = orden.indexOf(orig);   // la original: `c` es una copia cuando está transpuesta y no está en la lista
  const enlace = /^https?:\/\//i.test(c.enlace || '') ? c.enlace : '';
  const cambiarAcordes = (v: VistaAcordes): void => {
    vistaAcordes = v; guardar('repertorio-acordes-vista', v);
    const cu = caja.querySelector('.ccuerpo');
    if (cu) for (const [id] of VISTAS_ACORDES) cu.classList.toggle('n-' + id, id === v);
    caja.querySelectorAll('.n-sel button').forEach(b => b.setAttribute('aria-pressed', String(b.getAttribute('data-n') === v)));
  };
  const previa = desde[desde.length - 1];

  caja.classList.remove('oculta');
  ultimoY = 0;
  caja.setAttribute('aria-label', c.titulo);
  caja.replaceChildren(
    el('div', { className: 'cbarra' },
      el('button', { type: 'button', title: 'Volver (Esc)', onclick: () => history.back() }, '← Volver'),
      el('span', { className: 'ctitulo' }, c.titulo),
      el('button', { type: 'button', id: 'zmenos', 'aria-label': 'Letra más chica', onclick: () => zoomCancion(-PASO_ZOOM) }, 'A−'),
      el('button', { type: 'button', id: 'zmas', 'aria-label': 'Letra más grande', onclick: () => zoomCancion(PASO_ZOOM) }, 'A+')),
    el('div', { className: 'ccuerpo ' + (verLetra ? 'v-letra' : 'v-acordes') + ' n-' + vistaAcordes + (tapado ? ' tapado' : '') },
      previa && el('button', { type: 'button', className: 'volver-rel noimp', onclick: volverARelacionada }, '← Volver a «' + previa.titulo + '»'),
      el('h2', {}, c.titulo),
      el('div', { className: 'artista-fila' }, el('span', { className: 'a' }, [c.artista, c.compas ? c.compas + (c.bpm ? ' · ' + c.bpm + ' bpm' : '') : (c.bpm ? c.bpm + ' bpm' : ''), c.nota].filter(Boolean).join(' · ')),
        enlace && el('a', { className: 'ref-enlace noimp', href: enlace, target: '_blank', rel: 'noopener noreferrer', 'aria-label': 'Escuchar referencia (se abre aparte)' }, '▶ Referencia')),
      c.tono ? null : el('p', { className: 'tonos' }, pastilla(c.tono)),
      c.tono ? el('div', { className: 'panel panel-linea noimp', id: 'panel-tono', rol: 'group', 'aria-label': 'Tono' },
        pastilla(c.tono),
        el('div', { className: 'paso', rol: 'group', 'aria-label': 'Transponer' },
          el('button', { type: 'button', id: 'tr-menos', 'aria-label': 'Bajar medio tono', onclick: () => fijarTr(transp - 1) }, '−'),
          el('button', { type: 'button', id: 'tr-mas', 'aria-label': 'Subir medio tono', onclick: () => fijarTr(transp + 1) }, '+')),
        el('span', { className: 'panel-info' }, transp ? (transp > 0 ? '+' : '') + transp : 'Tono original'),
        transp !== 0 && el('button', { type: 'button', className: 'mini', id: 'tr-original', 'aria-label': 'Volver al tono original, ' + orig.tono, onclick: () => fijarTr(0) }, 'Original ' + orig.tono)) : null,
      conHoja && !tapado && el('div', { className: 'pastillas vistas noimp', rol: 'group', 'aria-label': 'Vista de la canción' },
        el('button', { type: 'button', 'data-v': 'acordes', 'aria-pressed': String(!verLetra), onclick: () => cambiarVista(false) }, 'Acordes'),
        el('button', { type: 'button', 'data-v': 'letra', 'aria-pressed': String(verLetra), onclick: () => cambiarVista(true) }, 'Letra')),
      conHoja && el('div', { className: 'hoja-caja' },
        dibujarHoja(hoja)),
      partes.length > 0 && el('button', { type: 'button', className: 'oido-btn noimp', 'aria-pressed': String(tapado), onclick: () => {
        const y = caja.scrollTop; tapado = !tapado; destapados.clear(); mostrar(false);
        caja.scrollTop = y; ultimoY = y;
        caja.querySelector<HTMLElement>('.oido-btn')?.focus({ preventScroll: true });
      } }, tapado ? 'Ver todos los acordes' : 'Sácala de oído'),
      partes.length > 0 && el('div', { className: 'pastillas n-sel noimp', rol: 'group', 'aria-label': 'Cómo ver los acordes' },
        ...VISTAS_ACORDES.map(([id, texto]) => el('button', { type: 'button', 'data-n': id, 'aria-pressed': String(id === vistaAcordes), onclick: () => cambiarAcordes(id) }, texto))),
      partes.length > 0 && !yaVisto() && el('p', { className: 'a noimp pista-enfoque' }, 'Toca una parte para enfocarla.'),
      ...(partes.length ? partes.map((p, k) => parte(p, k, c.tono)) : [el('p', { className: 'vacio' }, 'Aún no hay partes ni acordes para esta canción.')]),
      tapado ? null : bloqueRelacionadas(orig)),   // delataría la progresión
    el('div', { className: 'cpie noimp' },
      el('button', { type: 'button', title: 'Anterior (←)', disabled: pos <= 0, onclick: () => irA(-1) }, '‹ Anterior'),
      el('span', { className: 'pos' }, orden.length > 1 && pos >= 0 ? (pos + 1) + ' / ' + orden.length : ''),
      el('button', { type: 'button', title: 'Siguiente (→)', disabled: pos < 0 || pos >= orden.length - 1, onclick: () => irA(1) }, 'Siguiente ›')));

  obsTitulo?.disconnect();
  const tit = caja.querySelector('.ctitulo'), h2 = caja.querySelector('h2');
  if ('IntersectionObserver' in window && tit && h2) {
    obsTitulo = new IntersectionObserver(([e]) => tit.classList.toggle('visto', !e?.isIntersecting), { rootMargin: '-64px 0px 0px 0px' });
    obsTitulo.observe(h2);
  } else tit?.classList.add('visto');
  caja.style.setProperty('--z', String(obtenerZoom()));
  topesZoom();
  aplicarFoco();
  caja.hidden = false;
  document.body.classList.add('fija');
  if (animar) cascada(caja.querySelector('.ccuerpo'), 8);
}

// A− / A+ se apagan al llegar al límite, para que se note que no hay más.
function topesZoom(): void {
  const a = $<HTMLButtonElement>('zmenos'), b = $<HTMLButtonElement>('zmas'), z = obtenerZoom();
  if (a) a.disabled = z <= ZOOM_MIN;
  if (b) b.disabled = z >= ZOOM_MAX;
}
export function zoomCancion(d: number): void {
  cambiarZoom(d);
  requerir('cancion').style.setProperty('--z', String(obtenerZoom()));
  topesZoom();
}

export function abrirCancion(c: CancionPublica, origen?: HTMLElement | null, lista?: readonly CancionPublica[]): void {
  origenFoco = origen ?? (document.activeElement instanceof HTMLElement ? document.activeElement : null);
  actual = ultima = c;
  orden = lista?.length ? lista.slice() : ordenPorDefecto();
  foco = -1; desde = [];
  tapado = false; destapados.clear();
  history.pushState({ cancion: true }, '', '#cancion/' + encodeURIComponent(c.id));
  mostrar();
  requerir('cancion').focus({ preventScroll: true });
  void pantallaEncendida();
}

function cerrarCancion(): void {
  actual = null; desde = [];
  requerir('cancion').hidden = true;
  document.body.classList.remove('fija');
  soltarPantalla();
  sincronizarFondo();
  if (origenFoco?.isConnected) origenFoco.focus({ preventScroll: true });
  origenFoco = null;
}

export function iniciarCancion(): void {
  // Las barras de arriba y de abajo se esconden al bajar y reaparecen al subir (o al llegar a un extremo).
  const caja = requerir('cancion');
  caja.addEventListener('scroll', () => {
    const y = caja.scrollTop;
    if (Math.abs(y - ultimoY) < 8) return;
    const baja = y > ultimoY, fin = caja.scrollHeight - caja.clientHeight - y < 40;
    ultimoY = y;
    caja.classList.toggle('oculta', baja && y > 40 && !fin);
  }, { passive: true });
  document.addEventListener('visibilitychange', () => { if (!document.hidden && actual) void pantallaEncendida(); });
  // El atrás cierra la canción; Practicar y Teoría no deben tomarlo como su propio "atrás" (cerroCancionEn).
  window.addEventListener('popstate', () => { if (actual) { cerroEn = performance.now(); cerrarCancion(); } });
}
