/** 'AAAA-MM-DD' en tu zona horaria. Se arma a mano: el formato que da toLocaleDateString depende del navegador. */
import type { Fecha } from '../types';

const dos = (n: number): string => String(n).padStart(2, '0');
export const fechaLocal = (d: Date = new Date()): Fecha => `${d.getFullYear()}-${dos(d.getMonth() + 1)}-${dos(d.getDate())}` as Fecha;
