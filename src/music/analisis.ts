/**
 * Canciones con la misma progresión (en números romanos, sin importar el tono). Lógica pura.
 * Falta portar (lo usa el editor): sugerirTono, sugerirTonosPartes, revisarGrafias, corregirCancion.
 */
import type { Cancion, Parte } from '../types';
import { compases, romano } from './romanos';

export interface Ficha { f: string; romano: string; acorde: string; extension: string; bajo: boolean }

/** Grado + calidad de un acorde (sin extensiones ni bajo). */
export function ficha(acorde: string, tono: string): Ficha | null {
  const r = romano(acorde, tono);
  if (!r) return null;
  const base = r.split('/')[0] ?? '';
  const m = /^([♭♯]*)([ivIV]+)(°|ø|\+)?/.exec(base);
  if (!m) return null;
  const cal = m[3] === 'ø' ? '°' : (m[3] ?? '');
  return { f: (m[1] ?? '') + (m[2] ?? '') + cal, romano: r, acorde, extension: base.slice(m[0].length), bajo: r.includes('/') };
}

export function fichasDeParte(parte: Pick<Parte, 'prog' | 'tono'> | null | undefined, tonoCancion: string): Ficha[] {
  const tono = parte?.tono || tonoCancion;
  if (!parte || !parte.prog || !tono) return [];
  const out: Ficha[] = [];
  for (const a of compases(parte.prog).flat()) { const f = ficha(a, tono); if (f) out.push(f); }
  return out;
}

const colapsar = (fs: readonly Ficha[]): Ficha[] => fs.filter((x, i) => i === 0 || x.f !== fs[i - 1]?.f);

/** Si la secuencia es un bloque que se repite (G D Em C G D Em C), se queda con el bloque. */
export function periodo<T>(arr: readonly T[]): T[] {
  const n = arr.length;
  for (let p = 1; p <= n / 2; p++) if (n % p === 0 && arr.every((x, i) => x === arr[i % p])) return arr.slice(0, p);
  return arr.slice();
}
export const firmaDe = (fs: readonly Ficha[]): string[] => periodo(colapsar(fs).map(x => x.f));

export function minRot(arr: readonly string[]): string | null {
  let mejor: string | null = null;
  for (let i = 0; i < arr.length; i++) {
    const k = arr.slice(i).concat(arr.slice(0, i)).join('\u0001');
    if (mejor === null || k < mejor) mejor = k;
  }
  return mejor;
}
const iguales = (a: readonly string[], b: readonly string[]): boolean => a.length === b.length && a.every((x, i) => x === b[i]);

export type TipoRelacion = 'igual' | 'ciclo';
/** 'igual' = misma secuencia; 'ciclo' = mismo ciclo empezando en otro acorde (solo ciclos de 4 a 8 acordes). Hacen falta 3 acordes y 2 distintos. */
export function relacion(a: readonly string[], b: readonly string[]): TipoRelacion | null {
  if (a.length < 3 || b.length < 3 || new Set(a).size < 2 || new Set(b).size < 2) return null;
  if (iguales(a, b)) return 'igual';
  if (a.length === b.length && a.length >= 4 && a.length <= 8 && minRot(a) === minRot(b)) return 'ciclo';
  return null;
}

export type CancionAnalizable = Pick<Cancion, 'titulo' | 'tono' | 'partes'> & { borrada?: boolean };
interface ParteFirmada { nombre: string; firma: string[]; acordes: string[] }
export interface Coincidencia { tipo: TipoRelacion; mia: string; suya: string; romanos: string; acordes: string }
export interface Relacionada<C> { c: C; coincidencias: Coincidencia[]; tipo: TipoRelacion }

const cache = new WeakMap<object, ParteFirmada[]>();
function partesFirmadas(c: CancionAnalizable | null | undefined): ParteFirmada[] {
  if (!c || typeof c !== 'object') return [];
  let v = cache.get(c);
  if (!v) {
    const nuevo: ParteFirmada[] = [];
    (Array.isArray(c.partes) ? c.partes : []).forEach((p, k) => {
      const fs = fichasDeParte(p, c.tono), firma = firmaDe(fs);
      if (firma.length >= 3) nuevo.push({ nombre: p.nombre || 'Parte ' + (k + 1), firma, acordes: periodo(colapsar(fs).map(x => x.acorde)) });
    });
    cache.set(c, nuevo);
    v = nuevo;
  }
  return v;
}

export function relacionadas<C extends CancionAnalizable>(actual: C | null | undefined, canciones: readonly C[] | null | undefined): Relacionada<C>[] {
  const mias = partesFirmadas(actual), out: Relacionada<C>[] = [];
  if (!mias.length) return out;
  for (const c of Array.isArray(canciones) ? canciones : []) {
    if (!c || c === actual || c.borrada) continue;
    const hechas = new Map<string, Coincidencia>();
    for (const q of partesFirmadas(c)) for (const p of mias) {
      const tipo = relacion(p.firma, q.firma);
      if (!tipo) continue;
      const k = p.nombre + '\u0001' + q.nombre, previa = hechas.get(k);
      if (!previa || (previa.tipo === 'ciclo' && tipo === 'igual')) hechas.set(k, { tipo, mia: p.nombre, suya: q.nombre, romanos: q.firma.join(' '), acordes: q.acordes.join(' ') });
    }
    if (hechas.size) {
      const coincidencias = [...hechas.values()];
      out.push({ c, coincidencias, tipo: coincidencias.some(m => m.tipo === 'igual') ? 'igual' : 'ciclo' });
    }
  }
  return out.sort((a, b) => (a.tipo === b.tipo ? 0 : a.tipo === 'igual' ? -1 : 1) || b.coincidencias.length - a.coincidencias.length || (a.c.titulo ?? '').localeCompare(b.c.titulo ?? '', 'es'));
}
