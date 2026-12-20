import type { PasoAudio } from './teoria';

export type ModoDictado = 'M' | 'm';
export type ModoElegido = ModoDictado | 'ambos';
/** `min`–`max` notas por melodía. */
export interface NivelDictado { id: number; nombre: string; min: number; max: number }
/** Grados 1–7 de la escala del `modo`, con la tónica en `tonica` (número MIDI). */
export interface MelodiaDictado { modo: ModoDictado; grados: number[]; tonica: number }
export interface Calificacion { ok: boolean[]; aciertos: number; perfecta: boolean }
/** n melodías hechas, a limpias (perfectas y sin pista), p con pista, ult: las últimas (1 = limpia). */
export interface RegistroNivel { n: number; a: number; p: number; ult: Array<0 | 1> }
/** v veces que sonó ese grado, a veces que lo pusiste bien en su lugar. */
export interface RegistroGrado { v: number; a: number }
export interface PrefDictado { nivel: number; modo: ModoElegido; sonar: boolean }
export interface EstadDictado { v: 1; pref: PrefDictado; niv: Record<string, RegistroNivel>; grados: Record<string, RegistroGrado> }
export interface GradoDebil { grado: number; acierto: number; intentos: number }
export interface IntentoDictado { nivel: number; correcta: readonly number[]; dada: readonly number[]; pista: boolean }
export type PasosDictado = PasoAudio[];
