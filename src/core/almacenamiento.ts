/** localStorage con cuidado: si no hay espacio o está bloqueado, no pasa nada grave (pero se avisa). */
import { fechaLocal } from './fecha.ts';
import type { Dominio, Fecha } from '../types';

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

/** Avisa a la app de que algo que se sincroniza cambió aquí (la sincronización lo sube a los pocos segundos). */
export function avisarCambio(dominio: Dominio): void {
  try { if (typeof document !== 'undefined') document.dispatchEvent(new CustomEvent('pa-cambio', { detail: dominio })); } catch { /* sin documento (pruebas) */ }
}
/** De qué sección es cada dato guardado: así cada pantalla solo sincroniza lo suyo. */
export function dominioDe(clave: string): Dominio {
  const k = clave.split('#')[0] ?? clave;
  if (k === 'repertorio-acordes-vista' || k === 'repertorio-canciones-v1') return 'canciones';
  if (k === 'repertorio-timer-v1' || k === 'repertorio-timer-totales-v1' || k === 'repertorio-timerpiano-v1') return 'timer';
  return 'practica';
}

/** true si quedó guardado; si falla, sale un aviso visible. Si es un ajuste que se sincroniza, anota cuándo cambió. */
export const guardar = (clave: string, valor: unknown): boolean => {
  try {
    const previo = esAjuste(clave) ? crudo(localStorage, clave) : null;
    localStorage.setItem(clave, JSON.stringify(valor));
    if (esAjuste(clave)) sellar(clave, previo, valor);
    if (esAjuste(clave) || esProgreso(clave)) avisarCambio(dominioDe(clave));
    return true;
  } catch { avisarFallo(); return false; }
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
  const d = diasContados(), f = fechaLocal();
  d[f] = (d[f] ?? 0) + 1;
  guardar(DIA, Object.fromEntries(Object.keys(d).sort().slice(-60).map(k => [k, d[k as Fecha]])));
}

/** Solo claves de progreso: nunca el pase de sesión ni las preferencias. */
const PROGRESO = ['repertorio-practica-v1', 'repertorio-reconocer-v1', 'repertorio-retos-v1', 'repertorio-prog-v1', 'repertorio-esc-v1', 'repertorio-ritmo-v1', 'repertorio-dia-v1', 'repertorio-timer-v1', 'repertorio-timer-totales-v1', 'repertorio-tonos-v1', 'repertorio-dictado-v1'] as const;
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
const fechaDe = (s: SesionMinima): string => String((s as unknown as Record<string, unknown>)['f'] ?? '');
const mayor = (a: unknown, b: unknown): number => Math.max(Number(a) || 0, Number(b) || 0);
/** Un tono practicado en dos aparatos: los últimos 10 intentos de ambos, sin repetir, y el mayor de cada contador. */
function unirTono(a: Record<string, unknown>, b: Record<string, unknown>): Record<string, unknown> {
  const h = [...new Map([...lista(a['h']), ...lista(b['h'])].filter(Array.isArray).map(e => [JSON.stringify(e), e])).entries()]
    .sort(([x], [y]) => x.localeCompare(y)).slice(-10).map(([, e]) => e);   // el texto empieza por la fecha: queda en orden
  const fa = String(a['f'] ?? ''), fb = String(b['f'] ?? '');
  const junto: Record<string, unknown> = { ...a, n: mayor(a['n'], b['n']), a: mayor(a['a'], b['a']), f: fa > fb ? fa : fb };
  const mios = new Set(lista(a['h']).map(e => JSON.stringify(e)));
  if (lista(b['h']).some(e => Array.isArray(e) && !mios.has(JSON.stringify(e)))) junto['h'] = h;   // solo si llega algo nuevo
  return junto;
}

