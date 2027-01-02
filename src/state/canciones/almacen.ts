/**
 * Almacén de canciones en este dispositivo (sin servidor). Parte de la copia incluida y guarda los cambios en localStorage.
 * "Borrar" solo manda a la papelera; vaciarla es lo único que quita canciones de verdad.
 */
import type { AccionAlmacen, Cancion, CompasId, Parte, Repertorio, RepertorioPublico, ResultadoAlmacen, Tono, TonoOpcional } from '../../types';
import { avisarCambio } from '../../core/almacenamiento.ts';
import { REPERTORIO } from '../../data/repertorio.ts';

const CLAVE = 'repertorio-canciones-v1';
const MAX_CANCIONES = 1000, MAX_IMPORTAR = MAX_CANCIONES;
export const LIM = { titulo: 200, artista: 200, nota: 300, enlace: 300, partes: 30, nombre: 60, prog: 500, pista: 200, letra: 1500, letraCancion: 12_000 } as const;
const TONO = /^[A-G][#b]?m?$/, ID = /^[A-Za-z0-9_-]{1,40}$/;
export const BPM_MIN = 30, BPM_MAX = 300;
export const COMPASES_CANCION: readonly CompasId[] = ['2/4', '3/4', '4/4', '5/4', '6/8', '7/8', '9/8', '12/8'];
const bpmOpc = (v: unknown): number | undefined => { const n = typeof v === 'string' && v.trim() ? Number(v) : v; return typeof n === 'number' && Number.isInteger(n) && n >= BPM_MIN && n <= BPM_MAX ? n : undefined; };
const compasOpc = (v: unknown): CompasId | undefined => (COMPASES_CANCION as readonly unknown[]).includes(v) ? (v as CompasId) : undefined;

type CancionLimpia = Omit<Cancion, 'id' | 'creada' | 'actualizada' | 'borrada'>;
type Entrada = Record<string, unknown>;
type Salida = { error: string } | (Record<string, unknown> & { error?: undefined });

const esObjeto = (v: unknown): v is Entrada => typeof v === 'object' && v !== null;
const campo = (v: unknown, k: string): unknown => (esObjeto(v) ? v[k] : undefined);
/** true si el texto tiene forma de tono válido ("C", "Eb", "F#m"…). */
export const esTono = (t: string): t is Tono => TONO.test(t);
const tonoOpc = (t: string): TonoOpcional => (esTono(t) ? t : '');

export const texto = (v: unknown, max: number): string => (typeof v === 'string' ? v.trim().slice(0, max) : '');
const textoLargo = (v: unknown, max: number): string => (typeof v === 'string'
  // eslint-disable-next-line no-control-regex
  ? v.replace(/\r\n?/g, '\n').replace(/[\u0000-\u0008\u000B\u000C\u000E-\u001F\u007F]/g, '').split('\n').map(l => l.replace(/[ \t]+$/, '')).join('\n').trim().slice(0, max) : '');
const urlHttp = (v: unknown): string => { const t = texto(v, LIM.enlace); return /^https?:\/\/\S+$/i.test(t) ? t : ''; };
export const idValido = (v: unknown): v is string => typeof v === 'string' && ID.test(v);

/** Deja una canción con la forma y los límites válidos. `tono` queda '' si no es válido (no entra en `guardable`). */
export function limpiarCancion(c: unknown): Omit<CancionLimpia, 'tono'> & { tono: TonoOpcional } {
  const partes = campo(c, 'partes'), bpm = bpmOpc(campo(c, 'bpm')), compas = compasOpc(campo(c, 'compas'));
  return {
    titulo: texto(campo(c, 'titulo'), LIM.titulo), artista: texto(campo(c, 'artista'), LIM.artista), tono: tonoOpc(texto(campo(c, 'tono'), 10)),
    nota: texto(campo(c, 'nota'), LIM.nota), enlace: urlHttp(campo(c, 'enlace')), letra: textoLargo(campo(c, 'letra'), LIM.letraCancion),
    partes: (Array.isArray(partes) ? partes : []).slice(0, LIM.partes).map((p: unknown): Parte => ({
      nombre: texto(campo(p, 'nombre'), LIM.nombre), tono: tonoOpc(texto(campo(p, 'tono'), 10)), prog: texto(campo(p, 'prog'), LIM.prog),
      pista: texto(campo(p, 'pista'), LIM.pista), letra: texto(campo(p, 'letra'), LIM.letra)
    })).filter(p => p.prog),
    ...(bpm !== undefined ? { bpm } : {}), ...(compas !== undefined ? { compas } : {})
  };
}
type Limpia = ReturnType<typeof limpiarCancion>;
/** Canción con título y tono válido. */
export const guardable = (c: Limpia): c is Limpia & { tono: Tono } => Boolean(c.titulo && c.tono);

const norm = (s: string): string => (s || '').toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/[^a-z0-9]+/g, ' ').trim();
const claveDe = (c: { titulo: string; artista: string }): string => norm(c.titulo) + '|' + norm(c.artista);
const nuevoId = (): string => { try { return crypto.randomUUID().replace(/-/g, '').slice(0, 16); } catch { return Array.from({ length: 16 }, () => Math.floor(Math.random() * 16).toString(16)).join(''); } };
const hoy = (): string => new Date().toLocaleDateString('es-DO', { day: 'numeric', month: 'long', year: 'numeric' });
const copiar = <T>(o: T): T => JSON.parse(JSON.stringify(o)) as T;
const vacio = (): Repertorio => ({ version: 2, nombre: '', intro: '', actualizado: '', canciones: [] });

