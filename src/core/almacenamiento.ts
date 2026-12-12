/** localStorage con cuidado: si no hay espacio o está bloqueado, no pasa nada grave (pero se avisa). */
import type { Fecha } from '../types';

export const leer = <T>(clave: string, def: T): T => {
  try {
    const v: unknown = JSON.parse(localStorage.getItem(clave) ?? 'null');
    return v === null || v === undefined ? def : (v as T);
  } catch { return def; }
};

let avisoFallo: HTMLDivElement | null = null;
function avisarFallo(): void {
  if (!document.body || avisoFallo?.isConnected) return;
  const aviso = document.createElement('div');
  aviso.setAttribute('role', 'alert');
  aviso.className = 'aviso-guardado';
  aviso.textContent = 'No se pudo guardar en este dispositivo (sin espacio o bloqueado). Descarga una copia en Practicar antes de cerrar. Toca para ocultar.';
  aviso.onclick = () => aviso.remove();
  document.body.append(aviso);
  avisoFallo = aviso;
}

/** true si quedó guardado; si falla, sale un aviso visible. */
export const guardar = (clave: string, valor: unknown): boolean => {
  try { localStorage.setItem(clave, JSON.stringify(valor)); return true; } catch { avisarFallo(); return false; }
};

const DIA = 'repertorio-dia-v1';
const esFecha = (f: string): f is Fecha => /^\d{4}-\d{2}-\d{2}$/.test(f);
const esConteo = (n: unknown): n is number => typeof n === 'number' && Number.isInteger(n) && n > 0 && n < 1e6;
const esMapa = (v: unknown): v is Record<string, unknown> => typeof v === 'object' && v !== null && !Array.isArray(v);

/** Preguntas respondidas por día en Reconocer, Progresiones y Escalas. */
export function diasContados(): Record<Fecha, number> {
  const d = leer<unknown>(DIA, {}), out: Record<Fecha, number> = {};
  if (esMapa(d)) for (const [f, n] of Object.entries(d)) if (esFecha(f) && esConteo(n)) out[f] = n;
  return out;
}
export function contarHoy(): void {
  const d = diasContados(), f = new Date().toLocaleDateString('en-CA') as Fecha;
  d[f] = (d[f] ?? 0) + 1;
  guardar(DIA, Object.fromEntries(Object.keys(d).sort().slice(-60).map(k => [k, d[k as Fecha]])));
}

/** Solo claves de progreso: nunca el pase de sesión ni las preferencias. */
const PROGRESO = ['repertorio-practica-v1', 'repertorio-reconocer-v1', 'repertorio-retos-v1', 'repertorio-prog-v1', 'repertorio-esc-v1', 'repertorio-ritmo-v1', 'repertorio-dia-v1', 'repertorio-timer-v1', 'repertorio-timer-totales-v1', 'repertorio-tonos-v1'] as const;
const esProgreso = (k: string): boolean => (PROGRESO as readonly string[]).includes(k);

const crudo = (alm: Storage, k: string): unknown => { try { const v: unknown = JSON.parse(alm.getItem(k) ?? 'null'); return v === undefined ? null : v; } catch { return null; } };

export interface CopiaProgreso {
  app: 'PianoAcademia'; tipo: 'progreso'; version: 1; fecha: string; datos: Record<string, unknown>;
}
export function copiaProgreso(alm: Storage = localStorage): CopiaProgreso {
  const datos: Record<string, unknown> = {};
  for (const k of PROGRESO) { const v = crudo(alm, k); if (v !== null) datos[k] = v; }
  return { app: 'PianoAcademia', tipo: 'progreso', version: 1, fecha: new Date().toISOString(), datos };
}

