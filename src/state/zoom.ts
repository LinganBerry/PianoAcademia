/** Tamaño de letra: se recuerda en el dispositivo. Independiente del timer y de la música (no importa de ninguno). */
import { guardar, leer } from '../core/almacenamiento.ts';
import { ZOOM_MAX, ZOOM_MIN } from '../types/zoom.ts';

const CLAVE = 'repertorio-zoom';
const acotar = (n: number): number => Math.min(ZOOM_MAX, Math.max(ZOOM_MIN, n));

let escala = acotar(Number(leer<unknown>(CLAVE, 1)) || 1);

export const obtenerZoom = (): number => escala;
/** Fija el tamaño (acotado) y lo guarda. Devuelve el valor final. */
export function fijarZoom(n: number): number {
  escala = acotar(n);
  guardar(CLAVE, escala);
  return escala;
}
/** Mismo redondeo que antes (2 decimales) para que el zoom no acumule error. */
export const cambiarZoom = (delta: number): number => fijarZoom(Math.round((escala + delta) * 100) / 100);
