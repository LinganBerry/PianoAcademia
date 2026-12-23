/**
 * Sincronización entre tus dispositivos (protocolo, sin DOM): entras UNA vez con tu clave, el servidor te da un pase de 30 días para este
 * dispositivo y con él se baja lo remoto, se mezcla y se sube. Todo se SUMA: gana lo más reciente de cada canción y nunca se pierde progreso.
 * Sin pase válido no se hace nada en el servidor (la app sigue 100 % local). El servidor está en api/sync.js.
 */
import type { ConfigSync, Dominio, LocalSync, PedirSync, ResultadoEntrar, ResultadoRev, ResultadoSync, SesionSync } from '../types';

export const RUTA = '/api/sync', CLAVE_LOCAL = 'repertorio-sync-v1', MIN_ENTRE = 30000;
const VENCIDA = { ok: false, motivo: 'Tu sesión venció. Vuelve a poner tu clave.', vencida: true } as const;

const esMapa = (v: unknown): v is Record<string, unknown> => typeof v === 'object' && v !== null && !Array.isArray(v);
/** Lo guardado en este dispositivo, limpio: solo texto en cada campo. */
export function limpiarConfig(v: unknown): ConfigSync {
  if (!esMapa(v)) return {};
  const c: ConfigSync = {};
  if (typeof v['token'] === 'string' && /^[0-9a-f]{64}$/.test(v['token'])) c.token = v['token'];
  if (typeof v['hasta'] === 'string') c.hasta = v['hasta'];
  if (typeof v['ultima'] === 'string') c.ultima = v['ultima'];
  return c;
}
/** ¿Este dispositivo tiene un pase que todavía no venció? (esto es lo que muestra el lápiz del editor). */
export const sesionVigente = (c: ConfigSync, ahora = Date.now()): c is SesionSync & ConfigSync => !!c.token && !!c.hasta && Date.parse(c.hasta) > ahora;

const cabeza = (token: string): Record<string, string> => ({ Authorization: 'Bearer ' + token, 'Content-Type': 'application/json' });
const dicho = async (r: { json(): Promise<unknown> }): Promise<string> => { try { const j = await r.json(); return esMapa(j) && typeof j['error'] === 'string' ? j['error'] : ''; } catch { return ''; } };

/** Pone la clave una vez: si es correcta, devuelve el pase de 30 días. */
export async function entrar(clave: string, pedir: PedirSync): Promise<ResultadoEntrar> {
  const r = await pedir(RUTA, { method: 'POST', headers: { 'Content-Type': 'application/json' }, cache: 'no-store', body: JSON.stringify({ accion: 'entrar', clave }) });
  if (r.status === 401) return { ok: false, motivo: 'La clave no coincide con la del servidor.' };
  if (r.status === 429) return { ok: false, motivo: 'Demasiados intentos. Espera 10 minutos.' };
  if (r.status === 503) return { ok: false, motivo: 'El servidor aún no está configurado (SYNC_KEY y Upstash en Vercel).' };
  if (!r.ok) return { ok: false, motivo: 'El servidor no respondió.' };
  const j = await r.json();
  if (!esMapa(j) || typeof j['token'] !== 'string' || typeof j['hasta'] !== 'string' || !/^[0-9a-f]{64}$/.test(j['token'])) return { ok: false, motivo: 'El servidor respondió algo raro.' };
  return { ok: true, sesion: { token: j['token'], hasta: j['hasta'] } };
}
/** Cierra la sesión en el servidor (este dispositivo, o todos). Devuelve false si no se pudo avisar (sin conexión). */
export async function salir(token: string, pedir: PedirSync, todas = false): Promise<boolean> {
  try { const r = await pedir(RUTA, { method: 'POST', headers: cabeza(token), cache: 'no-store', body: JSON.stringify({ accion: todas ? 'salir-todas' : 'salir' }) }); return r.ok || r.status === 401; } catch { return false; }
}

