// «Sincronizar mis dispositivos» (en Practicar › Estadísticas) y el pase de este dispositivo. Pones tu clave una vez; el servidor da un pase de
// 30 días y no se vuelve a pedir. Sin pase, la app es 100 % local y no se puede editar ni sincronizar. El protocolo está en music/sync.
import { ajustesParaSync, copiaProgreso, dominioDe, guardar, leer, restaurarAjustes, restaurarProgreso } from '../core/almacenamiento.ts';
import { el } from '../core/dom.ts';
import { CLAVE_LOCAL, entrar, limpiarConfig, MIN_ENTRE, revisar, salir, sesionVigente, sincronizar, traer } from '../music/sync.ts';
import { aplicar, crudo, publico } from '../state/canciones/almacen.ts';
import type { ConfigSync, Dominio, LocalSync, PedirSync, RepertorioPublico } from '../types';
import { fijarDatos } from './lista.ts';

const cfg = (): ConfigSync => limpiarConfig(leer<unknown>(CLAVE_LOCAL, null));
const poner = (c: ConfigSync): void => { guardar(CLAVE_LOCAL, c); marcarDueno(); };
const pedir: PedirSync = (ruta, init) => fetch(ruta, init);
const esMapa = (v: unknown): v is Record<string, unknown> => typeof v === 'object' && v !== null && !Array.isArray(v);

// Solo el dueño (con pase vigente en este dispositivo) ve el lápiz del editor.
function marcarDueno(): void { document.documentElement.toggleAttribute('data-dueno', sesionVigente(cfg())); }

let huboCambio = false, mezclando = false;
const filtrar = (m: Record<string, unknown>, quiere: (d: Dominio) => boolean): Record<string, unknown> => Object.fromEntries(Object.entries(m).filter(([k]) => quiere(dominioDe(k))));
const local: LocalSync = {
  estadoLocal() { const d = crudo(); return { v: 1, fecha: new Date().toISOString(), progreso: copiaProgreso().datos, ajustes: ajustesParaSync(), canciones: d.canciones, nombre: d.nombre || '', intro: d.intro || '', ...(d.cabeceraT ? { cabeceraT: d.cabeceraT } : {}) }; },
  /** Sin `dominios` mezcla todo (sincronización completa); con ellos, solo lo de esa sección (cada pantalla vive con lo suyo). */
  mezclar(remoto, dominios) {
    if (!esMapa(remoto)) return;
    const quiere = (d: Dominio): boolean => !dominios || dominios.includes(d);
    mezclando = true;   // lo que se escribe al mezclar no cuenta como cambio hecho aquí (si no, dos dispositivos se pasarían el turno para siempre)
    try {
      const prog = remoto['progreso'], aj = remoto['ajustes'];
      const movidos = esMapa(prog) ? restaurarProgreso(filtrar(prog, quiere)).puso : [];
      const { cambiados } = restaurarAjustes(esMapa(aj) ? filtrar(aj, quiere) : null);   // ajustes (nombres de las áreas del Timer incluidos): gana el cambio más reciente
      if (quiere('canciones') && Array.isArray(remoto['canciones'])) {
        const antes = JSON.stringify(publico());
        aplicar({ accion: 'fusionar', canciones: remoto['canciones'], ...(typeof remoto['nombre'] === 'string' ? { nombre: remoto['nombre'] } : {}), ...(typeof remoto['intro'] === 'string' ? { intro: remoto['intro'] } : {}), ...(typeof remoto['cabeceraT'] === 'string' ? { cabeceraT: remoto['cabeceraT'] } : {}) });
        const ahora = JSON.stringify(publico());
        if (ahora !== antes) { huboCambio = true; fijarDatos(JSON.parse(ahora) as RepertorioPublico); }   // la lista se repinta sola
      }
      const claves = [...movidos, ...cambiados];
      if (claves.length) {
        huboCambio = true;
        for (const d of new Set(claves.map(dominioDe))) document.dispatchEvent(new CustomEvent('pa-sync', { detail: { dominio: d, claves: claves.filter(k => dominioDe(k) === d) } }));
      }
    } finally { mezclando = false; }
  }
};

