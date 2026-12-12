export type CompasId = '2/4' | '3/4' | '4/4' | '5/4' | '6/8' | '7/8' | '9/8' | '12/8';
export type SubId = 1 | 2 | 3 | 4;
/** 3 fuerte, 2 medio, 1 suave, 0 mudo. */
export type Acento = 0 | 1 | 2 | 3;
export type SonidoMetro = 'clic' | 'madera' | 'campana';

export interface ConfigMetro {
  bpm: number; compas: CompasId; sub: SubId; swing: number; acentos: Acento[];
  entrena: boolean; cada: number; suma: number; tope: number; sonido: SonidoMetro; vol: number;
}
/** Qué suena en un pulso: fuerza 0 (mudo), 0.5 (subdivisión) o el acento 1–3. */
export interface PulsoMetro { tiempo: number; sub: number; compas: number; bpm: number; fuerza: number; dur: number }
