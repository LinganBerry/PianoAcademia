// «Sincronizar mis dispositivos» (en Practicar › Estadísticas) y el pase de este dispositivo. Pones tu clave una vez; el servidor da un pase de
// 30 días y no se vuelve a pedir. Sin pase, la app es 100 % local y no se puede editar ni sincronizar. El protocolo está en music/sync.
import { ajustesParaSync, guardar, leer, copiaProgreso, restaurarAjustes, restaurarProgreso } from '../core/almacenamiento.ts';
import { el } from '../core/dom.ts';
import { CLAVE_LOCAL, entrar, limpiarConfig, MIN_ENTRE, revisar, salir, sesionVigente, sincronizar, traer } from '../music/sync.ts';
import { aplicar, crudo, publico } from '../state/canciones/almacen.ts';
import type { ConfigSync, LocalSync, PedirSync, RepertorioPublico } from '../types';
import { fijarDatos } from './lista.ts';

const cfg = (): ConfigSync => limpiarConfig(leer<unknown>(CLAVE_LOCAL, null));
const poner = (c: ConfigSync): void => { guardar(CLAVE_LOCAL, c); marcarDueno(); };
const pedir: PedirSync = (ruta, init) => fetch(ruta, init);
const esMapa = (v: unknown): v is Record<string, unknown> => typeof v === 'object' && v !== null && !Array.isArray(v);

// Solo el dueño (con pase vigente en este dispositivo) ve el lápiz del editor.
function marcarDueno(): void { document.documentElement.toggleAttribute('data-dueno', sesionVigente(cfg())); }

let ajustesNuevos = false, huboCambio = false, mezclando = false;
const local: LocalSync = {
  estadoLocal() { const d = crudo(); return { v: 1, fecha: new Date().toISOString(), progreso: copiaProgreso().datos, ajustes: ajustesParaSync(), canciones: d.canciones, nombre: d.nombre || '', intro: d.intro || '' }; },
  mezclar(remoto) {
    if (!esMapa(remoto)) return;
    mezclando = true;   // lo que se escribe al mezclar no cuenta como cambio hecho aquí (si no, dos dispositivos se pasarían el turno para siempre)
    try {
      const prog = remoto['progreso'];
      const movidos: string[] = [];
      if (esMapa(prog)) movidos.push(...restaurarProgreso(prog).puso);
      // Ajustes (nombres de las áreas del Timer incluidos): gana el cambio más reciente.
      const { cambiados } = restaurarAjustes(remoto['ajustes']);
      if (cambiados.length) ajustesNuevos = true;
      if (Array.isArray(remoto['canciones'])) {
        const antes = JSON.stringify(publico());
        aplicar({ accion: 'fusionar', canciones: remoto['canciones'], ...(typeof remoto['nombre'] === 'string' ? { nombre: remoto['nombre'] } : {}), ...(typeof remoto['intro'] === 'string' ? { intro: remoto['intro'] } : {}) });
        const ahora = JSON.stringify(publico());
        if (ahora !== antes) { huboCambio = true; fijarDatos(JSON.parse(ahora) as RepertorioPublico); }   // la lista se repinta sola
      }
      if (movidos.length || cambiados.length) { huboCambio = true; document.dispatchEvent(new CustomEvent('pa-ajustes', { detail: [...movidos, ...cambiados] })); }
    } finally { mezclando = false; }
  }
};

// --- tiempos: lo que cambias sube a los ~1,2 s; mientras la app está a la vista se pregunta cada 6 s si otro dispositivo subió algo ---
const ESPERA_CAMBIO = 1200, SONDEO = 6000, SONDEO_LENTO = 30000, REPOSO = 10 * 60 * 1000;
let enCurso: Promise<void> | null = null, aviso = '';
let revVista: number | null = null, pendiente = false, cambios = 0, esperaCambio: number | null = null, sondeo: number | null = null, ultimaActividad = Date.now();
const decir = (t: string): void => { aviso = t; const m = document.getElementById('sync-msg'); if (m) m.textContent = t; };

/** 'completo' baja, mezcla y sube; 'bajar' solo baja y mezcla (lo usa el sondeo, para no devolverle al otro lo que acaba de subir). */
async function hacer(forzar: boolean, modo: 'completo' | 'bajar' = 'completo'): Promise<void> {
  const c = cfg(); if (!sesionVigente(c)) return;
  if (enCurso) return enCurso;
  if (!forzar && c.ultima && Date.now() - Date.parse(c.ultima) < MIN_ENTRE) return;
  const antes = cambios;
  enCurso = (async () => {
    let res;
    huboCambio = false; ajustesNuevos = false;
    try { res = modo === 'bajar' ? await traer(c.token, pedir, local) : await sincronizar(c.token, pedir, local); } catch { res = { ok: false, motivo: 'Sin conexión: se sincroniza cuando vuelva.' } as const; }
    if (res.ok) {
      if (res.rev !== undefined) revVista = res.rev;
      if (modo === 'completo' && cambios === antes) pendiente = false;
      poner({ ...cfg(), ultima: new Date().toISOString() });
      decir(huboCambio ? 'Actualizado desde otro dispositivo' + (ajustesNuevos ? ' (los ajustes que no son del Timer se ven al reabrir la app).' : '.') : 'Sincronizado ahora mismo.');
    } else { if (res.vencida) { poner({}); revVista = null; } decir(res.motivo); }
    enCurso = null; repintar();
    if (cambios !== antes && sesionVigente(cfg())) programarSubida();   // algo cambió mientras se sincronizaba: otra vuelta
  })();
  return enCurso;
}