// --- cada sección vive con lo suyo ---
// Canciones (lista) y el inicio del Timer se mantienen al día en vivo (pregunta cada 6 s); Practicar solo al entrar a su inicio; Teoría, una canción
// abierta, un ejercicio o una sesión de Timer en marcha no preguntan nada. Lo que cambias en Canciones y Timer sube a los ~1,2 s; lo de Practicar,
// al salir de la sección (o tras 1 min sin tocar nada), para no subir todo tras cada respuesta.
const ESPERA_CAMBIO = 1200, ESPERA_PRACTICA = 60000, SONDEO = 6000, SONDEO_LENTO = 30000, REPOSO = 10 * 60 * 1000, ESPERA_MAX = 5 * 60 * 1000;
let fallos = 0, ultimoAdelanto = 0;   // tras cada subida o bajada fallida se espera el doble, para no insistir cada 6 s
type Seccion = { id: string; dominio: Dominio | null; vivo: boolean };
const visible = (id: string): HTMLElement | null => { const n = document.getElementById(id); return n && !n.hidden ? n : null; };
function seccion(): Seccion {
  const t = visible('timer'); if (t) return { id: 'timer:' + (t.dataset['vista'] ?? ''), dominio: t.dataset['vista'] === 'inicio' ? 'timer' : null, vivo: true };
  const p = visible('practica'); if (p) return { id: 'practica:' + (p.dataset['pantalla'] ?? ''), dominio: p.dataset['pantalla'] === 'inicio' ? 'practica' : null, vivo: false };
  if (visible('teoria')) return { id: 'teoria', dominio: null, vivo: false };
  if (visible('cancion')) return { id: 'cancion', dominio: null, vivo: false };
  return { id: 'lista', dominio: 'canciones', vivo: true };
}
let enCurso: Promise<void> | null = null, modoEnCurso: 'completo' | 'bajar' = 'completo', aviso = '';
const revDe: Partial<Record<Dominio, number>> = {};
let pendiente = false, pendientePractica = false, cambios = 0, esperaCambio: number | null = null, esperaPractica: number | null = null, sondeo: number | null = null, ultimaActividad = Date.now();
let actual = seccion().id;
const decir = (t: string): void => { aviso = t; const m = document.getElementById('sync-msg'); if (m) m.textContent = t; };
const olvidarRevs = (): void => { delete revDe.canciones; delete revDe.practica; delete revDe.timer; };

/** 'completo' baja, mezcla y sube todo; 'bajar' solo baja y mezcla lo de `dominios` (lo usa cada sección, sin devolverle al otro lo que acaba de subir). */
async function hacer(forzar: boolean, modo: 'completo' | 'bajar' = 'completo', dominios?: readonly Dominio[]): Promise<void> {
  const c = cfg(); if (!sesionVigente(c)) return;
  // Si solo se estaba bajando, la subida pedida se hace después (antes se daba por hecha y no subía).
  if (enCurso) return modo === 'completo' && modoEnCurso === 'bajar' ? enCurso.then(() => hacer(forzar)) : enCurso;
  modoEnCurso = modo;
  if (!forzar && c.ultima && Date.now() - Date.parse(c.ultima) < MIN_ENTRE) return;
  const antes = cambios;
  enCurso = (async () => {
    let res;
    huboCambio = false;
    try { res = modo === 'bajar' ? await traer(c.token, pedir, local, dominios) : await sincronizar(c.token, pedir, local); } catch { res = { ok: false, motivo: 'Sin conexión: se sincroniza cuando vuelva.' } as const; }
    fallos = res.ok ? 0 : Math.min(fallos + 1, 6);
    if (res.ok) {
      if (res.rev !== undefined) for (const d of (modo === 'bajar' && dominios ? dominios : (['canciones', 'practica', 'timer'] as const))) revDe[d] = res.rev;
      if (modo === 'completo' && cambios === antes) { pendiente = false; pendientePractica = false; }
      poner({ ...cfg(), ultima: new Date().toISOString() });
      decir(huboCambio ? 'Actualizado desde otro dispositivo.' : 'Sincronizado ahora mismo.');
    } else { if (res.vencida) { poner({}); olvidarRevs(); } decir(res.motivo); }
    enCurso = null; repintar();
    if (cambios !== antes && sesionVigente(cfg())) programarSubida();   // algo cambió mientras se sincronizaba: otra vuelta
  })();
  return enCurso;
}

