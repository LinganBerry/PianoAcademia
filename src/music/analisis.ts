/**
 * Análisis de las canciones (lógica pura):
 *  - relacionadas: canciones con la misma progresión (en números romanos, sin importar el tono).
 *  - sugerirTono / sugerirTonosPartes / revisarGrafias / corregirCancion: revisión de tono y grafía (A♯ o B♭) que usa el editor.
 */
import type { Cancion, Parte, Tono } from '../types';
import { clase, compases, grado, nota, romano } from './romanos.ts';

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

// ---------- tonalidad: ¿los acordes caben en el tono escrito? ----------
// Cuenta cuántos acordes son de la escala de cada tono (mayor o menor, con la V mayor de la armónica). Si el tono escrito encaja
// bastante peor que otro, lo sugiere; si empatan (relativo mayor/menor) no dice nada. Solo mira partes sin tono propio.
type Calidad = 'M' | 'm' | 'd';
const TRIADAS: Record<'M' | 'm', ReadonlyArray<readonly [number, Calidad]>> = {
  M: [[0, 'M'], [2, 'm'], [4, 'm'], [5, 'M'], [7, 'M'], [9, 'm'], [11, 'd']],
  m: [[0, 'm'], [2, 'd'], [3, 'M'], [5, 'm'], [7, 'm'], [7, 'M'], [8, 'M'], [10, 'M'], [11, 'd']]
};
const NOM_M: readonly Tono[] = ['C', 'Db', 'D', 'Eb', 'E', 'F', 'F#', 'G', 'Ab', 'A', 'Bb', 'B'];
const NOM_m: readonly Tono[] = ['Cm', 'C#m', 'Dm', 'Ebm', 'Em', 'Fm', 'F#m', 'Gm', 'Abm', 'Am', 'Bbm', 'Bm'];
/** Un nombre de acorde de verdad (así "[Coro]" o "Intro" de la letra no cuentan como acordes). */
const ACORDE_VALIDO = /^[A-G][#♯b♭]?(?:maj|min|dim|aug|sus|add|alt|M|m|o|ø|°|\+|-|\d|[#♯b♭]|[(),])*(?:\/[A-G][#♯b♭]?)?$/;

interface Basico { pc: number; cal: Calidad | '*'; alt: number }
function acordeBasico(a: string): Basico | null {
  const sinBajo = a.split('/')[0] ?? '', n = nota(sinBajo);
  if (!n) return null;
  const q = sinBajo.slice(n.largo);
  const cal: Basico['cal'] = /^(dim|o|°|m7b5|m7♭5|min7b5|ø)/.test(q) ? 'd' : /^(sus)/.test(q) ? '*' : /^(min|m|-)(?!aj)/.test(q) ? 'm' : 'M';
  return { pc: clase(n), cal, alt: n.alt };
}
const encaja = (c: Basico, pc: number, menor: boolean): boolean => TRIADAS[menor ? 'm' : 'M'].some(([g, q]) => (pc + g) % 12 === c.pc && (c.cal === '*' || q === c.cal));
const validos = (ts: readonly string[]): Basico[] => ts.filter(t => ACORDE_VALIDO.test(t)).map(acordeBasico).filter((x): x is Basico => x !== null);

/** Lo mínimo que se revisa de una parte o canción: acepta también lo que llega de un archivo (campos que pueden faltar). */
type ParteRevisable = { nombre?: string; tono?: string; prog?: string; letra?: string } | null | undefined;
export interface CancionRevisable { tono?: string; letra?: string; partes?: readonly ParteRevisable[] }

export interface SugerenciaTono { tono: Tono; motivo: 'tono' | 'grafia'; encajan: number; total: number }
export interface SugerenciaParte { nombre: string; de: string; a: Tono }

export function sugerirTono(cancion: CancionRevisable | null | undefined): SugerenciaTono | null {
  if (!cancion || !cancion.tono || !Array.isArray(cancion.partes)) return null;
  // Acordes de las partes sin tono propio; si ahí hay pocos (o ninguno), los de la letra con acordes entre corchetes ([Am]Cuando salga…).
  let cs = validos(cancion.partes.filter((p): p is NonNullable<ParteRevisable> => !!p && !!p.prog && !p.tono).flatMap(p => compases(p.prog ?? '').flat()));
  if (cs.length < 4 && typeof cancion.letra === 'string') cs = validos([...cancion.letra.matchAll(/\[([^[\]\n]{1,24})\]/g)].map(m => (m[1] ?? '').trim()));
  return evaluarTono(cs, cancion.tono);
}

/** Las partes con tono propio, p. ej. "Coro (D)": cada una se compara con sus propios acordes. */
export function sugerirTonosPartes(cancion: CancionRevisable | null | undefined): SugerenciaParte[] {
  if (!cancion || !Array.isArray(cancion.partes)) return [];
  const lista: SugerenciaParte[] = [];
  for (const p of cancion.partes) {
    if (!p || !p.tono || !p.prog) continue;
    const s = evaluarTono(validos(compases(p.prog).flat()), p.tono);
    if (s) lista.push({ nombre: p.nombre ?? '', de: p.tono, a: s.tono });
  }
  return lista;
}

// Tonos con dos grafías (C#m/Dbm, D#m/Ebm, G#m/Abm, A#m/Bbm, C#/Db, F#/Gb): se elige la que usan los acordes; si empatan, la de siempre (Db, Eb, Ab, Bb, F#; C#m, Ebm, G#m, Bbm).
const DOBLES: Record<'M' | 'm', Record<number, readonly [Tono, Tono]>> = {
  M: { 1: ['Db', 'C#'], 6: ['F#', 'Gb'] },
  m: { 1: ['C#m', 'Dbm'], 3: ['Ebm', 'D#m'], 8: ['G#m', 'Abm'], 10: ['Bbm', 'A#m'] }
};

function evaluarTono(cs: readonly Basico[], tonoTxt: string): SugerenciaTono | null {
  if (cs.length < 4) return null;
  const n0 = nota(tonoTxt);
  if (!n0) return null;
  const elegido = { pc: clase(n0), menor: tonoTxt.slice(n0.largo).startsWith('m') };
  const base = (pc: number, menor: boolean): number => cs.filter(c => encaja(c, pc, menor)).length / cs.length;
  const tonica = (c: Basico | undefined, pc: number, menor: boolean): number => (c && c.pc === pc && (c.cal === '*' || c.cal === (menor ? 'm' : 'M')) ? 0.05 : 0);
  const s0 = base(elegido.pc, elegido.menor);
  let mejor: { pc: number; menor: boolean; b: number; total: number } | null = null;
  for (const menor of [false, true]) for (let pc = 0; pc < 12; pc++) {
    const b = base(pc, menor), total = b + tonica(cs[0], pc, menor) + tonica(cs[cs.length - 1], pc, menor);
    if (!mejor || total > mejor.total + 1e-9 || (total > mejor.total - 1e-9 && pc === elegido.pc && menor === elegido.menor)) mejor = { pc, menor, b, total };
  }
  if (!mejor) return null;
  const bemoles = cs.filter(c => c.alt < 0).length, sostenidos = cs.filter(c => c.alt > 0).length;
  const nombre = (pc: number, menor: boolean): Tono => {
    const d = DOBLES[menor ? 'm' : 'M'][pc];
    if (!d) return (menor ? NOM_m : NOM_M)[pc] ?? 'C';
    if (sostenidos > bemoles) return d[0].includes('#') ? d[0] : d[1];
    if (bemoles > sostenidos) return d[0].includes('b') ? d[0] : d[1];
    return d[0];
  };
  if (mejor.b - s0 >= 0.2 && (mejor.pc !== elegido.pc || mejor.menor !== elegido.menor))
    return { tono: nombre(mejor.pc, mejor.menor), motivo: 'tono', encajan: Math.round(mejor.b * cs.length), total: cs.length };
  // Mismo tono, escrito con la otra grafía (Do♯ y Re♭ suenan igual): se sugiere la que usan los acordes.
  const par = DOBLES[elegido.menor ? 'm' : 'M'][elegido.pc];
  if (par && sostenidos !== bemoles) {
    const quiere = par.find(x => x.includes(sostenidos > bemoles ? '#' : 'b'));
    const escrito = tonoTxt.replace('♯', '#').replace('♭', 'b');
    if (quiere && quiere !== escrito && par.some(x => x === escrito)) return { tono: quiere, motivo: 'grafia', encajan: cs.length, total: cs.length };
  }
  return null;
}

// ---------- grafía: A♯ o B♭ ----------
// Por nombre de nota, igual que los números romanos: en B mayor, A# es el 7.º grado (sin alterar) y Bb sería un "♭I" raro; en G mayor, Bb es el ♭III de siempre.
// Se prefiere la grafía que da el número romano menos alterado. Solo cambia la grafía, nunca el sonido.
const OTRA: Record<number, readonly [string, string]> = { 1: ['C#', 'Db'], 3: ['D#', 'Eb'], 6: ['F#', 'Gb'], 8: ['G#', 'Ab'], 10: ['A#', 'Bb'] };
const HABITUALES = new Set(['♭II', '♭III', '♭VI', '♭VII', '♯IV', '♯VII']);
const ROM7 = ['I', 'II', 'III', 'IV', 'V', 'VI', 'VII'] as const;
type TonoNota = Parameters<typeof grado>[1];

function costoGrafia(n: NonNullable<ReturnType<typeof nota>>, tono: TonoNota): number {
  const g = grado(n, tono);
  return !g.alt ? 0 : (HABITUALES.has(g.alt + (ROM7[g.d] ?? '')) ? 1 : 2);
}
function raizMejor(raizTxt: string, tono: TonoNota): string {
  const n = nota(raizTxt);
  if (!n || n.largo !== raizTxt.length || Math.abs(n.alt) !== 1) return raizTxt;
  const par = OTRA[clase(n)];
  if (!par) return raizTxt;
  const otra = n.alt > 0 ? par[1] : par[0], nOtra = nota(otra);
  return nOtra && costoGrafia(nOtra, tono) < costoGrafia(n, tono) ? otra : raizTxt;
}
function arreglaAcorde(a: string, tonoTxt: string): string {
  const n0 = nota(tonoTxt);
  if (!n0 || !ACORDE_VALIDO.test(a)) return a;
  const tono: TonoNota = { nota: n0, menor: tonoTxt.slice(n0.largo).startsWith('m') };
  const m = /^([A-G][#♯b♭]?)(.*?)(?:\/([A-G][#♯b♭]?))?$/.exec(a);
  if (!m) return a;
  return raizMejor(m[1] ?? '', tono) + (m[2] ?? '') + (m[3] ? '/' + raizMejor(m[3], tono) : '');
}

export interface CambioGrafia { de: string; a: string }
/** Recorre las partes ("Nombre (tono): acordes // pista", letra con >) y la letra con [acordes]; devuelve los textos corregidos y los cambios. */
export function revisarGrafias({ tono, partesTexto = '', letra = '' }: { tono: string; partesTexto?: string; letra?: string }): { partesTexto: string; letra: string; cambios: CambioGrafia[] } {
  const cambios = new Map<string, CambioGrafia>();
  const fija = (tk: string, t: string): string => {
    if (!t) return tk;
    const nuevo = arreglaAcorde(tk, t);
    if (nuevo !== tk) cambios.set(tk + '→' + nuevo, { de: tk, a: nuevo });
    return nuevo;
  };
  const prog = (txt: string, t: string): string => txt.replace(/[^\s|]+/g, tok => tok.split(/-(?=[A-G])/).map(x => fija(x, t)).join('-'));
  const partes = String(partesTexto).split('\n').map(linea => {
    const l = linea.trim();
    if (!l || l[0] === '>') return linea;
    const [cuerpo = '', ...resto] = linea.split('//');
    const i = cuerpo.indexOf(':');
    if (i < 0) return linea;
    const mt = /\(([A-G][#b♯♭]?m?)\)\s*$/.exec(cuerpo.slice(0, i));
    const t = mt?.[1] ?? tono;
    return [cuerpo.slice(0, i + 1) + prog(cuerpo.slice(i + 1), t), ...resto].join('//');
  }).join('\n');
  const letraNueva = String(letra).replace(/\[([^[\]\n]{1,24})\]/g, (_m, c: string) => '[' + (ACORDE_VALIDO.test(c.trim()) ? fija(c.trim(), tono) : c) + ']');
  return { partesTexto: partes, letra: letraNueva, cambios: [...cambios.values()] };
}

const esMapa = (v: unknown): v is Record<string, unknown> => typeof v === 'object' && v !== null && !Array.isArray(v);
const txt = (v: unknown): string => (typeof v === 'string' ? v : '');

/** Corrige una canción entera (objeto como en la copia de seguridad, sin garantías de forma): tono, tonos de partes y grafías. Devuelve una copia y la lista de cambios. */
export function corregirCancion(c: unknown): { cancion: unknown; cambios: string[] } {
  const out: unknown = JSON.parse(JSON.stringify(c));
  const cambios: string[] = [];
  if (!esMapa(out) || !Array.isArray(out['partes'])) return { cancion: out, cambios };
  const partes: unknown[] = out['partes'];
  const vista = (): CancionRevisable => ({
    tono: txt(out['tono']), letra: txt(out['letra']),
    partes: partes.map(p => (esMapa(p) ? { nombre: txt(p['nombre']), tono: txt(p['tono']), prog: txt(p['prog']), letra: txt(p['letra']) } : null))
  });
  const st = sugerirTono(vista());
  if (st) { cambios.push(`tono ${txt(out['tono'])} → ${st.tono}`); out['tono'] = st.tono; }
  for (const p of sugerirTonosPartes(vista())) {
    const parte = partes.find(x => esMapa(x) && txt(x['nombre']) === p.nombre && x['tono'] === p.de);
    if (esMapa(parte)) { parte['tono'] = p.a; cambios.push(`${p.nombre}: tono ${p.de} → ${p.a}`); }
  }
  const nota = new Set<string>();
  const anotar = (cs: readonly CambioGrafia[]): void => { for (const k of cs) nota.add(k.de + ' → ' + k.a); };
  for (const p of partes) {
    if (!esMapa(p) || !txt(p['prog'])) continue;
    const tonoP = txt(p['tono']) || txt(out['tono']);
    const r = revisarGrafias({ tono: tonoP, partesTexto: 'x: ' + txt(p['prog']) });
    if (r.cambios.length) { p['prog'] = r.partesTexto.replace(/^x: /, ''); anotar(r.cambios); }
    if (txt(p['letra'])) {
      const rl = revisarGrafias({ tono: tonoP, letra: txt(p['letra']) });
      if (rl.cambios.length) { p['letra'] = rl.letra; anotar(rl.cambios); }
    }
  }
  if (txt(out['letra']) && txt(out['tono'])) {
    const rl = revisarGrafias({ tono: txt(out['tono']), letra: txt(out['letra']) });
    if (rl.cambios.length) { out['letra'] = rl.letra; anotar(rl.cambios); }
  }
  if (nota.size) cambios.push('grafía: ' + [...nota].join(', '));
  return { cancion: out, cambios };
}
