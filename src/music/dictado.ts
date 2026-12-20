/**
 * Dictado melódico: suena una melodía corta en un tono al azar (sin tónica de referencia) y escribes el grado (1–7) de cada nota.
 * Lógica pura, sin pantalla ni sonido: generar melodías, calificar y llevar las estadísticas. La pantalla está en ui/dictado.
 *
 * Sin tónica de referencia el oído tiene que encontrar la tónica en la propia melodía; por eso las melodías son tonales:
 * empiezan en 1, 3 o 5, avanzan sobre todo por grados conjuntos y casi siempre cierran en 1.
 */
import type {
  Calificacion, EstadDictado, GradoDebil, IntentoDictado, MelodiaDictado, ModoDictado, ModoElegido, NivelDictado, PasoAudio, RegistroGrado, RegistroNivel
} from '../types';

const PRIMERO: NivelDictado = { id: 1, nombre: '3 notas', min: 3, max: 3 };
export const NIVELES: readonly NivelDictado[] = [
  PRIMERO,
  { id: 2, nombre: '4 notas', min: 4, max: 4 },
  { id: 3, nombre: '5 notas', min: 5, max: 5 },
  { id: 4, nombre: '6+ notas', min: 6, max: 8 }
];
export const POR_TANDA = 5;
/** Cuántas melodías seguidas bien (limpias) hacen falta, de las últimas 10, para proponer el siguiente nivel. */
const ULT = 10, PARA_SUBIR = 8;
const ESCALA: Record<ModoDictado, readonly number[]> = { M: [0, 2, 4, 5, 7, 9, 11], m: [0, 2, 3, 5, 7, 8, 10] };
/** Salto máximo entre dos notas seguidas, en grados, según el nivel (1 = solo de a poco; 5 = hasta una quinta). */
const SALTO = [2, 3, 4, 5] as const;
const NOMBRE_TONICA = ['Do', 'Re♭', 'Re', 'Mi♭', 'Mi', 'Fa', 'Fa♯', 'Sol', 'La♭', 'La', 'Si♭', 'Si'] as const;

const en = (l: readonly number[], i: number): number => l[i] ?? 0;
export const nivelDe = (id: number): NivelDictado => NIVELES.find(n => n.id === id) ?? PRIMERO;
const esMapa = (v: unknown): v is Record<string, unknown> => typeof v === 'object' && v !== null && !Array.isArray(v);
const entero = (v: unknown): number => (typeof v === 'number' && Number.isInteger(v) && v >= 0 && v < 1_000_000 ? v : 0);

// --- generar ---
function siguiente(a: number, salto: number, rng: () => number): number {
  const r = rng();
  let paso: number;
  if (r < 0.08) paso = 0;                       // repetir
  else if (r < 0.58) paso = 1;                  // grado conjunto
  else if (r < 0.83) paso = 2;                  // tercera
  else paso = 3 + Math.floor(rng() * Math.max(1, salto - 2));
  paso = Math.min(paso, salto);
  const dir = rng() < 0.5 ? -1 : 1;
  let b = a + dir * paso;
  if (b < 1 || b > 7) b = a - dir * paso;       // rebota contra el borde
  return Math.min(7, Math.max(1, b));
}
function valida(g: readonly number[], salto: number): boolean {
  for (let i = 1; i < g.length; i++) {
    if (Math.abs(en(g, i) - en(g, i - 1)) > salto) return false;
    if (i >= 2 && en(g, i) === en(g, i - 1) && en(g, i) === en(g, i - 2)) return false;   // nada de tres iguales seguidas
  }
  return new Set(g).size >= (g.length === 3 ? 2 : 3);                                       // con variedad
}
function intento(n: number, salto: number, rng: () => number): number[] {
  const a = rng(), g = [a < 0.4 ? 1 : a < 0.7 ? 3 : 5];
  while (g.length < n - 1) g.push(siguiente(en(g, g.length - 1), salto, rng));
  const f = rng();
  g.push(f < 0.7 ? 1 : f < 0.85 ? 3 : 5);       // casi siempre cierra en la tónica: ahí está la pista tonal
  return g;
}
export function generar(nivel: number, modo: ModoDictado, rng: () => number = Math.random): MelodiaDictado {
  const N = nivelDe(nivel), salto = SALTO[N.id - 1] ?? 2;
  const n = N.min + Math.floor(rng() * (N.max - N.min + 1));
  let grados: number[] = [];
  for (let i = 0; i < 400 && !grados.length; i++) { const g = intento(n, salto, rng); if (valida(g, salto)) grados = g; }
  if (!grados.length) grados = Array.from({ length: n }, (_, i) => Math.max(1, 5 - i));   // por si el azar no da con una buena (casi imposible)
  return { modo, grados, tonica: 55 + Math.floor(rng() * 12) };                              // tónica entre Sol3 y Fa♯4: registro cómodo
}
export const elegirModo = (m: ModoElegido, rng: () => number = Math.random): ModoDictado => (m === 'ambos' ? (rng() < 0.5 ? 'M' : 'm') : m);

