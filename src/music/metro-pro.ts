/**
 * Metrónomo completo (lógica pura, sin DOM ni audio): compás, subdivisión, acentos por tiempo, swing, tap tempo y
 * entrenador de tempo (sube solo cada N compases). La pantalla y el audio están en ui/metro-pro.
 */
import type { Acento, CompasId, ConfigMetro, PulsoMetro, SonidoMetro, SubId } from '../types';

export const MIN = 20, MAX = 300;
export const COMPASES: Record<CompasId, number> = { '2/4': 2, '3/4': 3, '4/4': 4, '5/4': 5, '6/8': 6, '7/8': 7, '9/8': 9, '12/8': 12 };
export const SUBS: Record<SubId, string> = { 1: '♩', 2: '♪♪', 3: '3', 4: '♬' };
const TEMPOS: ReadonlyArray<readonly [number, string]> = [[40, 'Grave'], [60, 'Largo'], [66, 'Larghetto'], [76, 'Adagio'], [108, 'Andante'], [120, 'Moderato'], [156, 'Allegro'], [176, 'Vivace'], [200, 'Presto'], [MAX + 1, 'Prestissimo']];
const SONIDOS: readonly SonidoMetro[] = ['clic', 'madera', 'campana'];

export const limitar = (b: unknown): number => { const n = Math.round(Number(b)); return Number.isFinite(n) ? Math.min(MAX, Math.max(MIN, n)) : 100; };
export const nombreTempo = (b: number): string => (TEMPOS.find(([m]) => b < m) ?? TEMPOS[TEMPOS.length - 1])?.[1] ?? '';
export const acentosPor = (t: number): Acento[] => Array.from({ length: t }, (_, i): Acento => (i === 0 ? 3 : 1));
const esCompas = (c: unknown): c is CompasId => typeof c === 'string' && Object.hasOwn(COMPASES, c);
const esSub = (s: unknown): s is SubId => s === 1 || s === 2 || s === 3 || s === 4;
const esAcento = (a: unknown): a is Acento => a === 0 || a === 1 || a === 2 || a === 3;

export const CFG0: ConfigMetro = { bpm: 100, compas: '4/4', sub: 1, swing: 50, acentos: acentosPor(4), entrena: false, cada: 4, suma: 5, tope: 160, sonido: 'clic', vol: 0.8 };

/** Valores de referencia del swing: porcentaje del par que dura la primera nota. */
export const SWINGS: ReadonlyArray<readonly [number, string]> = [[50, 'Recto'], [58, 'Ligero'], [67, 'Tresillo'], [75, 'Marcado']];
/** El swing actúa por pares de notas: corcheas y semicorcheas. */
export const admiteSwing = (s: SubId): boolean => s === 2 || s === 4;

/** Limpia cualquier configuración (guardada o a medias) hasta dejarla válida. */
export function limpiar(c?: unknown): ConfigMetro {
  const o: Record<string, unknown> = { ...CFG0, ...(typeof c === 'object' && c !== null ? c : {}) };
  const compas = esCompas(o['compas']) ? o['compas'] : '4/4', t = COMPASES[compas];
  const ac = Array.isArray(o['acentos']) ? (o['acentos'] as unknown[]) : [];
  const num = (v: unknown, por: number, min: number, max: number): number => Math.min(max, Math.max(min, Math.round(Number(v)) || por));
  const vol = Number(o['vol']) || 0.8;
  return {
    bpm: limitar(o['bpm']), compas,
    sub: esSub(o['sub']) ? o['sub'] : 1,
    swing: num(o['swing'], 50, 50, 75),
    acentos: Array.from({ length: t }, (_, i): Acento => { const a = ac[i]; return esAcento(a) ? a : i === 0 ? 3 : 1; }),
    entrena: !!o['entrena'], cada: num(o['cada'], 4, 1, 32), suma: num(o['suma'], 5, 1, 20), tope: limitar(o['tope']),
    sonido: SONIDOS.find(s => s === o['sonido']) ?? 'clic',
    vol: Math.min(1, Math.max(0.1, vol))
  };
}

/** Qué suena en el pulso número i (contando subdivisiones desde 0): tiempo, subdivisión, compás, tempo de ese compás, fuerza y duración en segundos. */
export function plan(cfg: ConfigMetro, i: number): PulsoMetro {
  const t = COMPASES[cfg.compas], s = cfg.sub, compas = Math.floor(i / (t * s)), dentro = i % (t * s), tiempo = Math.floor(dentro / s), sub = dentro % s;
  const bpm = cfg.entrena ? Math.min(Math.max(cfg.tope, cfg.bpm), cfg.bpm + cfg.suma * Math.floor(compas / cfg.cada)) : cfg.bpm;
  const parte = admiteSwing(s) ? (2 / s) * (sub % 2 === 0 ? cfg.swing / 100 : 1 - cfg.swing / 100) : 1 / s;
  const ac = cfg.acentos[tiempo] ?? 1;
  return { tiempo, sub, compas, bpm, fuerza: sub === 0 ? ac : (ac === 0 ? 0 : 0.5), dur: (60 / bpm) * parte };
}

/** Tap tempo: con las marcas (ms) de los últimos toques devuelve el bpm medio, o null si aún no hay dos toques seguidos. Un parón largo empieza de cero. */
export function tap(marcas: number[], ahora: number): number | null {
  const ultima = marcas[marcas.length - 1];
  const m = ultima !== undefined && ahora - ultima > 2500 ? [ahora] : [...marcas, ahora].slice(-6);
  marcas.length = 0; marcas.push(...m);
  const primera = m[0], fin = m[m.length - 1];
  if (m.length < 2 || primera === undefined || fin === undefined) return null;
  return limitar(60000 / ((fin - primera) / (m.length - 1)));
}