/** Lo que no se pudo leer se guarda aparte antes de que el siguiente guardado lo pise (no se reemplaza una copia anterior). */
const DANADA = CLAVE + '-danada';
function apartar(texto: string): void {
  try { if (localStorage.getItem(DANADA) === null) localStorage.setItem(DANADA, texto); } catch { /* sin espacio */ }
}

let doc: Repertorio | null = null;
function cargar(): Repertorio {
  let d: unknown = null, guardado: string | null = null;
  try { guardado = localStorage.getItem(CLAVE); d = JSON.parse(guardado ?? 'null'); } catch { d = null; }
  const valido = esObjeto(d) && Array.isArray(d['canciones']);
  if (!valido && guardado) apartar(guardado);
  const r: Repertorio = valido ? (d as unknown as Repertorio) : copiar(REPERTORIO ?? vacio());
  // Una entrada rota no puede dejar la app sin abrir: lo que no es una canción se descarta y a las demás se les completa lo que falte.
  const sanas = r.canciones.filter((c: unknown) => esObjeto(c));
  if (sanas.length < r.canciones.length && guardado) apartar(guardado);
  r.canciones = sanas;
  for (const c of r.canciones) {
    if (typeof c.titulo !== 'string') c.titulo = '';
    if (typeof c.artista !== 'string') c.artista = '';
    c.partes = Array.isArray(c.partes) ? c.partes.filter((p: unknown) => esObjeto(p)) : [];
  }
  const vistos = new Set<string>();
  for (const c of r.canciones) { if (!idValido(c.id) || vistos.has(c.id)) c.id = nuevoId(); vistos.add(c.id); }
  return r;
}
const actual = (): Repertorio => doc ?? (doc = cargar());
function persistir(): boolean {
  const d = actual();
  d.version = 2; d.actualizado = hoy();
  try { localStorage.setItem(CLAVE, JSON.stringify(d)); avisarCambio('canciones'); return true; } catch { return false; }
}
const publica = (c: Cancion): Omit<Cancion, 'borrada'> => { const { borrada: _borrada, purgada: _purgada, ...resto } = c; return resto; };
/** Las vaciadas de la papelera quedan como marca (para que la sincronización no las reviva): no cuentan para el máximo. */
const total = (d: Repertorio): number => d.canciones.filter(c => !c.purgada).length;
/** Otra pestaña guardó canciones: se suelta la copia en memoria (si no, lo siguiente que guardes aquí las pisaría). */
export function vigilarOtrasPestanas(alCambiar: () => void): void {
  addEventListener('storage', e => { if (e.key === CLAVE || e.key === null) { doc = null; alCambiar(); } });
}

