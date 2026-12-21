import type { PasoAudio } from './teoria';

export type ModoDictado = 'M' | 'm';
export type ModoElegido = ModoDictado | 'ambos';
/** `min`–`max` notas por melodía. */
export interface NivelDictado { id: number; nombre: string; min: number; max: number }
/** Una nota de la melodía: número MIDI, cuándo empieza (`en`) y cuánto dura (`dur`), ambos en pulsos. */
export interface NotaDictado { midi: number; en: number; dur: number }
/** Un acorde del acompañamiento (solo suena al oírla «con acordes»). */
export interface AcordeDictado { midis: number[]; en: number; dur: number }
export interface MelodiaDictado {
  modo: ModoDictado;
  /** Nota de la tónica (número MIDI, en la octava de la melodía). */
  tonica: number;
  /** «Mi♭ mayor», «La menor»… */
  tono: string;
  /** Pulsos por minuto. */
  bpm: number;
  notas: NotaDictado[];
  acordes: AcordeDictado[];
  /** Nombre de cada nota según la tonalidad (Do, Re♭, Fa♯…). */
  nombres: string[];
}
export interface Calificacion {
  ok: boolean[];
  /** La nota era esa, pero en otra octava. */
  octava: boolean[];
  aciertos: number;
  perfecta: boolean;
}
/** Cómo se llega a una nota: la primera, repetida, paso (de 1 o 2 semitonos), tercera (3–4) o salto (5 o más). */
export type TipoNota = 'ini' | 'rep' | 'paso' | 'ter' | 'sal';
/** n melodías hechas, a perfectas, ult: las últimas (1 = perfecta). */
export interface RegistroNivel { n: number; a: number; ult: Array<0 | 1> }
/** v veces que apareció ese tipo de nota, a veces que la pusiste bien. */
export interface RegistroTipo { v: number; a: number }
export interface PrefDictado { nivel: number; modo: ModoElegido }
export interface EstadDictado { v: 1; pref: PrefDictado; niv: Record<string, RegistroNivel>; tipos: Record<string, RegistroTipo> }
export interface TipoDebil { tipo: TipoNota; texto: string; acierto: number; intentos: number }
export interface IntentoDictado { nivel: number; correcta: readonly number[]; dada: readonly number[] }
export interface VentanaTeclado { inicio: number; fin: number }
export type PasosDictado = PasoAudio[];
