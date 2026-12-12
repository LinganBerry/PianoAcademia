import type { Calidad } from './practicar';

export type ModoEscala = 'mayor' | 'menor' | 'armonica' | 'melodica' | 'dorica' | 'frigia' | 'lidia' | 'mixolidia' | 'locria' | 'cromatica';
/** 'd' derecha, 'i' izquierda. */
export type Mano = 'd' | 'i';
export type Direccion = 'sube' | 'baja' | 'ida';
export interface DefModo { nombre: string; grados: readonly number[]; familia: Calidad; rot?: number; cromatica?: true }
/** Una nota que se toca (número MIDI) con el dedo que le toca (1 pulgar … 5 meñique). */
export interface NotaDedo { midi: number; dedo: number }
export interface RetoEscala { modo: ModoEscala; pc: number; mano: Mano }
export interface PrefDigitacion { modo: ModoEscala; pc: number; mano: Mano | 'ambas'; octavas: 1 | 2; dir: Direccion; bpm: number }
