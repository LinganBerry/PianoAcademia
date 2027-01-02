// Pantalla de Retos de progresiones (dentro de la capa de Practicar). La lógica (transposición, estadísticas, elección del reto) está en
// music/progresiones; aquí solo hay pantalla. No usa sonido ni internet.
import { fechaLocal } from '../core/fecha.ts';
import { contarHoy, guardar, leer } from '../core/almacenamiento.ts';
import { el } from '../core/dom.ts';
import { compases, romano } from '../music/romanos.ts';
import {
  calidadDeTono, claveCancion, crearReto, estadoTono, limpiar, limpiarTonos, progresiones, registrar, registrarTono, resumen, siguienteTono, TODAS, TONOS, vacias
} from '../music/progresiones';
import type { Calidad, EstadProg, Fecha, ModuloProgresiones, ProgresionDisponible, RetoProgresion } from '../types';
import { abrirCancion } from './cancion.ts';
import { eco } from './ecos.ts';
import { datos } from './lista.ts';
import { chispas } from './recompensa.ts';

const PREF = 'repertorio-prog-pref', EST = 'repertorio-prog-v1', TONOS_K = 'repertorio-tonos-v1';
const GUARDIA = 350;   // ms tras ver la respuesta en los que un doble toque no contesta por error
interface Pref { calidad: Calidad | 'ambos'; tono: 'azar' | 'original'; repasar: boolean }
const PREF0: Pref = { calidad: 'ambos', tono: 'azar', repasar: true };
type Fase = 'pregunta' | 'toque' | 'visto';
interface Hecha { item: string; rotulo: string; bien: boolean; ms: number }
interface Sesion { total: number; i: number; hechas: Hecha[]; reto: RetoProgresion | null; fase: Fase; t0: number; ms: number; tRevela: number }

const hoyLocal = (): Fecha => fechaLocal();
const seg = (ms: number): string => (ms / 1000).toFixed(1) + ' s';
const esMapa = (v: unknown): v is Record<string, unknown> => typeof v === 'object' && v !== null && !Array.isArray(v);
const deps = { compases, romano };
const disponibles = (): ProgresionDisponible[] => progresiones(datos().canciones, deps);
const calidadesDe = (p: Pref, fijo: string | null): Calidad[] => (fijo ? [calidadDeTono(fijo)] : p.calidad === 'ambos' ? ['M', 'm'] : [p.calidad]);

let fijo: string | null = null;   // tonalidad elegida desde fuera (la del día): los retos salen siempre en ella
let caja: HTMLElement, volverFn: () => void = () => {};
let vista: 'menu' | 'sesion' | 'resultado' | 'fuera' = 'menu', ses: Sesion | null = null, pref: Pref = { ...PREF0 }, est: EstadProg = vacias(), pool: ProgresionDisponible[] = [];
let escuchando = false;

const barra = (izq: HTMLElement, centro: string): HTMLElement => el('div', { className: 'cbarra' }, izq, el('span', { className: 'ctitulo' }, centro));
const atrasBtn = (texto: string, titulo = 'Salir'): HTMLElement => el('button', { type: 'button', title: titulo, onclick: () => history.back() }, texto);
const poner = (...hijos: HTMLElement[]): void => { caja.replaceChildren(...hijos); caja.scrollTop = 0; };
const rotulo = (f: ProgresionDisponible): string => f.titulo + ' · ' + f.parte;
const enPool = (): ProgresionDisponible[] => { const c = calidadesDe(pref, null); return pool.filter(x => c.includes(x.cal)); };