function programarSubida(): void {
  if (esperaCambio !== null) clearTimeout(esperaCambio);
  esperaCambio = window.setTimeout(() => { esperaCambio = null; void hacer(true); }, ESPERA_CAMBIO);
}
async function sondear(): Promise<void> {
  sondeo = null;
  try {
    const c = cfg();
    if (sesionVigente(c) && document.visibilityState === 'visible' && navigator.onLine && !enCurso) {
      if (pendiente) await hacer(true);
      else {
        const r = await revisar(c.token, pedir);
        if (r.ok) { if (r.rev !== revVista) await hacer(true, 'bajar'); }
        else if (r.vencida) { poner({}); revVista = null; decir(r.motivo); repintar(); }
      }
    }
  } catch { /* sin conexión: se reintenta en el siguiente turno */ }
  programarSondeo();
}
function programarSondeo(): void {
  if (sondeo !== null) return;
  sondeo = window.setTimeout(() => { void sondear(); }, Date.now() - ultimaActividad > REPOSO ? SONDEO_LENTO : SONDEO);
}
/** Al volver a la app, recuperar la conexión o enfocar la ventana: se pregunta ya, sin esperar el turno. */
function adelantar(): void {
  ultimaActividad = Date.now();
  if (sondeo !== null) { clearTimeout(sondeo); sondeo = null; }
  void sondear();
}

const fecha = (iso: string): string => new Date(iso).toLocaleDateString('es-DO', { day: 'numeric', month: 'short', year: 'numeric' });
let tarjetaViva: HTMLElement | null = null;
function repintar(): void { if (tarjetaViva?.isConnected) pintar(tarjetaViva); }
function pintar(caja: HTMLElement): void {
  const c = cfg(), dentro = sesionVigente(c);
  const msg = el('p', { className: 'a', id: 'sync-msg', 'aria-live': 'polite' }, aviso || (c.ultima ? 'Última vez: ' + new Date(c.ultima).toLocaleString('es-DO') : ''));
  if (!dentro) {
    const campo = el('input', { type: 'password', id: 'sync-clave', placeholder: 'Tu clave de sincronización', autocomplete: 'current-password', 'aria-label': 'Clave de sincronización' });
    const entrarYa = async (): Promise<void> => {
      const v = campo.value.trim(); if (!v) { decir('Escribe tu clave.'); return; }
      decir('Entrando…');
      try {
        const r = await entrar(v, pedir);
        if (!r.ok) { decir(r.motivo); return; }
        campo.value = ''; poner({ token: r.sesion.token, hasta: r.sesion.hasta }); decir('Listo: este dispositivo queda dentro 30 días.'); await hacer(true);
      } catch { decir('Sin conexión: hace falta internet para entrar.'); }
      repintar();
    };
    campo.addEventListener('keydown', e => { if (e.key === 'Enter') { e.preventDefault(); void entrarYa(); } });
    caja.replaceChildren(el('h3', {}, 'Sincronizar mis dispositivos'),
      el('p', { className: 'a' }, 'Pon tu clave una sola vez: este dispositivo queda dentro 30 días. Sin la clave nadie puede sincronizar ni cambiar las canciones; tus datos de aquí siguen siendo locales.'),
      campo, el('p', {}, el('button', { type: 'button', id: 'sync-ir', className: 'primario', onclick: () => { void entrarYa(); } }, 'Entrar')), msg);
    return;
  }
  const cerrar = async (todas: boolean): Promise<void> => {
    const t = cfg().token;
    const avisado = t ? await salir(t, pedir, todas) : true;
    poner({}); decir(avisado ? (todas ? 'Cerraste la sesión en todos tus dispositivos.' : 'Cerraste la sesión en este dispositivo.') : 'Cerraste la sesión aquí. Sin conexión no se pudo avisar al servidor: cuando tengas internet, entra y cierra «en todos».');
    repintar();
  };
  caja.replaceChildren(el('h3', {}, 'Sincronizar mis dispositivos'),
    el('p', { className: 'a', id: 'sync-sesion' }, 'Sesión activa hasta el ' + fecha(c.hasta) + '. Lo que cambies llega a tus otros dispositivos en segundos y se suma todo: nada se pierde.'),
    el('p', {}, el('button', { type: 'button', id: 'sync-ir', className: 'primario', onclick: () => { decir('Sincronizando…'); void hacer(true); } }, 'Sincronizar ahora'), ' ',
      el('button', { type: 'button', id: 'sync-salir', onclick: () => { void cerrar(false); } }, 'Cerrar sesión'), ' ',
      el('button', { type: 'button', id: 'sync-salir-todas', onclick: () => { void cerrar(true); } }, 'Cerrar en todos')), msg);
}
export function tarjetaSync(): HTMLElement { const caja = el('div', { id: 'sync-tarjeta' }); tarjetaViva = caja; pintar(caja); return caja; }

/** Marca al dueño al abrir y sincroniza solo: al cargar, a los ~1,2 s de cada cambio y, mientras la app está a la vista, cada 6 s (30 s si no la tocas en 10 min). */
export function iniciarSync(): void {
  marcarDueno();
  document.addEventListener('pa-cambio', () => { if (mezclando || !sesionVigente(cfg())) return; pendiente = true; cambios++; ultimaActividad = Date.now(); programarSubida(); });
  for (const ev of ['pointerdown', 'keydown', 'touchstart'] as const) document.addEventListener(ev, () => { ultimaActividad = Date.now(); }, { passive: true });
  document.addEventListener('visibilitychange', () => {
    if (document.visibilityState === 'visible') adelantar();
    else if (pendiente) void hacer(true);   // se va de la app con algo sin subir: se intenta ya
  });
  addEventListener('online', adelantar); addEventListener('focus', adelantar);
  addEventListener('load', () => { void hacer(false); programarSondeo(); });
}
