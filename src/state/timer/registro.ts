/** Tiempo practicado: sesiones, racha y totales por área. La lógica no usa el DOM; lo guardado vive en localStorage. */
import type { AreaId, EstadoTimer, Fecha, HistorialDias, ResumenActual, ResumenTimer, SesionTimer, TotalesTimer, VectorAreas } from '../../types';
import { guardar, idNuevo, leer } from '../../core/almacenamiento.ts';
import { acumular, AREA_IDS, esVector, suma, vacio } from './areas.ts';

export const NOMBRES: Record<AreaId, string> = { solfeo: 'Solfeo', hanon: 'Hanon', oido: 'Canción a oído', thompson: 'John Thompson' };
export const PLAN: Partial<Record<AreaId, number>> = { solfeo: 5, oido: 5 };   // lo que esta app entrena: leer y oído
const MAX_REG = 400, MIN_RACHA = 60, MAX_AREA = 14_400, MAX_TOTAL = 43_200;
const CLAVE = 'repertorio-timer-v1', CLAVE_T = 'repertorio-timer-totales-v1';

const dosDigitos = (n: number): string => String(n).padStart(2, '0');
export const fecha = (d = new Date()): Fecha => `${d.getFullYear()}-${dosDigitos(d.getMonth() + 1)}-${dosDigitos(d.getDate())}` as Fecha;
const sumarDias = (f: string, n: number): Fecha => { const d = new Date(f + 'T12:00:00'); d.setDate(d.getDate() + n); return fecha(d); };
const fechaValida = (f: unknown): f is Fecha => typeof f === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(f) && fecha(new Date(f + 'T12:00:00')) === f;
export const minutos = (s: number): number => Math.max(0, Math.round(s / 60));
const esObjeto = (v: unknown): v is Record<string, unknown> => typeof v === 'object' && v !== null && !Array.isArray(v);

/** "#timer=ID.FECHA.s-h-o-t" → sesión, o null si no es de fiar (formato, fecha futura, cifras absurdas). */
export function leerHash(hash: string, hoy: Fecha = fecha()): SesionTimer | null {
  const m = /^#timer=([a-z0-9]{8,24})\.(\d{4}-\d{2}-\d{2})\.(\d{1,5})-(\d{1,5})-(\d{1,5})-(\d{1,5})$/.exec(String(hash || ''));
  if (!m || !m[1] || !fechaValida(m[2]) || m[2] > sumarDias(hoy, 1)) return null;
  const d: VectorAreas = [Number(m[3]), Number(m[4]), Number(m[5]), Number(m[6])], total = suma(d);
  return total < 1 || total > MAX_TOTAL || d.some(x => x > MAX_AREA) ? null : { id: m[1], f: m[2], d };
}

/** Lo guardado se lee con cuidado: lo que no cuadra se descarta. */
export function limpiar(x: unknown): EstadoTimer {
  const ses: SesionTimer[] = [];
  const crudas = esObjeto(x) && Array.isArray(x['ses']) ? (x['ses'] as unknown[]) : [];
  for (const s of crudas) {
    if (esObjeto(s) && typeof s['id'] === 'string' && /^[a-z0-9]{8,24}$/.test(s['id']) && fechaValida(s['f']) && esVector(s['d'], MAX_AREA)) {
      ses.push({ id: s['id'], f: s['f'], d: [...s['d']] as VectorAreas });
    }
  }
  return { v: 1, ses: ses.slice(-MAX_REG) };
}

/** Suma una sesión sin repetirla (el mismo id no entra dos veces). */
export function agregar(est: unknown, reg: SesionTimer): { est: EstadoTimer; nuevo: boolean } {
  const ses = limpiar(est).ses;
  if (ses.some(s => s.id === reg.id)) return { est: { v: 1, ses }, nuevo: false };
  const todas = [...ses, { id: reg.id, f: reg.f, d: [...reg.d] as VectorAreas }].sort((a, b) => (a.f === b.f ? a.id.localeCompare(b.id) : a.f.localeCompare(b.f)));
  return { est: { v: 1, ses: todas.slice(-MAX_REG) }, nuevo: true };
}

