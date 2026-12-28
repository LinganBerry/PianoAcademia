import type { Fecha, Letra } from './comun';
import type { PasoAudio } from './teoria';

export type TemaId = 'sol' | 'fa' | 'int-asc' | 'int-desc' | 'int-arm' | 'acordes' | 'prog-oido' | 'arm' | 'arm-num' | 'escala';
export type GrupoTema = 'Pentagrama' | 'Oído' | 'Armaduras y escalas';
export type TipoTema = 'pentagrama' | 'oido' | 'armadura' | 'cuantas' | 'escala';
export type ModoOido = 'asc' | 'desc' | 'arm' | 'acorde' | 'prog';
export type Calidad = 'M' | 'm';

/** Nota escrita: letra, alteración (-1 bemol, 1 sostenido) y octava. */
export interface Nota { l: Letra; a: number; o: number }
export type ClaveId = 'sol' | 'fa';
export interface Clave { nombre: string; base: number; glifo: string; linea: number }

export interface NivelPos { id: number; nombre: string; pos: readonly number[] }
export interface NivelIds { id: number; nombre: string; ids: readonly string[] }
export interface NivelTon { id: number; nombre: string; modo: Calidad; max: number }
export interface NivelBasico { id: number; nombre: string }
/** Intervalo, tipo de acorde o progresión que se oye. */
export interface DatoOido { id: string; nombre: string; n?: number; pasos?: readonly number[]; menor?: boolean }

interface TemaBase { grupo: GrupoTema; nombre: string }
export interface TemaPentagrama extends TemaBase { tipo: 'pentagrama'; niveles: readonly NivelPos[] }
export interface TemaOido extends TemaBase { tipo: 'oido'; modo: ModoOido; prefijo: string; niveles: readonly NivelIds[]; datos: readonly DatoOido[] }
export interface TemaArmadura extends TemaBase { tipo: 'armadura'; niveles: readonly NivelTon[] }
export interface TemaCuantas extends TemaBase { tipo: 'cuantas'; prefijo: string; niveles: readonly NivelTon[] }
export interface TemaEscala extends TemaBase { tipo: 'escala'; prefijo: string; niveles: readonly NivelTon[] }
export type Tema = TemaPentagrama | TemaOido | TemaArmadura | TemaCuantas | TemaEscala;
export type Temas = Record<TemaId, Tema>;

interface PreguntaBase { tema: TemaId; nivel: number; item: string; etiqueta: string }
export interface PreguntaPentagrama extends PreguntaBase { tipo: 'pentagrama'; clave: ClaveId; nota: Nota; respuesta: { l: Letra; a: number } }
export interface PreguntaOido extends PreguntaBase {
  tipo: 'oido'; pasos: PasoAudio[]; notas: number[]; respuesta: { id: string }; corto: string; detalle?: string;
}
export interface PreguntaArmadura extends PreguntaBase { tipo: 'armadura'; clave: ClaveId; f: number; pedido: string; respuesta: { id: string }; detalle: string }
export interface PreguntaCuantas extends PreguntaBase { tipo: 'cuantas'; f: number; pedido: string; respuesta: { id: string }; detalle: string; contexto: string }
export interface PreguntaEscala extends PreguntaBase { tipo: 'escala'; f: number; grado: number; pedido: string; respuesta: { l: Letra; a: number }; detalle: string; contexto: string }
export type Pregunta = PreguntaPentagrama | PreguntaOido | PreguntaArmadura | PreguntaCuantas | PreguntaEscala;
/** Lo que contesta la persona: una letra con su alteración, o el id de un botón. */
export type RespuestaDada = { l: Letra; a: number } | { id: string };

export interface OpcionRespuesta { id: string; texto: string; titulo: string; sub?: string }
export type BotonesRespuesta =
  | { tipo: 'opciones'; opciones: OpcionRespuesta[] }
  | { tipo: 'letras'; letras: Letra[]; alteraciones: boolean };

export interface ItemEstadistica { v: number; a: number; ms: number }
export interface TemaEstadistica { sesiones: number; n: number; a: number; ms: number; ultimas: number[] }
export interface Estadisticas { items: Record<string, ItemEstadistica>; temas: Record<string, TemaEstadistica>; repaso?: ResultadoRepaso }
export interface DiaSemana { f: Fecha; n: number; a: number }
export interface CeldaCalor { id: string; rotulo: string; corta: string; v: number; acierto: number | null }
export interface FilaCalor { titulo: string; celdas: CeldaCalor[] }
export interface PuntoDebil { item: string; rotulo: string; acierto: number; intentos: number }
export interface PuntoLento { item: string; rotulo: string; seg: number; intentos: number }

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
export type PantallaPractica = 'inicio' | 'sesion' | 'resultado' | 'oido' | 'hoy' | 'estadisticas' | 'retos';
export interface Acorde { raiz: string; calidad: Calidad; nombre: string; tonos: { pc: number; nombre: string }[] }

/** Cuánto lleva cada ítem de repaso espaciado. */
export interface EstadoRepaso {
  vistas: number; fallos: number; racha: number; intervalo: number;
  facilidad: number; ultima: Fecha; vence: Fecha; atraso: number;
}
export type ResultadoRepaso = Record<string, EstadoRepaso>;
export interface SesionRepaso { f: Fecha; q: Array<readonly [string, 0 | 1, number]> }

/** Una pantalla de Practicar que se dibuja dentro de su ventana (Progresiones, Digitación, Rearmonizar, Metrónomo). */
export interface ModuloPantalla<O = undefined> {
  abrir(caja: HTMLElement, volver: () => void, opciones?: O): void;
  /** El atrás del teléfono: true si lo usó la pantalla (un paso interno), false si debe salir. */
  atras(): boolean;
}
/** [fecha, canción, acierto, milisegundos] */
export type Intento = [Fecha, string, 0 | 1, number];
export interface RegistroTono { n: number; a: number; f?: Fecha; h?: Intento[] }
export type EstadoTono = 'nuevo' | 'proceso' | 'dominada';
/** Lo que Practicar necesita de Progresiones: las 24 tonalidades y qué canciones hay para practicar. */
export interface ModuloProgresiones extends ModuloPantalla<{ fijo: string }> {
  TODAS: readonly string[];
  TONOS: { M: readonly string[]; m: readonly string[] };
  limpiarTonos(x: unknown): Record<string, RegistroTono>;
  estadoTono(r: RegistroTono | undefined): EstadoTono;
  siguienteTono(tonos: Record<string, RegistroTono>, rng: () => number, calidades: readonly Calidad[]): string;
  /** Calidad de cada progresión disponible en tu repertorio. */
  pool(): ReadonlyArray<{ cal: Calidad }>;
}
export type ModuloDigitacion = ModuloPantalla<{ pc: number; modo: 'mayor' | 'menor' }>;
export interface DatosHoy { f: Fecha; tono: string; pasos: boolean[]; dias: string[] }
