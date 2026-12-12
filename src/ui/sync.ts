// «Sincronizar mis dispositivos» (en Practicar › Estadísticas) y el pase de este dispositivo. Pones tu clave una vez; el servidor da un pase de
// 30 días y no se vuelve a pedir. Sin pase, la app es 100 % local y no se puede editar ni sincronizar. El protocolo está en music/sync.
import { ajustesParaSync, guardar, leer, copiaProgreso, restaurarAjustes, restaurarProgreso } from '../core/almacenamiento.ts';
import { el } from '../core/dom.ts';
import { CLAVE_LOCAL, entrar, limpiarConfig, MIN_ENTRE, salir, sesionVigente, sincronizar } from '../music/sync.ts';
import { aplicar, crudo } from '../state/canciones/almacen.ts';
import type { ConfigSync, LocalSync, PedirSync } from '../types';

const cfg = (): ConfigSync => limpiarConfig(leer<unknown>(CLAVE_LOCAL, null));
const poner = (c: ConfigSync): void => { guardar(CLAVE_LOCAL, c); marcarDueno(); };
const pedir: PedirSync = (ruta, init) => fetch(ruta, init);
const esMapa = (v: unknown): v is Record<string, unknown> => typeof v === 'object' && v !== null && !Array.isArray(v);

// Solo el dueño (con pase vigente en este dispositivo) ve el lápiz del editor.
function marcarDueno(): void { document.documentElement.toggleAttribute('data-dueno', sesionVigente(cfg())); }

let ajustesNuevos = false;
const local: LocalSync = {
  estadoLocal() { const d = crudo(); return { v: 1, fecha: new Date().toISOString(), progreso: copiaProgreso().datos, ajustes: ajustesParaSync(), canciones: d.canciones, nombre: d.nombre || '', intro: d.intro || '' }; },
  mezclar(remoto) {
    if (!esMapa(remoto)) return;
    const prog = remoto['progreso'];
    if (esMapa(prog)) restaurarProgreso(prog);
    // Ajustes (nombres de las áreas del Timer incluidos): gana el cambio más reciente. El Timer se entera para repintarse.
    const { cambiados } = restaurarAjustes(remoto['ajustes']);
    if (cambiados.length) { ajustesNuevos = true; document.dispatchEvent(new CustomEvent('pa-ajustes', { detail: cambiados })); }
    if (Array.isArray(remoto['canciones'])) aplicar({ accion: 'fusionar', canciones: remoto['canciones'], ...(typeof remoto['nombre'] === 'string' ? { nombre: remoto['nombre'] } : {}), ...(typeof remoto['intro'] === 'string' ? { intro: remoto['intro'] } : {}) });
  }
};

let enCurso: Promise<void> | null = null, aviso = '';
const decir = (t: string): void => { aviso = t; const m = document.getElementById('sync-msg'); if (m) m.textContent = t; };
async function hacer(forzar: boolean): Promise<void> {
  const c = cfg(); if (!sesionVigente(c)) return;
  if (enCurso) return enCurso;
  if (!forzar && c.ultima && Date.now() - Date.parse(c.ultima) < MIN_ENTRE) return;
  enCurso = (async () => {
    let res;
    try { res = await sincronizar(c.token, pedir, local); } catch { res = { ok: false, motivo: 'Sin conexión: se sincroniza cuando vuelva.' } as const; }
    if (res.ok) { poner({ ...cfg(), ultima: new Date().toISOString() }); decir(ajustesNuevos ? 'Sincronizado. Hay ajustes nuevos de otro dispositivo: los del Timer ya están; el resto se ve al reabrir la app.' : 'Sincronizado ahora mismo.'); ajustesNuevos = false; }
    else { if (res.vencida) poner({}); decir(res.motivo); }
    enCurso = null; repintar();
  })();
  return enCurso;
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
    el('p', { className: 'a', id: 'sync-sesion' }, 'Sesión activa hasta el ' + fecha(c.hasta) + '. Se suma todo: nada se pierde.'),
    el('p', {}, el('button', { type: 'button', id: 'sync-ir', className: 'primario', onclick: () => { decir('Sincronizando…'); void hacer(true); } }, 'Sincronizar ahora'), ' ',
      el('button', { type: 'button', id: 'sync-salir', onclick: () => { void cerrar(false); } }, 'Cerrar sesión'), ' ',
      el('button', { type: 'button', id: 'sync-salir-todas', onclick: () => { void cerrar(true); } }, 'Cerrar en todos')), msg);
}
export function tarjetaSync(): HTMLElement { const caja = el('div', { id: 'sync-tarjeta' }); tarjetaViva = caja; pintar(caja); return caja; }

/** Marca al dueño al abrir y sincroniza solo (al volver a la app y al cargar), como mucho una vez cada 30 s. */
export function iniciarSync(): void {
  marcarDueno();
  document.addEventListener('visibilitychange', () => { void hacer(false); });
  addEventListener('load', () => { void hacer(false); });
}
