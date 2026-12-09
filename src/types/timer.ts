import type { Fecha } from './comun';

export type AreaId = 'solfeo' | 'hanon' | 'oido' | 'thompson';
/** Segundos por área, en el orden fijo [solfeo, hanon, oído, thompson]. */
export type VectorAreas = [number, number, number, number];
export type MinutosPorArea = Record<AreaId, number>;

export interface SesionTimer { id: string; f: Fecha; d: VectorAreas }
export interface EstadoTimer { v: 1; ses: SesionTimer[] }
/** Totales que deja TimerPiano en el almacén compartido. */
export interface TotalesTimer { version: 1; sesiones: number; dias: Record<Fecha, VectorAreas> }

export interface ResumenTimer {
  hoy: number;
  semana: number;
  racha: number;
  areas: Record<AreaId, number>;
  registros: number;
}
export type ResumenActual = ResumenTimer & { sincronizado: boolean };

export interface BloqueTimer { area: AreaId; seg: number }
export interface AreaTemporizador { id: AreaId; nombre: string; pista: string }

/** Área tal como se dibuja (con color), y su personalización. */
export interface AreaVisual { id: AreaId; label: string; hint: string; color: string }
export type AreaPersonal = Partial<Pick<AreaVisual, 'label' | 'hint' | 'color'>>;
export type AreasPersonales = Partial<Record<AreaId, AreaPersonal>>;

export interface DiaTimer { key: Fecha; label: string; hoy: boolean }
export interface DiaMapa { key: Fecha; futuro: boolean }
export type NivelDia = 0 | 1 | 2 | 3 | 4;
export interface MensajeFin { titulo: string; texto: string }
export interface ArcoAnillo { id: AreaId; len: number; off: number; C: number }
export type HistorialDias = Record<Fecha, VectorAreas>;