/** Suma lo que falta sin pisar nada: sesiones nuevas (por id), el mayor conteo de cada día, y lo demás solo si aquí no había. */
export function restaurarProgreso(datos: Record<string, unknown>, alm: Storage = localStorage): { puso: string[]; sesionesNuevas: number } {
  const puso: string[] = []; let sesionesNuevas = 0;
  const escribir = (k: string, v: unknown): boolean => { try { alm.setItem(k, JSON.stringify(v)); return true; } catch { return false; } };
  for (const [k, v] of Object.entries(datos ?? {})) {
    if (!esProgreso(k)) continue;
    const local = crudo(alm, k);
    if (k === 'repertorio-practica-v1') {
      if (!esMapa(v)) continue;
      const base = esMapa(local) ? local : {};
      const todas = new Map([...lista(base['servidor']), ...lista(base['pend'])].filter(esSes).map(s => [s.id, s]));
      let llegaron = 0;
      for (const x of [...lista(v['servidor']), ...lista(v['pend'])]) {
        if (!esSes(x)) continue;
        const previa = todas.get(x.id);
        if (previa && previa.q.length >= x.q.length) continue;   // la misma sesión guardada a medias: gana la más completa
        todas.set(x.id, x); llegaron++;
      }
      if (!llegaron) continue;
      const orden = [...todas.values()].sort((a, b) => fechaDe(a).localeCompare(fechaDe(b)) || a.id.localeCompare(b.id)).slice(-700);
      if (escribir(k, { servidor: orden.slice(0, -200), pend: orden.slice(-200), apartadas: lista(base['apartadas']) })) { sesionesNuevas += llegaron; puso.push(k); }
    } else if (k === 'repertorio-dia-v1') {
      if (!esMapa(v)) continue;
      const mezcla: Record<string, unknown> = { ...(esMapa(local) ? local : {}) }; let cambio = false;
      for (const [f, n] of Object.entries(v)) {
        const previo = mezcla[f];
        if (esFecha(f) && esConteo(n) && n > (typeof previo === 'number' ? previo : 0)) { mezcla[f] = n; cambio = true; }
      }
      if (cambio && escribir(k, mezcla)) puso.push(k);
    } else if (k === 'repertorio-tonos-v1') {
      // Cada aparato suma intentos por su cuenta: se juntan los dos historiales y se queda el mayor de cada contador.
      if (!esMapa(v)) continue;
      const base: Record<string, unknown> = esMapa(local) ? { ...local } : {}; let cambio = false;
      for (const [t, r] of Object.entries(v)) {
        if (!esMapa(r) || typeof r['n'] !== 'number') continue;
        const prev = base[t];
        if (!esMapa(prev)) { base[t] = r; cambio = true; continue; }
        const junto = unirTono(prev, r);
        if (!mismo(junto, prev)) { base[t] = junto; cambio = true; }
      }
      if (cambio && escribir(k, base)) puso.push(k);
    } else if (k === 'repertorio-timer-v1') {
      // Sesiones del Timer: se unen por id (la misma sesión nunca entra dos veces).
      if (!esMapa(v)) continue;
      const base = lista(esMapa(local) ? local['ses'] : null), ids = new Set(base.map(s => (esMapa(s) ? s['id'] : undefined)));
      const nuevas = lista(v['ses']).filter(s => esSesionTimer(s) && !ids.has(s['id']));
      if (!nuevas.length) continue;
      const todas = [...base, ...nuevas].filter(esSesionTimer).sort((a, b) => (a['f'] === b['f'] ? a['id'].localeCompare(b['id']) : a['f'].localeCompare(b['f']))).slice(-400);
      if (escribir(k, { v: 1, ses: todas })) { sesionesNuevas += nuevas.length; puso.push(k); }
    } else if (k === 'repertorio-timer-totales-v1') {
      // Totales que deja TimerPiano: de cada día y cada área se queda el mayor.
      if (!esMapa(v) || !esMapa(v['dias'])) continue;
      const base = esMapa(local) ? local : { version: 1, sesiones: 0 }, dias: Record<string, unknown> = esMapa(base['dias']) ? { ...base['dias'] } : {};
      let cambio = false;
      for (const [f, d] of Object.entries(v['dias']).slice(0, 400)) {
        if (!esFecha(f) || !vectorTimer(d, 86_400)) continue;
        const previo = vectorTimer(dias[f], 86_400) ? (dias[f] as number[]) : [0, 0, 0, 0], mayor = previo.map((n, i) => Math.max(n, (d as number[])[i] ?? 0));
        if (mayor.some((n, i) => n !== previo[i]) || !(f in dias)) { dias[f] = mayor; cambio = true; }
      }
      const n = Math.max(typeof base['sesiones'] === 'number' ? base['sesiones'] : 0, typeof v['sesiones'] === 'number' ? v['sesiones'] : 0);
      if (cambio && escribir(k, { version: 1, sesiones: n, dias })) puso.push(k);
    } else if (k === 'repertorio-dictado-v1') {
      // Dictado melódico: de cada nivel y de cada tipo de nota se queda el registro con más intentos; tus ajustes de aquí no se tocan.
      if (!esMapa(v)) continue;
      const base: Record<string, unknown> = esMapa(local) ? { ...local } : { v: 1 }; let cambio = false;
      for (const [campo, medida] of [['niv', 'n'], ['tipos', 'v']] as const) {
        const remoto = v[campo]; if (!esMapa(remoto)) continue;
        const previoCampo = base[campo], mezcla: Record<string, unknown> = esMapa(previoCampo) ? { ...previoCampo } : {};
        for (const [id, x] of Object.entries(remoto).slice(0, 20)) {
          const medido = esMapa(x) ? x[medida] : undefined, prev = mezcla[id], pm = esMapa(prev) ? prev[medida] : undefined;
          if (typeof medido === 'number' && medido > (typeof pm === 'number' ? pm : -1)) { mezcla[id] = x; cambio = true; }
        }
        base[campo] = mezcla;
      }
      if (cambio && escribir(k, base)) puso.push(k);
    } else if (k === 'repertorio-prog-v1') {
      // Estadísticas de progresiones: de cada progresión se queda el registro con más intentos.
      if (!esMapa(v) || !esMapa(v['items'])) continue;
      const items: Record<string, unknown> = esMapa(local) && esMapa(local['items']) ? { ...local['items'] } : {}; let cambio = false;
      for (const [id, x] of Object.entries(v['items']).slice(0, 5000)) {
        if (!esMapa(x) || typeof x['v'] !== 'number') continue;
        const previo = items[id], vPrev = esMapa(previo) && typeof previo['v'] === 'number' ? previo['v'] : -1;
        if (x['v'] > vPrev) { items[id] = x; cambio = true; }
      }
      if (cambio && escribir(k, { ...(esMapa(local) ? local : {}), items })) puso.push(k);
    } else if (local === null && escribir(k, v)) puso.push(k);
  }
  return { puso, sesionesNuevas };
}

