import type { FechaIso, Tono, TonoOpcional } from './comun';

export interface Parte {
  nombre: string;
  /** Vacío = usa el tono de la canción. */
  tono: TonoOpcional;
  /** Progresión: "G | C D | Em". */
  prog: string;
  pista: string;
  /** Letra de la parte, con acordes entre corchetes. */
  letra: string;
}

export interface Cancion {
  id: string;
  titulo: string;
  artista: string;
  tono: Tono;
  nota: string;
  enlace: string;
  letra: string;
  partes: Parte[];
  creada?: FechaIso;
  actualizada?: FechaIso;
  /** Papelera: solo vaciarla quita canciones de verdad. */
  borrada?: true;
}

/** Lo que el usuario edita (sin id ni marcas de tiempo). */
export type CancionEditable = Omit<Cancion, 'id' | 'creada' | 'actualizada' | 'borrada'>;

export interface Repertorio {
  version: 2;
  nombre: string;
  intro: string;
  actualizado?: string;
  canciones: Cancion[];
}

/** Canción tal como la ve la pantalla (sin la marca de papelera). */
export type CancionPublica = Omit<Cancion, 'borrada'>;

/** Repertorio sin las canciones borradas. */
export type RepertorioPublico = Omit<Repertorio, 'canciones'> & { canciones: Omit<Cancion, 'borrada'>[] };

/** Orden de acordes: letras (C G Am), romanos (I V vi) o números Nashville (1 5 6m). */
export type VistaAcordes = 'letras' | 'romanos' | 'numeros';

/** Una línea de la hoja de acordes ya interpretada. */
export interface SegmentoHoja { ac: string; tx: string }
export type LineaHoja =
  | { t: 'v' }
  | { t: 's'; x: string }
  | { t: 'l'; segs: SegmentoHoja[]; conAc: boolean };

/** Acciones del almacén local (antes las resolvía el servidor). */
export type AccionAlmacen =
  | { accion: 'guardar'; cancion: Partial<Cancion> & Record<string, unknown>; simular?: boolean }
  | { accion: 'borrar'; id: string; simular?: boolean }
  | { accion: 'restaurar'; id: string; simular?: boolean }
  | { accion: 'papelera' }
  | { accion: 'vaciarPapelera'; confirmar: string; simular?: boolean }
  | { accion: 'ajustes'; nombre: string; intro: string; simular?: boolean }
  | { accion: 'fusionar'; canciones: unknown[]; nombre?: string; intro?: string; simular?: boolean }
  | { accion: 'importar'; canciones: unknown[]; nombre?: string; intro?: string; simular?: boolean };

export type ResultadoAlmacen =
  | { ok: true; status: 200; j: { ok: true } & Record<string, unknown> }
  | { ok: false; status: 400 | 507; j: { error: string } };