function programarSubida(): void {
  if (esperaCambio !== null) clearTimeout(esperaCambio);
  esperaCambio = window.setTimeout(() => { esperaCambio = null; void hacer(true); }, ESPERA_CAMBIO);
}
function programarSubidaPractica(): void {
  if (esperaPractica !== null) clearTimeout(esperaPractica);
  esperaPractica = window.setTimeout(() => { esperaPractica = null; if (pendientePractica) void hacer(true); }, ESPERA_PRACTICA);
}
/** Pregunta la versión (1 comando barato) y, si la sección actual está atrasada, baja solo lo suyo. */
async function comprobar(dom: Dominio): Promise<void> {
  const c = cfg();
  if (!sesionVigente(c) || document.visibilityState !== 'visible' || !navigator.onLine || enCurso) return;
  const r = await revisar(c.token, pedir);
  if (r.ok) { if (r.rev !== revDe[dom]) await hacer(true, 'bajar', [dom]); }
  else if (r.vencida) { poner({}); olvidarRevs(); decir(r.motivo); repintar(); }
}
async function sondear(): Promise<void> {
  sondeo = null;
  try {
    const s = seccion();
    if (s.vivo && s.dominio) { if (pendiente) await hacer(true); else await comprobar(s.dominio); }
  } catch { /* sin conexión: se reintenta en el siguiente turno */ }
  programarSondeo();
}
function programarSondeo(): void {
  if (sondeo !== null) return;
  const base = Date.now() - ultimaActividad > REPOSO ? SONDEO_LENTO : SONDEO;
  sondeo = window.setTimeout(() => { void sondear(); }, Math.min(base * 2 ** fallos, ESPERA_MAX));
}
/** Pregunta ya (al volver a la app, recuperar internet o cambiar de sección), sin esperar el turno. */
function adelantar(): void {
  ultimaActividad = Date.now();
  if (Date.now() - ultimoAdelanto < 2000) return;   // volver a la app dispara «visible» y «focus» a la vez: se pregunta una sola vez
  ultimoAdelanto = Date.now(); fallos = 0;
  if (sondeo !== null) { clearTimeout(sondeo); sondeo = null; }
  void sondear();
}
/** Cambió de sección: al entrar a Practicar (su inicio) se actualiza una vez; al salir de Practicar se sube lo practicado. */
function alCambiarSeccion(): void {
  const s = seccion(); if (s.id === actual) return;
  const salioDePractica = actual.startsWith('practica:') && !s.id.startsWith('practica:');
  actual = s.id;
  if (salioDePractica && pendientePractica) void hacer(true);
  if (!sesionVigente(cfg())) return;
  if (s.dominio === 'practica') void comprobar('practica').catch(() => { /* sin conexión */ });
  else if (s.vivo && s.dominio) adelantar();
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

/** Marca al dueño al abrir y deja la sincronización lista: al cargar se pone al día todo; después cada sección sincroniza solo lo suyo. */
export function iniciarSync(): void {
  marcarDueno();
  document.addEventListener('pa-cambio', e => {
    if (mezclando || !sesionVigente(cfg())) return;
    ultimaActividad = Date.now(); cambios++;
    if (e instanceof CustomEvent && e.detail === 'practica') { pendientePractica = true; programarSubidaPractica(); }
    else { pendiente = true; programarSubida(); }
  });
  for (const ev of ['pointerdown', 'keydown', 'touchstart'] as const) document.addEventListener(ev, () => { ultimaActividad = Date.now(); }, { passive: true });
  document.addEventListener('visibilitychange', () => {
    if (document.visibilityState === 'visible') { const s = seccion(); if (s.dominio === 'practica') void comprobar('practica').catch(() => { /* sin conexión */ }); else adelantar(); }
    else if (pendiente || pendientePractica) void hacer(true);   // se va de la app con algo sin subir: se intenta ya
  });
  addEventListener('online', adelantar); addEventListener('focus', adelantar);
  // Cambios de sección = el atributo `hidden` de cada pantalla (o su subpantalla): se mira, con calma, solo cuando cambian.
  let espera: number | null = null;
  new MutationObserver(() => { if (espera !== null) clearTimeout(espera); espera = window.setTimeout(() => { espera = null; alCambiarSeccion(); }, 80); })
    .observe(document.body, { attributes: true, subtree: true, attributeFilter: ['hidden', 'data-vista', 'data-pantalla'] });
  addEventListener('load', () => { void hacer(false); programarSondeo(); });
}