const vectorTimer = (d: unknown, tope: number): boolean => Array.isArray(d) && d.length === 4 && d.every(n => Number.isInteger(n) && n >= 0 && n <= tope);
const esSesionTimer = (s: unknown): s is { id: string; f: string; d: number[] } =>
  esMapa(s) && typeof s['id'] === 'string' && /^[a-z0-9]{8,24}$/.test(s['id']) && typeof s['f'] === 'string' && esFecha(s['f']) && vectorTimer(s['d'], 14_400);

// ---------- ajustes que viajan entre dispositivos: gana el cambio más reciente ----------
// Cada ajuste lleva la hora de su último cambio. En el Timer, cada área (nombre, descripción, color) tiene la suya: cambiar
// el nombre de «Solfeo» en un aparato y los minutos en otro no se pisan. Quedan en cada aparato: tema, zoom, sonido, pase.
const TIMER_PREF = 'repertorio-timerpiano-v1', AREAS_TIMER = ['solfeo', 'hanon', 'oido', 'thompson'] as const, LOCAL_TIMER = ['areas', 'sonido', 'tema'] as const;
const SELLOS = 'repertorio-ajustes-t-v1', MAX_AJUSTE = 20_000, HOY = 'repertorio-hoy-v1';
const AJUSTES = [TIMER_PREF, 'repertorio-practica-pref', 'repertorio-prog-pref', 'repertorio-metro-pro-v1', 'repertorio-rearm-nivel', 'repertorio-rearm-suma', 'repertorio-oido-sel', 'repertorio-acordes-vista', 'repertorio-hoy-v1'] as const;
const TIMER_AREAS: readonly string[] = AREAS_TIMER.map(a => TIMER_PREF + '#' + a);
const esAjuste = (k: string): boolean => (AJUSTES as readonly string[]).includes(k);
const clavesAjuste = (): string[] => [...AJUSTES, ...TIMER_AREAS];

const sellosDe = (alm: Storage): Record<string, number> => {
  const o = crudo(alm, SELLOS), out: Record<string, number> = {};
  if (esMapa(o)) for (const [k, t] of Object.entries(o)) if (typeof t === 'number' && Number.isFinite(t) && t > 0) out[k] = t;
  return out;
};
const ponerSellos = (alm: Storage, s: Record<string, number>): void => { try { alm.setItem(SELLOS, JSON.stringify(s)); } catch { /* sin espacio: el ajuste ya quedó guardado */ } };
const mismo = (a: unknown, b: unknown): boolean => JSON.stringify(a ?? null) === JSON.stringify(b ?? null);
const sinLocales = (p: Record<string, unknown>): Record<string, unknown> => { const o = { ...p }; for (const k of LOCAL_TIMER) delete o[k]; return o; };
const areaDe = (p: unknown, id: string): unknown => (esMapa(p) && esMapa(p['areas']) ? (p['areas'][id] ?? null) : null);