/** Hoy, últimos 7 días, racha (≥ 1 min por día; si hoy aún no llegas, cuenta desde ayer) y por área. */
function resumirDias(dias: HistorialDias, hoy: Fecha): Omit<ResumenTimer, 'registros'> {
  const porDia: Record<string, number> = {}, areas = vacio(), desde = sumarDias(hoy, -6);
  let hoyS = 0, semS = 0;
  for (const [f, d] of Object.entries(dias)) {
    const t = suma(d); porDia[f] = t;
    if (f === hoy) hoyS = t;
    if (f >= desde && f <= hoy) { semS += t; acumular(areas, d); }
  }
  let racha = 0, f: Fecha = (porDia[hoy] ?? 0) >= MIN_RACHA ? hoy : sumarDias(hoy, -1);
  while ((porDia[f] ?? 0) >= MIN_RACHA) { racha++; f = sumarDias(f, -1); }
  return { hoy: hoyS, semana: semS, racha, areas: Object.fromEntries(AREA_IDS.map((a, i) => [a, areas[i as 0 | 1 | 2 | 3]])) as Record<AreaId, number> };
}

const porDias = (est: EstadoTimer): HistorialDias => {
  const dias: HistorialDias = {};
  for (const s of est.ses) { const d = dias[s.f] ?? (dias[s.f] = vacio()); acumular(d, s.d); }
  return dias;
};
export function resumen(est: unknown, hoy: Fecha = fecha()): ResumenTimer {
  const e = limpiar(est);
  return { ...resumirDias(porDias(e), hoy), registros: e.ses.length };
}

/** Totales que TimerPiano deja en el almacén compartido: se revisan igual que lo que llega por enlace. */
export function limpiarTotales(x: unknown): TotalesTimer | null {
  if (!esObjeto(x) || x['version'] !== 1) return null;
  const dias: HistorialDias = {};
  const crudos = esObjeto(x['dias']) ? Object.entries(x['dias']).slice(0, 400) : [];
  for (const [f, d] of crudos) if (fechaValida(f) && esVector(d, 86_400)) dias[f] = [...d] as VectorAreas;
  const n = x['sesiones'];
  return { version: 1, sesiones: typeof n === 'number' && Number.isInteger(n) && n >= 0 ? n : 0, dias };
}
export function resumenDeTotales(t: TotalesTimer, hoy: Fecha = fecha()): ResumenTimer {
  return { ...resumirDias(t.dias, hoy), registros: t.sesiones };
}

// --- con almacenamiento ---
export const estado = (): EstadoTimer => limpiar(leer<unknown>(CLAVE, null));

/** Sesiones de este aparato más los totales antiguos de TimerPiano (igual que la pantalla del Timer). */
function todosLosDias(t: TotalesTimer | null): HistorialDias {
  const dias = porDias(estado());
  for (const [f, d] of Object.entries(t?.dias ?? {})) acumular(dias[f as Fecha] ?? (dias[f as Fecha] = vacio()), d);
  return dias;
}
/** Todos los días con al menos un segundo en el Timer (para la racha de Practicar). */
export const diasPracticados = (): Fecha[] => Object.entries(todosLosDias(limpiarTotales(leer<unknown>(CLAVE_T, null)))).filter(([, d]) => suma(d) > 0).map(([f]) => f as Fecha);

export function resumenActual(hoy: Fecha = fecha()): ResumenActual {
  const t = limpiarTotales(leer<unknown>(CLAVE_T, null));
  return { ...resumirDias(todosLosDias(t), hoy), registros: (t?.sesiones ?? 0) + estado().ses.length, sincronizado: !!t };
}

/** Segundos practicados cada uno de los últimos 7 días (hoy incluido). */
export function diasSemanaActual(hoy: Fecha = fecha()): Record<Fecha, number> {
  const t = limpiarTotales(leer<unknown>(CLAVE_T, null));
  const dias = todosLosDias(t);
  const out: Record<Fecha, number> = {};
  for (let f = sumarDias(hoy, -6); f <= hoy; f = sumarDias(f, 1)) out[f] = suma(dias[f]);
  return out;
}

/** Sesión terminada en el temporizador de esta app: [s, h, o, t] en segundos. true si se guardó. */
export function registrar(vector: unknown): boolean {
  if (!esVector(vector, MAX_AREA) || suma(vector) < 1) return false;
  const r = agregar(leer<unknown>(CLAVE, null), { id: idNuevo(), f: fecha(), d: vector });
  if (r.nuevo) guardar(CLAVE, r.est);
  return r.nuevo;
}