export const publico = (): RepertorioPublico => {
  const d = actual();
  return { version: 2, nombre: d.nombre || '', intro: d.intro || '', actualizado: d.actualizado || '', canciones: d.canciones.filter(c => !c.borrada).map(publica) };
};
const buscar = (id: string): number => actual().canciones.findIndex(c => c.id === id);
const contenido = (c: unknown): string => JSON.stringify(limpiarCancion(c));
const marcaValida = (t: unknown): t is string => typeof t === 'string' && !Number.isNaN(Date.parse(t));
const cabecera = (d: Repertorio, b: { nombre?: unknown; intro?: unknown }): void => {
  if (typeof b.nombre === 'string' && !d.nombre) d.nombre = texto(b.nombre, 120);
  if (typeof b.intro === 'string' && !d.intro) d.intro = texto(b.intro, 300);
};

function ejecutar(b: AccionAlmacen): Salida {
  const d = actual();
  switch (b.accion) {
    case 'guardar': {
      const c = limpiarCancion(b.cancion);
      if (!guardable(c)) return { error: 'La canción necesita título y un tono válido.' };
      const idEntrada = b.cancion['id'];
      const id = idEntrada !== undefined ? idEntrada : nuevoId();
      if (!idValido(id)) return { error: 'Identificador inválido.' };
      const i = buscar(id), ahora = new Date().toISOString(), previa = d.canciones[i];
      if (i < 0 && total(d) >= MAX_CANCIONES) return { error: 'Se llegó al máximo de canciones.' };
      const g: Cancion = previa ? { ...previa, ...c, id, actualizada: ahora } : { id, ...c, creada: ahora, actualizada: ahora };
      if (c.bpm === undefined) delete g.bpm;   // al guardar, lo que falta se borra (si no, el valor anterior de `previa` se quedaría)
      if (c.compas === undefined) delete g.compas;
      if (previa) d.canciones[i] = g; else d.canciones.push(g);
      return { cancion: publica(g), enlaces: g.enlace ? 1 : 0 };
    }
    case 'borrar': {
      const i = buscar(b.id), c = d.canciones[i];
      if (!c) return { error: 'No existe esa canción.' };
      if (!c.borrada) d.canciones[i] = { ...c, borrada: true, actualizada: new Date().toISOString() };
      return {};
    }
    case 'restaurar': {
      const i = buscar(b.id), c = d.canciones[i];
      if (!c || c.purgada) return { error: 'No existe esa canción.' };
      const { borrada: _borrada, ...resto } = c;
      d.canciones[i] = { ...resto, actualizada: new Date().toISOString() };
      return { cancion: publica(d.canciones[i] as Cancion) };
    }
    case 'papelera': return { canciones: d.canciones.filter(c => c.borrada && !c.purgada).map(publica), solo: true };
    case 'vaciarPapelera': {
      if (b.confirmar !== 'VACIAR-PAPELERA') return { error: 'Falta la confirmación para vaciar la papelera.' };
      const ahora = new Date().toISOString();
      let quitadas = 0;
      d.canciones = d.canciones.map((c): Cancion => {
        if (!c.borrada || c.purgada) return c;
        quitadas++;
        return { id: c.id, titulo: c.titulo, artista: c.artista, tono: c.tono, nota: '', enlace: '', letra: '', partes: [], creada: c.creada, actualizada: ahora, borrada: true, purgada: true };
      });
      return { quitadas };
    }
    case 'ajustes': d.nombre = texto(b.nombre, 120); d.intro = texto(b.intro, 300); d.cabeceraT = new Date().toISOString(); return {};
    // Sincronización: gana la versión más reciente de cada canción (también si fue a la papelera). Nunca borra de verdad.
    case 'fusionar': {
      if (!Array.isArray(b.canciones)) return { error: 'Datos de sincronización inválidos.' };
      let nuevas = 0, actualizadas = 0, omitidas = 0;
      for (const o of b.canciones.slice(0, MAX_CANCIONES * 2)) {
        const c = limpiarCancion(o), oid = campo(o, 'id');
        if (!idValido(oid) || !guardable(c)) { omitidas++; continue; }
        const act = campo(o, 'actualizada'), cre = campo(o, 'creada');
        const ts = marcaValida(act) ? act : '1970-01-01T00:00:00.000Z';
        const nueva: Cancion = { id: oid, ...c, creada: marcaValida(cre) ? cre : ts, actualizada: ts, ...(campo(o, 'borrada') === true ? { borrada: true as const } : {}), ...(campo(o, 'purgada') === true ? { purgada: true as const } : {}) };
        const i = buscar(oid), previa = d.canciones[i];
        if (!previa) { if (!nueva.purgada && total(d) >= MAX_CANCIONES) { omitidas++; continue; } d.canciones.push(nueva); nuevas++; }
        else if (!marcaValida(previa.actualizada) || Date.parse(ts) > Date.parse(previa.actualizada)) { d.canciones[i] = { ...nueva, creada: previa.creada || nueva.creada }; actualizadas++; }
      }
      // nombre e introducción: gana el cambio más reciente
      if (marcaValida(b.cabeceraT) && (!d.cabeceraT || Date.parse(b.cabeceraT) > Date.parse(d.cabeceraT))) {
        d.nombre = texto(b.nombre, 120); d.intro = texto(b.intro, 300); d.cabeceraT = b.cabeceraT;
      } else if (!d.cabeceraT) cabecera(d, b);
      return { nuevas, actualizadas, omitidas };
    }
    case 'importar': {
      if (!Array.isArray(b.canciones) || !b.canciones.length) return { error: 'La copia no trae canciones.' };
      if (b.canciones.length > MAX_IMPORTAR) return { error: `Máximo ${MAX_IMPORTAR} canciones por importación.` };
      const porClave = new Map(d.canciones.map((c, i) => [claveDe(c), i] as const));
      let nuevas = 0, actualizadas = 0, iguales = 0, omitidas = 0;
      const ahora = new Date().toISOString();
      for (const original of b.canciones) {
        const c = limpiarCancion(original), oid = campo(original, 'id');
        if (!guardable(c)) { omitidas++; continue; }
        let i = idValido(oid) ? buscar(oid) : -1;
        if (i < 0 && porClave.has(claveDe(c))) i = porClave.get(claveDe(c)) ?? -1;
        const previa = d.canciones[i];
        if (previa) {
          if (contenido(previa) === JSON.stringify(c) && !previa.borrada) { iguales++; continue; }
          const { borrada: _borrada, purgada: _purgada, ...resto } = previa;
          d.canciones[i] = { ...resto, ...c, actualizada: ahora }; actualizadas++;
        } else {
          if (total(d) >= MAX_CANCIONES) return { error: 'Se llegó al máximo de canciones.' };
          const id = idValido(oid) ? oid : nuevoId();
          d.canciones.push({ id, ...c, creada: ahora, actualizada: ahora });
          porClave.set(claveDe(c), d.canciones.length - 1); nuevas++;
        }
      }
      cabecera(d, b);
      return { nuevas, actualizadas, iguales, omitidas, ...(b.simular ? { simulado: true } : {}) };
    }
  }
}

const ACCIONES: readonly AccionAlmacen['accion'][] = ['guardar', 'borrar', 'restaurar', 'papelera', 'vaciarPapelera', 'ajustes', 'fusionar', 'importar'];

/** Misma forma que antes devolvía el servidor: { ok, status, j }. */
export function aplicar(b: AccionAlmacen): ResultadoAlmacen {
  if (!b || !ACCIONES.includes(b.accion)) return { ok: false, status: 400, j: { error: 'Acción desconocida' } };
  const antes = b.accion === 'papelera' ? null : JSON.stringify(actual());
  const restaurar = (): void => { if (antes !== null) doc = JSON.parse(antes) as Repertorio; };
  const res = ejecutar(b);
  if (res.error !== undefined) { restaurar(); return { ok: false, status: 400, j: { error: res.error } };}   // un error no deja nada a medias
  if ('simular' in b && b.simular) restaurar();                                                           // una simulación no deja huella
  else if (antes !== null && !persistir()) { restaurar(); return { ok: false, status: 507, j: { error: 'No hay espacio para guardar en este dispositivo.' } }; }
  const { solo: _solo, ...salida } = res;
  return { ok: true, status: 200, j: { ok: true, ...salida } };
}

export const crudo = (): Repertorio => copiar(actual());