/** Anota la hora del cambio; en el Timer, solo de lo que cambió (el resto de los ajustes, o cada área por separado). */
function sellar(clave: string, previo: unknown, nuevo: unknown, alm: Storage = localStorage): void {
  const s = sellosDe(alm), ahora = Date.now();
  if (clave !== TIMER_PREF) { if (mismo(previo, nuevo)) return; s[clave] = ahora; }   // volver a guardar lo mismo no lo hace «más nuevo»
  else {
    const a = esMapa(previo) ? previo : {}, b = esMapa(nuevo) ? nuevo : {};
    if (!mismo(sinLocales(a), sinLocales(b))) s[clave] = ahora;
    for (const id of AREAS_TIMER) if (!mismo(areaDe(a, id), areaDe(b, id))) s[TIMER_PREF + '#' + id] = ahora;
  }
  ponerSellos(alm, s);
}
/** Para quien guarda sin pasar por `guardar` (un valor suelto en localStorage). */
export function marcarAjuste(clave: string, alm: Storage = localStorage): void {
  if (!esAjuste(clave)) return;
  const s = sellosDe(alm); s[clave] = Date.now(); ponerSellos(alm, s);
  avisarCambio(dominioDe(clave));
}

export interface Ajuste { v: unknown; t: number }
/** Lo que este dispositivo manda: cada ajuste con su valor y la hora de su último cambio (null = borrado). */
export function ajustesParaSync(alm: Storage = localStorage): Record<string, Ajuste> {
  const s = sellosDe(alm), out: Record<string, Ajuste> = {};
  for (const k of clavesAjuste()) {
    const [base, id] = k.split('#') as [string, string | undefined], v = crudo(alm, base);
    const valor = id !== undefined ? areaDe(v, id) : k === TIMER_PREF ? (esMapa(v) ? sinLocales(v) : null) : v;
    if ((valor !== null && valor !== undefined) || (s[k] ?? 0) > 0) out[k] = { v: valor ?? null, t: s[k] ?? 0 };
  }
  return out;
}

/** Aplica lo remoto: cada ajuste se queda con el valor del cambio más reciente. Devuelve qué cambió en este aparato. */
export function restaurarAjustes(remoto: unknown, alm: Storage = localStorage): { cambiados: string[] } {
  const cambiados: string[] = [];
  if (!esMapa(remoto)) return { cambiados };
  const s = sellosDe(alm), tope = Date.now() + 864e5;
  const escribir = (k: string, v: unknown): boolean => { try { alm.setItem(k, JSON.stringify(v)); return true; } catch { return false; } };
  for (const k of clavesAjuste()) {
    const e = remoto[k];
    if (!esMapa(e) || typeof e['t'] !== 'number' || !Number.isFinite(e['t']) || e['t'] > tope) continue;
    if (k === HOY) {   // «Hoy en el piano»: manda lo más reciente, pero los días completados en cualquier aparato se suman
      const aqui = crudo(alm, k), alla = e['v'];
      if (esMapa(aqui) && esMapa(alla) && JSON.stringify(alla).length <= MAX_AJUSTE) {
        const dias = [...new Set([...lista(aqui['dias']), ...lista(alla['dias'])].filter((d): d is string => typeof d === 'string' && esFecha(d)))].sort().slice(-90);
        const junto = { ...(e['t'] > (s[k] ?? 0) ? alla : aqui), dias };
        if (!mismo(junto, aqui) && escribir(k, junto)) { s[k] = Math.max(s[k] ?? 0, e['t']); cambiados.push(k); }
        continue;
      }
    }
    if (e['t'] <= (s[k] ?? 0)) continue;
    const v = e['v'];
    if (v !== null && JSON.stringify(v ?? null).length > MAX_AJUSTE) continue;
    const [base, id] = k.split('#') as [string, string | undefined], local = crudo(alm, base);
    let ok: boolean;
    if (id !== undefined) {
      if (v !== null && !esMapa(v)) continue;
      const pref: Record<string, unknown> = esMapa(local) ? { ...local } : {}, areas: Record<string, unknown> = esMapa(pref['areas']) ? { ...pref['areas'] } : {};
      if (v === null) delete areas[id]; else areas[id] = v;
      ok = escribir(base, { ...pref, areas });
    } else if (k === TIMER_PREF) {
      if (!esMapa(v)) continue;
      const pref = esMapa(local) ? local : {}, conservar: Record<string, unknown> = {};
      for (const c of LOCAL_TIMER) if (c in pref) conservar[c] = pref[c];
      ok = escribir(k, { ...sinLocales(v), ...conservar });
    } else ok = v === null ? (() => { try { alm.removeItem(k); return true; } catch { return false; } })() : escribir(k, v);
    if (ok) { s[k] = e['t']; cambiados.push(k); }
  }
  if (cambiados.length) ponerSellos(alm, s);
  return { cambiados };
}

/** Identificador corto aleatorio de 16 caracteres hexadecimales. */
export const idNuevo = (): string => {
  try { return crypto.randomUUID().replace(/-/g, '').slice(0, 16); }
  catch { return Array.from({ length: 16 }, () => Math.floor(Math.random() * 16).toString(16)).join(''); }
};
