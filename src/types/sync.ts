/** Pase de este dispositivo: lo da el servidor al poner la clave y vale 30 días. */
export interface SesionSync { token: string; hasta: string }
/** Lo guardado en este dispositivo: el pase y la última vez que se sincronizó. */
export interface ConfigSync { token?: string; hasta?: string; ultima?: string }
export interface RespuestaMin { status: number; ok: boolean; json(): Promise<unknown> }
export type PedirSync = (ruta: string, init?: RequestInit) => Promise<RespuestaMin>;
export type ResultadoSync = { ok: true; rev?: number } | { ok: false; motivo: string; vencida?: boolean };
export type ResultadoEntrar = { ok: true; sesion: SesionSync } | { ok: false; motivo: string };
/** Lo que la sincronización necesita de este dispositivo (se pasa por parámetro para probarla sin navegador). */
/** Cada sección vive con lo suyo: las canciones, la práctica y el Timer se sincronizan por separado. */
export type Dominio = 'canciones' | 'practica' | 'timer';
export interface LocalSync { estadoLocal(): unknown; mezclar(remoto: unknown, dominios?: readonly Dominio[]): void }
export type ResultadoRev = { ok: true; rev: number } | { ok: false; motivo: string; vencida?: boolean };