export type LecturaCopia = { ok: true; datos: Record<string, unknown> } | { ok: false; motivo: string };
export function leerCopiaProgreso(texto: unknown): LecturaCopia {
  if (typeof texto !== 'string' || texto.length > 8e6) return { ok: false, motivo: 'El archivo es demasiado grande.' };
  let c: unknown;
  try { c = JSON.parse(texto); } catch { return { ok: false, motivo: 'No se pudo leer: no es una copia válida.' }; }
  if (!esMapa(c) || c['tipo'] !== 'progreso' || !esMapa(c['datos'])) return { ok: false, motivo: 'Ese archivo no es una copia de progreso de PianoAcademia.' };
  const entrada = c['datos'], datos: Record<string, unknown> = {};
  for (const k of PROGRESO) { const v = entrada[k]; if (k in entrada && v !== null) datos[k] = v; }
  return Object.keys(datos).length ? { ok: true, datos } : { ok: false, motivo: 'La copia no trae progreso.' };
}

interface SesionMinima { id: string; t: string; q: unknown[] }
const esSes = (s: unknown): s is SesionMinima => esMapa(s) && typeof s['id'] === 'string' && typeof s['t'] === 'string' && Array.isArray(s['q']);
const lista = (v: unknown): unknown[] => (Array.isArray(v) ? v : []);

/** Suma lo que falta sin pisar nada: sesiones nuevas (por id), el mayor conteo de cada día, y lo demás solo si aquí no había. */
export function restaurarProgreso(datos: Record<string, unknown>, alm: Storage = localStorage): { puso: string[]; sesionesNuevas: number } {
  const puso: string[] = []; let sesionesNuevas = 0;
  const escribir = (k: string, v: unknown): boolean => { try { alm.setItem(k, JSON.stringify(v)); return true; } catch { return false; } };
  for (const [k, v] of Object.entries(datos ?? {})) {
    if (!esProgreso(k)) continue;
    const local = crudo(alm, k);
    if (k === 'repertorio-practica-v1') {
      if (!esMapa(v)) continue;
      const base = esMapa(local) ? local : {}, servidor = lista(base['servidor']), pend = lista(base['pend']);
      const ids = new Set([...servidor, ...pend].map(s => (esMapa(s) ? s['id'] : undefined)));
      const nuevas = [...lista(v['servidor']), ...lista(v['pend'])].filter((s): s is SesionMinima => esSes(s) && !ids.has(s.id));
      if (!nuevas.length) continue;
      const aPend = nuevas.slice(-200), resto = nuevas.slice(0, -200);
      if (escribir(k, { servidor: [...servidor, ...resto].slice(-500), pend: [...pend, ...aPend].slice(-200), apartadas: lista(base['apartadas']) })) { sesionesNuevas += nuevas.length; puso.push(k); }
    } else if (k === 'repertorio-dia-v1') {
      if (!esMapa(v)) continue;
      const mezcla: Record<string, unknown> = { ...(esMapa(local) ? local : {}) }; let cambio = false;
      for (const [f, n] of Object.entries(v)) {
        const previo = mezcla[f];
        if (esFecha(f) && esConteo(n) && n > (typeof previo === 'number' ? previo : 0)) { mezcla[f] = n; cambio = true; }
      }
      if (cambio && escribir(k, mezcla)) puso.push(k);
    } else if (k === 'repertorio-tonos-v1') {
      if (!esMapa(v)) continue;
      const base: Record<string, unknown> = esMapa(local) ? { ...local } : {}; let cambio = false;
      for (const [t, r] of Object.entries(v)) {
        const n = esMapa(r) ? r['n'] : undefined, prev = base[t], nPrev = esMapa(prev) ? prev['n'] : undefined;
        if (typeof n === 'number' && (!esMapa(prev) || (typeof nPrev === 'number' && nPrev < n))) { base[t] = r; cambio = true; }
      }
      if (cambio && escribir(k, base)) puso.push(k);
    } else if (local === null && escribir(k, v)) puso.push(k);
  }
  return { puso, sesionesNuevas };
}

/** Identificador corto aleatorio de 16 caracteres hexadecimales. */
export const idNuevo = (): string => {
  try { return crypto.randomUUID().replace(/-/g, '').slice(0, 16); }
  catch { return Array.from({ length: 16 }, () => Math.floor(Math.random() * 16).toString(16)).join(''); }
};
