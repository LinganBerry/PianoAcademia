import type { Fecha } from './comun';

export type TemaId = 'sol' | 'fa' | 'int-asc' | 'int-desc' | 'int-arm' | 'acordes' | 'prog-oido' | 'arm' | 'arm-num' | 'escala';
export type GrupoTema = 'Pentagrama' | 'Oído' | 'Armaduras y escalas';
export type TipoTema = 'pentagrama' | 'oido' | 'armadura' | 'cuantas' | 'escala';
export type ModoOido = 'asc' | 'desc' | 'arm' | 'acorde' | 'prog';

export interface Nivel { id: number; [dato: string]: unknown }
export interface Tema {
  grupo: GrupoTema;
  nombre: string;
  tipo: TipoTema;
  niveles: readonly Nivel[];
  modo?: ModoOido;
  prefijo?: string;
  datos?: readonly unknown[];
}
export type Temas = Record<TemaId, Tema>;

/** [ítem, acierto (1) o fallo (0), milisegundos] */
export type Respuesta = readonly [item: string, ok: 0 | 1, ms: number];

export interface SesionPractica {
  id: string;
  t: TemaId;
  /** Nivel. */
  l: number;
  f: Fecha;
  /** Preguntas. */
  n: number;
  /** Aciertos. */
  a: number;
  ms: number;
  q: Respuesta[];
}

export interface DatosPractica {
  servidor: SesionPractica[];
  pend: SesionPractica[];
  /** Rechazadas por el servidor: se guardan, ya no bloquean. */
  apartadas: Record<string, unknown>[];
}

export interface PreferenciasPractica { v: number; nivel: Partial<Record<TemaId, number>> }
export type PantallaPractica = 'inicio' | 'sesion' | 'resultado';
export type Calidad = 'M' | 'm';
export interface Acorde { raiz: string; calidad: Calidad; nombre: string; tonos: { pc: number; nombre: string }[] }

/** Cuánto lleva cada ítem de repaso espaciado. */
export interface EstadoRepaso {
  vistas: number; fallos: number; racha: number; intervalo: number;
  facilidad: number; ultima: Fecha; vence: Fecha; atraso: number;
}
export type ResultadoRepaso = Record<string, EstadoRepaso>;
export interface SesionRepaso { f: Fecha; q: Array<readonly [string, 0 | 1, number]> }