/** Texto con las claves ordenadas y sin la fecha del envío: para saber si de verdad hay algo distinto que subir. */
const huella = (v: unknown): string => JSON.stringify(v, (_k, x: unknown) => esMapa(x) ? Object.fromEntries(Object.entries(x).sort(([a], [b]) => a < b ? -1 : 1)) : x);
/** El navegador rechaza `keepalive` con cuerpos de más de 64 KB: solo se pide cuando cabe. */
const TOPE_KEEPALIVE = 60000;

/** Una ronda: baja lo remoto, lo mezcla y sube el resultado (si otro dispositivo guardó mientras tanto, vuelve a mezclar y reintenta). */
export async function sincronizar(token: string, pedir: PedirSync, local: LocalSync): Promise<ResultadoSync> {
  const cab = cabeza(token), vencida = { ok: false, motivo: 'Tu sesión venció. Vuelve a poner tu clave.', vencida: true } as const;
  let r = await pedir(RUTA, { headers: cab, cache: 'no-store' });
  if (r.status === 401) return vencida;
  if (r.status === 503) return { ok: false, motivo: 'El servidor aún no está configurado (SYNC_KEY y Upstash en Vercel).' };
  if (!r.ok) return { ok: false, motivo: 'El servidor no respondió.' };
  let ultimo = await r.json();
  for (let intento = 0; intento < 3; intento++) {
    const u = esMapa(ultimo) ? ultimo : {};
    local.mezclar(u['estado']);
    const estado = local.estadoLocal(), remoto = u['estado'];
    if (esMapa(remoto) && typeof u['rev'] === 'number' && huella({ ...remoto, fecha: undefined }) === huella({ ...(estado as object), fecha: undefined })) return { ok: true, rev: u['rev'] };   // nada nuevo: no se sube
    const cuerpo = JSON.stringify({ rev: u['rev'], estado });
    r = await pedir(RUTA, { method: 'PUT', headers: cab, cache: 'no-store', keepalive: new TextEncoder().encode(cuerpo).length < TOPE_KEEPALIVE, body: cuerpo });
    if (r.status === 401) return vencida;
    if (r.status === 409) { ultimo = await r.json(); continue; }
    if (r.status === 413) return { ok: false, motivo: 'Hay demasiados datos para sincronizar.' };
    if (!r.ok) return { ok: false, motivo: (await dicho(r)) || 'No se pudo subir.' };
    try { const j = await r.json(); if (esMapa(j) && typeof j['rev'] === 'number') return { ok: true, rev: j['rev'] }; } catch { /* sin número de versión: no importa */ }
    return { ok: true };
  }
  return { ok: false, motivo: 'Otro dispositivo estaba guardando; intenta de nuevo.' };
}

/** Pregunta solo «¿en qué versión va lo guardado?» (barato): sirve para enterarse en segundos de lo que subió otro dispositivo. */
export async function revisar(token: string, pedir: PedirSync): Promise<ResultadoRev> {
  const r = await pedir(RUTA + '?rev=1', { headers: cabeza(token), cache: 'no-store' });
  if (r.status === 401) return VENCIDA;
  if (!r.ok) return { ok: false, motivo: 'El servidor no respondió.' };
  const j = await r.json();
  return esMapa(j) && typeof j['rev'] === 'number' ? { ok: true, rev: j['rev'] } : { ok: false, motivo: 'El servidor respondió algo raro.' };
}
/** Solo baja y mezcla lo remoto (no sube nada): así dos dispositivos no se pasan el turno subiendo lo mismo una y otra vez. */
export async function traer(token: string, pedir: PedirSync, local: LocalSync, dominios?: readonly Dominio[]): Promise<ResultadoSync> {
  const r = await pedir(RUTA, { headers: cabeza(token), cache: 'no-store' });
  if (r.status === 401) return VENCIDA;
  if (r.status === 503) return { ok: false, motivo: 'El servidor aún no está configurado (SYNC_KEY y Upstash en Vercel).' };
  if (!r.ok) return { ok: false, motivo: 'El servidor no respondió.' };
  const u = await r.json();
  if (!esMapa(u)) return { ok: false, motivo: 'El servidor respondió algo raro.' };
  local.mezclar(u['estado'], dominios);
  return typeof u['rev'] === 'number' ? { ok: true, rev: u['rev'] } : { ok: true };
}
