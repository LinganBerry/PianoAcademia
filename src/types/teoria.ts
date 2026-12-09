export type PestanaTeoria = 'escalas' | 'acordes' | 'circulo';
export type EscalaMayorMenor = 'mayor' | 'menor';

export interface EstadoTeoria {
  tab: PestanaTeoria;
  /** Tónica con el nombre de práctica (Db, Eb, F#, Ab, Bb). */
  tonica: string;
  /** Id de modo de Tonal: 'ionian', 'mixolydian', 'aeolian'. */
  modo: string;
  /** Otra escala de Tonal ('' = ninguna). */
  otra: string;
  /** Sufijo de tipo de acorde: '', 'm', 'maj7'… */
  tipo: string;
  cual: EscalaMayorMenor;
}

export type ParOpcion = readonly [id: string, rotulo: string];
export type ParModo = readonly [id: string, rotulo: string, apodo?: string];

/** Intervalo de Tonal partido: "3M" → { n: 3, q: 'M' }. */
export interface IntervaloPartido { n: number; q: string }

/** Pedazo mínimo de la librería Tonal que usa la pantalla (se carga bajo demanda). */
export interface TonalNote { chroma(n: string): number | undefined }
export interface TonalLib { Note: TonalNote; [modulo: string]: unknown }

export interface Leccion {
  id: string;
  titulo: string;
  temas: string[];
  puntos: string[];
  visual?: VisualLeccion;
}
export type VisualLeccion =
  | { tipo: 'pentagrama'; clave: 'sol' | 'fa'; nota: [letra: string, alteracion: string, octava: number] }
  | { tipo: 'armadura'; clave: 'sol' | 'fa'; f: number }
  | { tipo: 'teclado'; marcar: number[] };