function menu(conservar = false): void {
  vista = 'menu'; ses = null;
  const y = conservar ? caja.scrollTop : 0, r = resumen(est, pool), cuantas = enPool().length;
  const opcion = <C extends keyof Pref>(campo: C, valor: Pref[C], texto: string): HTMLElement => el('button', {
    type: 'button', 'data-op': campo + ':' + valor, 'aria-pressed': String(pref[campo] === valor),
    onclick: () => { pref[campo] = valor; guardar(PREF, pref); menu(true); caja.querySelector<HTMLElement>(`[data-op="${campo}:${valor}"]`)?.focus({ preventScroll: true }); }
  }, texto);
  poner(
    barra(el('button', { type: 'button', title: 'Volver a Practicar', onclick: () => { vista = 'fuera'; volverFn(); } }, '← Practicar'), 'Retos de progresiones'),
    el('div', { className: 'ccuerpo', 'data-prog': '1' },
      el('p', {}, 'Sale una progresión de tus canciones en números romanos y un tono. Tócala en tu piano y luego compruébala. No usa sonido ni internet.'),
      !pool.length ? el('p', { id: 'pg-vacio' }, 'Aún no tienes progresiones para practicar. Guarda canciones con partes y acordes (con internet) y vuelve aquí.') : null,
      el('div', { className: 'parte' }, el('h3', {}, 'Canciones en'),
        el('div', { className: 'tg', rol: 'group', 'aria-label': 'Tonalidad de la canción' }, opcion('calidad', 'M', 'Mayor'), opcion('calidad', 'm', 'Menor'), opcion('calidad', 'ambos', 'Ambas')),
        el('p', { className: 'a', id: 'pg-cuantas' }, cuantas ? cuantas + (cuantas === 1 ? ' progresión disponible' : ' progresiones disponibles') : 'Ninguna progresión con esta opción.')),
      el('div', { className: 'parte' }, el('h3', {}, 'Tono'),
        el('div', { className: 'tg', rol: 'group', 'aria-label': 'Tono del reto' }, opcion('tono', 'azar', 'Al azar (12 tonos)'), opcion('tono', 'original', 'El de la canción'))),
      el('div', { className: 'parte' }, el('h3', {}, 'Repasar lo que fallo'),
        el('div', { className: 'tg', rol: 'group', 'aria-label': 'Repasar lo que fallo' }, opcion('repasar', true, 'Sí'), opcion('repasar', false, 'No'))),
      el('p', {}, el('button', { type: 'button', className: 'primario', id: 'pg-empezar-5', disabled: !cuantas, onclick: () => empezar(5) }, 'Empezar · 5'), ' ',
        el('button', { type: 'button', id: 'pg-empezar-10', disabled: !cuantas, onclick: () => empezar(10) }, 'Empezar · 10')),
      el('div', { className: 'parte', id: 'pg-progreso' }, el('h3', {}, 'Tu progreso'),
        r.v ? el('p', {}, `${r.v} retos · ${Math.round((r.a / r.v) * 100)}% bien`) : el('p', {}, 'Aún no has hecho retos.'),
        r.repasar.length ? [el('p', { className: 'a' }, 'Para repasar'), el('div', { className: 'chips' }, ...r.repasar.map(f => el('span', { className: 'chip' }, el('b', {}, rotulo(f)), el('i', { className: 'rom' }, Math.round((f.a / f.v) * 100) + '%'))))] : null)));
  caja.scrollTop = y;
}