// --- sonido (solo los datos; quien toca es la pantalla) ---
export const midis = (m: MelodiaDictado, grados: readonly number[] = m.grados): number[] => grados.map(g => m.tonica + en(ESCALA[m.modo], g - 1));
export function pasos(notas: readonly number[], ms = 640): PasoAudio[] {
  return notas.map((n, i) => ({ midis: [n], en: i * ms, dur: i === notas.length - 1 ? 1.7 : (ms / 1000) * 0.9 }));
}
export const pasoTonica = (m: MelodiaDictado): PasoAudio[] => [{ midis: [m.tonica], en: 0, dur: 1.8 }];
export const nombreTonica = (m: MelodiaDictado): string => (NOMBRE_TONICA[m.tonica % 12] ?? '') + (m.modo === 'M' ? ' mayor' : ' menor');

// --- calificar ---
export function calificar(correcta: readonly number[], dada: readonly number[]): Calificacion {
  const ok = correcta.map((g, i) => dada[i] === g), aciertos = ok.filter(Boolean).length;
  return { ok, aciertos, perfecta: aciertos === correcta.length && dada.length === correcta.length };
}

// --- estadísticas ---
export const vacias = (): EstadDictado => ({ v: 1, pref: { nivel: 1, modo: 'M', sonar: true }, niv: {}, grados: {} });

/** Suma un intento. Una melodía es «limpia» si es perfecta y no usaste la pista de la tónica. */
export function registrar(est: EstadDictado, r: IntentoDictado): EstadDictado {
  const cal = calificar(r.correcta, r.dada), limpia = cal.perfecta && !r.pista, k = String(r.nivel);
  const prev: RegistroNivel = est.niv[k] ?? { n: 0, a: 0, p: 0, ult: [] };
  const niv: Record<string, RegistroNivel> = { ...est.niv, [k]: { n: prev.n + 1, a: prev.a + (limpia ? 1 : 0), p: prev.p + (r.pista ? 1 : 0), ult: [...prev.ult, limpia ? 1 : 0].slice(-ULT) as Array<0 | 1> } };
  const grados: Record<string, RegistroGrado> = { ...est.grados };
  r.correcta.forEach((g, i) => { const x = grados[String(g)] ?? { v: 0, a: 0 }; grados[String(g)] = { v: x.v + 1, a: x.a + (cal.ok[i] ? 1 : 0) }; });
  return { ...est, niv, grados };
}
/** Fracción de melodías limpias del nivel (null si aún no hay ninguna). */
export function precision(est: EstadDictado, nivel: number): number | null {
  const r = est.niv[String(nivel)];
  return r && r.n ? r.a / r.n : null;
}
/** El nivel siguiente, si en las últimas 10 melodías limpias de este nivel hiciste al menos 8. */
export function sugerirNivel(est: EstadDictado, nivel: number): number | null {
  const r = est.niv[String(nivel)];
  if (!r || r.ult.length < ULT || nivel >= NIVELES.length) return null;
  return r.ult.reduce<number>((s, x) => s + x, 0) >= PARA_SUBIR ? nivel + 1 : null;
}
/** Grados que más fallas (con al menos 6 apariciones y menos del 80 % bien), del peor al menos malo. */
export function debiles(est: EstadDictado, max = 3): GradoDebil[] {
  return Object.entries(est.grados)
    .filter(([, r]) => r.v >= 6 && r.a / r.v < 0.8)
    .map(([g, r]) => ({ grado: Number(g), acierto: r.a / r.v, intentos: r.v }))
    .sort((a, b) => a.acierto - b.acierto || a.grado - b.grado).slice(0, max);
}

/** Lo guardado puede venir dañado o de otra versión: se queda solo con lo que tiene la forma esperada. */
export function limpiar(x: unknown): EstadDictado {
  const e = vacias();
  if (!esMapa(x)) return e;
  const p = x['pref'];
  if (esMapa(p)) {
    if (NIVELES.some(n => n.id === p['nivel'])) e.pref.nivel = p['nivel'] as number;
    if (p['modo'] === 'M' || p['modo'] === 'm' || p['modo'] === 'ambos') e.pref.modo = p['modo'];
    if (p['sonar'] === false) e.pref.sonar = false;
  }
  if (esMapa(x['niv'])) {
    for (const [k, r] of Object.entries(x['niv'])) {
      if (!NIVELES.some(n => String(n.id) === k) || !esMapa(r)) continue;
      const n = entero(r['n']), ult = (Array.isArray(r['ult']) ? r['ult'] : []).filter((v): v is 0 | 1 => v === 0 || v === 1).slice(-ULT);
      e.niv[k] = { n, a: Math.min(n, entero(r['a'])), p: Math.min(n, entero(r['p'])), ult };
    }
  }
  if (esMapa(x['grados'])) {
    for (const [k, r] of Object.entries(x['grados'])) {
      if (!/^[1-7]$/.test(k) || !esMapa(r)) continue;
      const v = entero(r['v']);
      e.grados[k] = { v, a: Math.min(v, entero(r['a'])) };
    }
  }
  return e;
}
