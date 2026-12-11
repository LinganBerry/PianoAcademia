import type { Calidad } from './practicar';

export interface NotaLeida { letra: number; alt: number; largo: number }
export interface TonoLeido { nota: NotaLeida; menor: boolean }
/** Lo mínimo que se lee de una canción para sacar sus progresiones. */
export interface ParteFuente { nombre?: string; tono?: string; prog?: string }
export interface CancionFuente { id?: string; titulo?: string; artista?: string; tono?: string; borrada?: boolean; partes?: readonly ParteFuente[] }
/** Una progresión de tus canciones (una parte con acordes). */
export interface ProgresionDisponible {
  item: string; titulo: string; artista: string; parte: string; tono: string; cal: Calidad;
  grupos: string[][]; formula: string; original: string;
}
export interface OpcionesReto { calidad?: Calidad | 'ambos'; tono?: 'azar' | 'original'; repasar?: boolean; fijo?: string }
export interface RetoProgresion extends ProgresionDisponible { destino: string; acordes: string }
export interface ItemProg { v: number; a: number; ms: number; mejor: number }
export interface EstadProg { items: Record<string, ItemProg> }
export interface FilaResumen extends ProgresionDisponible, ItemProg { prom: number }
export interface ResumenProg { v: number; a: number; repasar: FilaResumen[] }