function empezar(total: number): void {
  ses = { total, i: 0, hechas: [], reto: null, fase: 'pregunta', t0: 0, ms: 0, tRevela: 0 };
  siguiente(ses);
}
function siguiente(s: Sesion): void {
  if (s.i >= s.total) { resultado(s); return; }
  const r = crearReto(pool, fijo ? { ...pref, fijo } : pref, Math.random, s.reto && s.reto.item, est);
  if (!r) { menu(); return; }
  s.reto = r; s.i++; s.fase = 'pregunta'; s.t0 = performance.now(); vista = 'sesion';
  pintarReto(s, r);
}
function revelar(fase: 'toque' | 'visto'): void {
  const s = ses; if (!s || !s.reto || s.fase !== 'pregunta') return;
  s.ms = Math.min(300000, Math.max(0, Math.round(performance.now() - s.t0)));
  s.fase = fase; s.tRevela = performance.now();
  pintarReto(s, s.reto);
}
function responder(bien: boolean): void {
  const s = ses; if (!s || !s.reto || s.fase === 'pregunta' || performance.now() - s.tRevela < GUARDIA) return;   // la guardia evita que un doble toque conteste por error
  const r = s.reto, cuenta = bien && s.fase === 'toque';
  registrar(est, r.item, cuenta, s.ms); guardar(EST, est);
  guardar(TONOS_K, registrarTono(limpiarTonos(leer<unknown>(TONOS_K, null)), r.destino, cuenta, hoyLocal(), r.item, s.ms)); contarHoy();
  s.hechas.push({ item: r.item, rotulo: rotulo(r), bien: cuenta, ms: s.ms });
  if (cuenta) eco.ok(); else eco.mal();
  siguiente(s);
}
// Abre la canción del reto encima de Practicar (el atrás o Esc la cierra y vuelves al reto).
function abrirDelReto(r: RetoProgresion): void {
  const id = String(r.item).split('|')[0];
  const c = datos().canciones.find(x => claveCancion(x) === id);
  if (c) abrirCancion(c, document.getElementById('pg-abrir'));
}
function pintarReto(s: Sesion, r: RetoProgresion): void {
  const f = s.fase, ultimo = s.i >= s.total;
  const boton = (texto: string, id: string, fn: () => void, primario = false): HTMLElement => el('button', { type: 'button', id, className: primario ? 'primario' : '', onclick: fn }, texto);
  const revelado = f === 'pregunta' ? null : el('div', { className: 'parte', id: 'pg-revela', 'aria-live': 'polite' },
    el('h3', {}, 'En ' + r.destino.replace(/m$/, ' menor').replace(/^([A-G][#b]?)$/, '$1 mayor')), el('p', { className: 'rt-prog', id: 'pg-acordes' }, r.acordes),
    el('button', { type: 'button', id: 'pg-abrir', className: 'abrir-cancion', onclick: () => abrirDelReto(r) }, 'Abrir «' + r.titulo + '»'),
    r.destino !== r.tono ? el('p', { className: 'a' }, `En el tono de la canción (${r.tono}): ${r.original}`) : null);
  const botones = f === 'pregunta' ? [boton('Ya la toqué', 'pg-toque', () => revelar('toque'), true), boton('No me sale (ver)', 'pg-ver', () => revelar('visto'))]
    : f === 'toque' ? [el('p', { className: 'a', id: 'pg-tiempo' }, 'Tardaste ' + seg(s.ms) + '. ¿La tocaste bien?'), boton('Sí, bien', 'pg-bien', () => responder(true), true), boton('Fallé', 'pg-fallo', () => responder(false))]
      : [boton(ultimo ? 'Ver resultado' : 'Siguiente', 'pg-sig', () => responder(false), true)];
  poner(
    barra(atrasBtn('← Salir', 'Salir (Esc)'), `${s.i} / ${s.total}`),
    el('div', { className: 'ccuerpo pr-sesion', 'data-prog': '1' },
      el('p', { className: 'rt-acorde', id: 'pg-tono' }, r.destino), el('p', { className: 'rt-pos' }, r.destino.endsWith('m') ? 'tono menor' : 'tono mayor'),
      el('p', { className: 'rt-cancion', id: 'pg-cancion' }, `«${r.titulo}»${r.artista ? ' — ' + r.artista : ''} · ${r.parte}`),
      el('p', { className: 'rt-prog rt-fichas', id: 'pg-formula' }, ...r.formula.trim().split(/\s+/).map(x => el('span', {}, x))),
      el('div', { className: 'rt-botones' }, ...botones), revelado));
  caja.querySelector<HTMLElement>('.rt-botones .primario')?.focus({ preventScroll: true });
}
function resultado(s: Sesion): void {
  vista = 'resultado';
  const h = s.hechas, a = h.filter(x => x.bien), total = s.total;
  const medio = a.length ? a.reduce((t, x) => t + x.ms, 0) / a.length : 0;
  const fallos = h.filter(x => !x.bien), lentos = [...a].sort((p, q) => q.ms - p.ms).slice(0, 3);
  const chip = (x: Hecha, texto: string): HTMLElement => el('span', { className: 'chip' }, el('b', {}, x.rotulo), el('i', { className: 'rom' }, texto));
  poner(
    barra(atrasBtn('← Salir', 'Salir (Esc)'), 'Resultado'),
    el('div', { className: 'ccuerpo pr-sesion', 'data-prog': '1' },
      el('h2', { id: 'pg-resultado', tabIndex: -1 }, `${a.length} de ${total} bien · ${Math.round((a.length / total) * 100)}%`),
      a.length ? el('p', { className: 'a' }, 'Tiempo medio de las que tocaste bien: ' + seg(medio)) : null,
      fallos.length ? el('div', { className: 'parte' }, el('h3', {}, 'Para repasar'), el('div', { className: 'chips' }, ...fallos.map(x => chip(x, 'fallada')))) : el('p', {}, 'Sin fallos.'),
      lentos.length > 1 ? el('div', { className: 'parte' }, el('h3', {}, 'Las más lentas'), el('div', { className: 'chips' }, ...lentos.map(x => chip(x, seg(x.ms))))) : null,
      el('p', {}, el('button', { type: 'button', className: 'primario', id: 'pg-repetir', onclick: () => empezar(total) }, 'Repetir'), ' ', el('button', { type: 'button', id: 'pg-opciones', onclick: () => menu() }, 'Cambiar opciones'))));
  document.getElementById('pg-resultado')?.focus({ preventScroll: true });
  const frac = total ? a.length / total : 0;
  eco.fin(frac);
  if (frac >= 0.8) requestAnimationFrame(() => chispas(document.getElementById('pg-resultado'), 24));
}

// Atajos de teclado (PC/tablet): V = ver la respuesta, F = fallé. Enter ya funciona en el botón que tiene el foco.
function alTeclear(e: KeyboardEvent): void {
  if (!caja || caja.hidden || vista !== 'sesion' || !ses || !caja.querySelector('[data-prog]')) return;
  if (e.ctrlKey || e.metaKey || e.altKey || e.defaultPrevented || (e.target instanceof Element && /^(INPUT|TEXTAREA|SELECT)$/.test(e.target.tagName))) return;
  const k = e.key.toLowerCase();
  if (k === 'v' && ses.fase === 'pregunta') { e.preventDefault(); revelar('visto'); }
  else if (k === 'f' && ses.fase === 'toque') { e.preventDefault(); responder(false); }
}

// Practicar llama a abrir() al entrar y a atras() cuando se usa Atrás: dentro de un reto o del resultado vuelve al menú de
// los retos (devuelve true); desde el menú devuelve false y Practicar vuelve a su propio menú.
export const progresionesPantalla: ModuloProgresiones = {
  TODAS, TONOS, limpiarTonos, estadoTono,
  siguienteTono: (tonos, rng, calidades) => siguienteTono(tonos, rng, calidades),
  pool: () => disponibles(),
  abrir(cajaPracticar, volver, opciones) {
    caja = cajaPracticar; volverFn = volver; ses = null; fijo = opciones && TODAS.includes(opciones.fijo) ? opciones.fijo : null;
    if (!escuchando) { escuchando = true; document.addEventListener('keydown', alTeclear); }
    const g = leer<unknown>(PREF, {});
    pref = { ...PREF0, ...(esMapa(g) ? g : {}) };
    if (!['M', 'm', 'ambos'].includes(pref.calidad)) pref.calidad = 'ambos';
    if (!['azar', 'original'].includes(pref.tono)) pref.tono = 'azar';
    pref.repasar = typeof pref.repasar === 'boolean' ? pref.repasar : PREF0.repasar;
    est = limpiar(leer<unknown>(EST, null));
    pool = disponibles();
    if (fijo && pool.some(x => x.cal === calidadDeTono(fijo as string))) empezar(3); else { fijo = null; menu(); }
    caja.focus({ preventScroll: true });
  },
  atras() {
    if (vista === 'sesion' || vista === 'resultado') { menu(); return true; }
    return false;
  }
};
