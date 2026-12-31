/** Transposición: solo cambia lo que se VE; lo guardado de la canción no se toca. Lógica pura. */
import type { Cancion, Tono } from '../types';

const BASE: Record<string, number> = { C: 0, D: 2, E: 4, F: 5, G: 7, A: 9, B: 11 };
const SOST = ['C', 'C#', 'D', 'D#', 'E', 'F', 'F#', 'G', 'G#', 'A', 'A#', 'B'] as const;
const BEMO = ['C', 'Db', 'D', 'Eb', 'E', 'F', 'Gb', 'G', 'Ab', 'A', 'Bb', 'B'] as const;
const MAYOR = ['C', 'Db', 'D', 'Eb', 'E', 'F', 'F#', 'G', 'Ab', 'A', 'Bb', 'B'] as const;
const MENOR = ['Cm', 'C#m', 'Dm', 'Ebm', 'Em', 'Fm', 'F#m', 'Gm', 'G#m', 'Am', 'Bbm', 'Bm'] as const;
const CON_BEMOLES: ReadonlySet<string> = new Set(['F', 'Bb', 'Eb', 'Ab', 'Db', 'Gb', 'Dm', 'Gm', 'Cm', 'Fm', 'Bbm', 'Ebm']);
const ACORDE = /^([A-G])([#b\u266F\u266D]?)((?:[^/]|\/(?=\d))*)(?:\/([A-G])([#b\u266F\u266D]?))?$/;
const CALIDAD = /^(?:m|min|maj|Maj|M|alt|o|dim|aug|sus|add|\d|\/(?=\d)|[+\u00B0\u00F8\u0394\-()#b\u266F\u266D,])*$/;
const TONO = /^([A-G])([#b]?)(m?)$/;

const cambio = (a: string | undefined): number => (a === '#' || a === '\u266F' ? 1 : a ? -1 : 0);
const mod = (x: number): number => ((x % 12) + 12) % 12;
const clase = (letra: string, alt: string | undefined): number => ((BASE[letra] ?? 0) + cambio(alt) + 12) % 12;

export const esAcorde = (t: unknown): t is string => {
  if (typeof t !== 'string' || t.length === 0 || t.length > 24) return false;
  const m = ACORDE.exec(t);
  return !!m && CALIDAD.test(m[3] ?? '');
};
export const bemoles = (tono: string): boolean => CON_BEMOLES.has(tono);

/** Un acorde ("F#m7/C#") subido n semitonos. bem = escribir con bemoles. Lo que no es acorde queda igual. */
export function acorde(a: string, n: number, bem: boolean): string {
  const m = ACORDE.exec(a);
  if (!m || !CALIDAD.test(m[3] ?? '')) return a;
  const nombres = bem ? BEMO : SOST;
  const raiz = nombres[mod(clase(m[1] ?? 'C', m[2]) + n)] ?? '';
  const bajo = m[4] ? '/' + (nombres[mod(clase(m[4], m[5]) + n)] ?? '') : '';
  return raiz + (m[3] ?? '') + bajo;
}

/** El tono ("G", "F#m") subido n semitonos, con nombre cómodo: Bb y no A#, F# y no Gb. */
export function tono<T extends string>(t: T, n: number): T | Tono;
export function tono(t: string, n: number): string {
  const m = TONO.exec(t || '');
  if (!m) return t;
  const i = mod(clase(m[1] ?? 'C', m[2]) + n);
  return (m[3] ? MENOR : MAYOR)[i] ?? t;
}

/** Una progresión ("G | C D | Em") subida n semitonos; separadores y palabras que no son acordes quedan igual. */
export function texto(prog: string, n: number, bem: boolean): string {
  if (typeof prog !== 'string' || !n) return prog;
  return prog.replace(/[^\s|]+/g, tok => tok.split(/-(?=[A-G])/).map(x => (esAcorde(x) ? acorde(x, n, bem) : x)).join('-'));
}

/** La letra con acordes entre corchetes ("[Am]Cuando [F]sol"): solo cambia lo que es un acorde, no "[Coro]". */
export function letra(l: string, n: number, bem: boolean): string {
  if (typeof l !== 'string' || !n) return l;
  return l.replace(/\[([^[\]\n]{1,24})\]/g, (todo, dentro: string) => (esAcorde(dentro.trim()) ? '[' + acorde(dentro.trim(), n, bem) + ']' : todo));
}

/** Copia de la canción subida n semitonos (tono, partes y letra). Con n = 0 devuelve la misma. */
export function cancion<C extends Pick<Cancion, 'tono' | 'partes' | 'letra'>>(c: C, n: number): C {
  const k = mod(Number(n) || 0);
  if (!c || !k) return c;
  const nuevo = tono(c.tono, k) as Tono, bem = bemoles(nuevo);
  return {
    ...c, tono: nuevo,
    partes: (c.partes || []).map(p => ({ ...p, tono: p.tono ? (tono(p.tono, k) as Tono) : p.tono, prog: texto(p.prog, k, bem) })),
    letra: letra(c.letra, k, bem)
  };
}
