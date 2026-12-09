import type { AreaId, VectorAreas } from '../../types';

/** Orden fijo de las áreas: así se guarda cada vector [s, h, o, t]. */
export const AREA_IDS = ['solfeo', 'hanon', 'oido', 'thompson'] as const satisfies readonly AreaId[];
export const INDICES = [0, 1, 2, 3] as const;
export const vacio = (): VectorAreas => [0, 0, 0, 0];
export const suma = (v: readonly number[] | undefined): number => (Array.isArray(v) ? v.reduce((a, b) => a + b, 0) : 0);
/** Suma `origen` dentro de `destino`, área por área. */
export function acumular(destino: VectorAreas, origen: readonly number[]): void {
  for (const i of INDICES) destino[i] += origen[i] ?? 0;
}
export const esVector = (d: unknown, tope: number): d is VectorAreas =>
  Array.isArray(d) && d.length === 4 && d.every(n => Number.isInteger(n) && n >= 0 && n <= tope);
