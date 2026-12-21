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
export interface TonalNote {
  chroma(n: string): number | undefined;
  get(n: string): { empty: boolean; chroma?: number };
  midi(n: string): number | null | undefined;
  enharmonic(n: string): string;
  transpose(n: string, intervalo: string): string;
}
export interface TonalEscala { empty: boolean; notes: string[]; intervals: string[] }
export interface TonalAcorde { empty: boolean; notes: string[]; intervals: string[]; aliases: string[]; name: string; quality: string; tonic: string | null; symbol: string }
export interface TonalTipoAcorde { name: string }
export interface TonalCampo {
  scale: string[]; grades: string[]; triads: string[]; chordsHarmonicFunction: string[]; secondaryDominants?: string[];
}
export interface TonalMayor extends TonalCampo { alteration: number; minorRelative: string }
export interface TonalMenor {
  relativeMajor: string; natural: TonalCampo; harmonic: { scale: string[] }; melodic: { scale: string[] };
}
export interface TonalLib {
  Note: TonalNote;
  Scale: { get(nombre: string): TonalEscala };
  Mode: { triads(modo: string, tonica: string): string[]; seventhChords(modo: string, tonica: string): string[] };
  Chord: { get(simbolo: string): TonalAcorde; getChord(tipo: string, tonica: string): TonalAcorde };
  ChordType: { get(alias: string): TonalTipoAcorde };
  Key: { majorKey(t: string): TonalMayor; minorKey(t: string): TonalMenor };
}

/** Pedazo mínimo de Tone.js (sonido del piano). */
export interface ToneFrecuencia { toFrequency(): number }
export interface ToneInstrumento {
  volume: { value: number };
  triggerAttack(f: number | number[], tiempo?: undefined, vel?: number): void;
  triggerRelease(f: number | number[], tiempo?: undefined): void;
  releaseAll(): void;
  /** Solo el sintetizador de respaldo (PolySynth) lo tiene. */
  set?(o: unknown): void;
  connect(destino: unknown): void;
  disconnect?(): void;
  toDestination(): void;
}
/** La reverb del piano. */
export interface ToneSala { toDestination(): unknown; dispose(): void }
export interface ToneLib {
  Sampler: new (o: { urls: Record<string, string>; baseUrl: string; release: number; onload: () => void; onerror: () => void }) => ToneInstrumento;
  Reverb: new (o: { decay: number; wet: number }) => ToneSala;
  PolySynth: new (voz: unknown, o: unknown) => ToneInstrumento;
  Synth: unknown;
  Frequency(m: number, tipo: 'midi'): ToneFrecuencia;
  start(): Promise<void>;
  Context: new (o?: { clockSource?: string }) => unknown;
  setContext(c: unknown): void;
  getContext(): { clockSource: string; rawContext?: { state: string } };
}

/** Un paso de lo que toca el piano compartido con Practicar. */
/** Notas que suenan a la vez: `en` ms desde el inicio, `dur` segundos, `vel` fuerza (0–1, por defecto .8). */
export interface PasoAudio { midis: number[]; en?: number; dur?: number; vel?: number }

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
