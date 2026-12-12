/** Reparte tus minutos en bloques cortos de áreas distintas y los mezcla sin repetir la misma área dos veces seguidas. Sin DOM. */
import type { AreaId, AreaTemporizador, BloqueTimer, MinutosPorArea, VectorAreas } from '../../types';
import { AREA_IDS } from './areas.ts';

export const AREAS: readonly AreaTemporizador[] = [
  { id: 'solfeo', nombre: 'Solfeo', pista: 'Lectura y ritmo' },
  { id: 'hanon', nombre: 'Hanon', pista: 'Técnica de dedos' },
  { id: 'oido', nombre: 'Canción a oído', pista: 'Sacar de oído' },
  { id: 'thompson', nombre: 'John Thompson', pista: 'Repertorio' }
];
export const PASO = 5, MAX_MIN = 120;
export const BLOQUES = [3, 5, 10] as const;

/** Reparte `minutos` en trozos parejos, ninguno mayor que `max`. */
export function dividir(minutos: number, max: number): number[] {
  if (!(minutos > 0) || !(max > 0)) return [];
  const n = Math.ceil(minutos / max), base = Math.floor(minutos / n), extra = minutos % n;
  return Array.from({ length: n }, (_, i) => base + (i < extra ? 1 : 0));
}

/** `azar` es inyectable para poder probarlo. */
export function armarBloques(minutos: Partial<Record<AreaId, number>> | null | undefined, bloqueMin: number, azar: () => number = Math.random): BloqueTimer[] {
  const pools = new Map<AreaId, number[]>(AREA_IDS.map(id => [id, dividir(Number(minutos?.[id]) || 0, bloqueMin)]));
  const quedan = (id: AreaId): number => pools.get(id)?.length ?? 0;
  const out: BloqueTimer[] = [];
  let ultimo: AreaId | null = null, total = AREA_IDS.reduce((t, id) => t + quedan(id), 0);
  while (total > 0) {
    const vivas = AREA_IDS.filter(id => quedan(id) > 0);
    // Si un área necesita este turno para poder evitar repeticiones, se elige ya.
    let pick: AreaId | undefined = vivas.find(id => id !== ultimo && quedan(id) * 2 > total);
    if (!pick) {
      const cand = vivas.filter(id => id !== ultimo), opciones = cand.length ? cand : vivas;
      let r = azar() * opciones.reduce((t, id) => t + quedan(id), 0);
      for (const id of opciones) { r -= quedan(id); if (r < 0) { pick = id; break; } }
      pick = pick ?? opciones[opciones.length - 1];
    }
    if (!pick) break;
    const min = pools.get(pick)?.shift() ?? 0;
    out.push({ area: pick, seg: min * 60 });
    ultimo = pick; total--;
  }
  return out;
}

/** Solo áreas conocidas, de 0 a 120, de 5 en 5. */
export function limpiarMinutos(x: unknown): MinutosPorArea {
  const fuente = (typeof x === 'object' && x !== null ? x : {}) as Record<string, unknown>;
  const out = { solfeo: 0, hanon: 0, oido: 0, thompson: 0 } satisfies MinutosPorArea;
  for (const id of AREA_IDS) {
    const n = Math.round(Number(fuente[id]) / PASO) * PASO;
    out[id] = Number.isFinite(n) ? Math.min(MAX_MIN, Math.max(0, n)) : 0;
  }
  return out;
}
export const totalMin = (m: Partial<Record<AreaId, number>>): number => AREA_IDS.reduce((t, id) => t + (m[id] ?? 0), 0);

/** Segundos hechos por área → [s, h, o, t]. */
export function aVector(hechos: Partial<Record<AreaId, number>> | null | undefined): VectorAreas {
  const v = (id: AreaId): number => Math.max(0, Math.round(hechos?.[id] ?? 0));
  return [v('solfeo'), v('hanon'), v('oido'), v('thompson')];
}
