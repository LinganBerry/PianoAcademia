// Metrónomo completo (pantalla propia dentro de Practicar, o en su propia capa sobre la canción): compás, subdivisión, acentos por tiempo,
// swing, tap tempo, entrenador de tempo y tres sonidos. Programa el audio con adelanto para no desfasarse.
// La lógica (plan de cada pulso, nombre del tempo, tap) está en music/metro-pro; aquí solo hay pantalla y sonido.
import { guardar, leer } from '../core/almacenamiento';
import { el } from '../core/dom';
import { acentosPor, COMPASES, limitar, limpiar, MAX, MIN, nombreTempo, plan, SUBS, tap } from '../music/metro-pro';
import type { Acento, CompasId, ConfigMetro, ModuloPantalla, PulsoMetro, SonidoMetro, SubId } from '../types';

const CLAVE = 'repertorio-metro-pro-v1';
const FUERZA: Record<number, number> = { 3: 1, 2: 0.7, 1: 0.45, 0.5: 0.2 };
const NOMBRE_ACENTO = ['mudo', 'suave', 'medio', 'fuerte'] as const;

type ConstructorAudio = new () => AudioContext;
interface VentanaAudio { AudioContext?: ConstructorAudio; webkitAudioContext?: ConstructorAudio }

let caja: HTMLElement | null = null, volverFn: () => void = () => {}, rotuloVolver = 'Practicar', cfg: ConfigMetro = limpiar(leer<unknown>(CLAVE, null));
let ctx: AudioContext | null = null, reloj: ReturnType<typeof setInterval> | null = null, cuadro = 0, bloqueo: WakeLockSentinel | null = null;
const marcas: number[] = [];
let masAbierto = false, sonando = false, i = 0, sig = 0, cola: Array<{ t: number; p: PulsoMetro }> = [], luz = -1, escuchando = false;

/** ¿Hay Web Audio? Si no, el botón del metrónomo no se ofrece. */
export const hayAudio = (): boolean => { const w = globalThis as VentanaAudio; return Boolean(w.AudioContext ?? w.webkitAudioContext); };
/** Tempo guardado (el que se ve en la canción y con el que abre la pantalla). */
export const tempoGuardado = (): number => limpiar(leer<unknown>(CLAVE, null)).bpm;
export function moverTempo(d: number): number {
  const c = limpiar({ ...limpiar(leer<unknown>(CLAVE, null)), bpm: tempoGuardado() + d });
  guardar(CLAVE, c); return c.bpm;
}

function clic(c: AudioContext, t: number, f: number, sub: boolean): void {
  const o = c.createOscillator(), g = c.createGain(), v = (FUERZA[f] ?? 0.45) * cfg.vol;
  const base = cfg.sonido === 'campana' ? [880, 1320] : cfg.sonido === 'madera' ? [700, 1100] : [1000, 1500];
  const [grave = 1000, agudo = 1500] = base;
  o.type = cfg.sonido === 'clic' ? 'square' : cfg.sonido === 'madera' ? 'triangle' : 'sine';
  o.frequency.value = sub ? grave * 0.8 : f === 3 ? agudo : grave;
  const largo = cfg.sonido === 'campana' ? 0.35 : cfg.sonido === 'madera' ? 0.06 : 0.04;
  g.gain.setValueAtTime(0.0001, t); g.gain.exponentialRampToValueAtTime(Math.max(0.0002, v * (cfg.sonido === 'clic' ? 0.35 : 0.8)), t + 0.002); g.gain.exponentialRampToValueAtTime(0.0001, t + largo);
  o.connect(g); g.connect(c.destination); o.start(t); o.stop(t + largo + 0.02);
}
function paso(): void {
  const c = ctx; if (!c) return;
  while (sig < c.currentTime + 0.12) {
    const p = plan(cfg, i);
    if (p.fuerza > 0) clic(c, sig, p.fuerza, p.sub > 0);
    cola.push({ t: sig, p }); sig += p.dur; i++;
  }
}
function dibujar(): void {
  cuadro = requestAnimationFrame(dibujar);
  if (!ctx) return;
  while (cola.length && (cola[0]?.t ?? Infinity) <= ctx.currentTime) {
    const p = cola.shift()?.p;
    if (p && p.sub === 0 && p.tiempo !== luz) { luz = p.tiempo; encender(p); }
  }
}
function encender(p: PulsoMetro): void {
  if (!caja) return;
  caja.querySelectorAll('.mp-tiempo').forEach((b, k) => b.classList.toggle('ahora', k === p.tiempo));
  const bpm = caja.querySelector('#mp-bpm'); if (cfg.entrena && bpm) bpm.textContent = String(p.bpm);
  const c = caja.querySelector('#mp-compas-n'); if (c) c.textContent = 'Compás ' + (p.compas + 1);
}
async function pedirBloqueo(): Promise<void> {
  try {
    if ('wakeLock' in navigator && !bloqueo) {
      const b = await navigator.wakeLock.request('screen');
      bloqueo = b; b.addEventListener('release', () => { bloqueo = null; });
    }
  } catch { /* sin bloqueo de pantalla: no pasa nada */ }
}
function soltarBloqueo(): void { try { void bloqueo?.release(); } catch { /* nada */ } bloqueo = null; }
function iniciar(): void {
  if (sonando) return;
  try {
    const w = globalThis as VentanaAudio, C = w.AudioContext ?? w.webkitAudioContext;
    if (!C) return;
    ctx = ctx ?? new C(); void ctx.resume();
  } catch { return; }
  i = 0; cola = []; luz = -1; sig = ctx.currentTime + 0.08; sonando = true;
  reloj = setInterval(paso, 25); paso(); cuadro = requestAnimationFrame(dibujar); void pedirBloqueo(); pintar();
}
/** Para el sonido y suelta el bloqueo de pantalla. */
function pararMetro(): void {
  if (reloj) clearInterval(reloj);
  reloj = null; cancelAnimationFrame(cuadro); cola = []; luz = -1;
  const era = sonando; sonando = false; soltarBloqueo();
  if (era && caja?.querySelector('#mp-play')) pintar();
}
function cambiar(cambios: Partial<ConfigMetro>): void {
  const antes = cfg.compas; cfg = limpiar({ ...cfg, ...cambios });
  if (cambios.compas && cambios.compas !== antes) cfg.acentos = acentosPor(COMPASES[cfg.compas]);
  guardar(CLAVE, cfg);
  if (sonando && (cambios.compas || cambios.sub)) { i = 0; cola = []; luz = -1; }   // otro compás o subdivisión: se vuelve a contar desde el uno
  pintar();
}
const sigAcento = (a: Acento): Acento => (a === 3 ? 2 : a === 2 ? 1 : a === 1 ? 0 : 3);
const valorDe = (e: Event): string => (e.target instanceof HTMLInputElement ? e.target.value : '');

function chips<V extends string | number>(id: string, opciones: ReadonlyArray<readonly [V, string]>, activo: V, fn: (v: V) => void, etiqueta: string): HTMLElement {
  return el('div', { className: 'mp-chips', id, rol: 'group', 'aria-label': etiqueta },
    ...opciones.map(([v, t]) => el('button', { type: 'button', 'aria-pressed': String(String(v) === String(activo)), onclick: () => fn(v) }, t)));
}
function num(id: string, etq: string, v: number, min: number, max: number, unidad: string, fn: (v: number) => void): HTMLElement {
  return el('label', { className: 'mp-num' }, el('span', {}, etq),
    el('input', { type: 'number', id, inputMode: 'numeric', min: String(min), max: String(max), value: String(v), 'aria-label': etq + ' ' + unidad, onchange: e => fn(Number(valorDe(e))) }),
    el('span', { className: 'a' }, unidad));
}

function pintar(): void {
  const raiz = caja; if (!raiz) return;
  const t = COMPASES[cfg.compas], y = raiz.scrollTop;
  const cuerpo = el('div', { className: 'ccuerpo mp', 'data-metro': '1' },
    el('div', { className: 'mp-cab' },
      el('div', { className: 'mp-bpm-caja' },
        el('button', { type: 'button', className: 'mp-paso', id: 'mp-m5', 'aria-label': 'Bajar 5', onclick: () => cambiar({ bpm: cfg.bpm - 5 }) }, '−5'),
        el('div', { className: 'mp-bpm-num' }, el('span', { id: 'mp-bpm', className: 'mp-bpm' }, String(cfg.bpm)), el('span', { className: 'a' }, nombreTempo(cfg.bpm))),
        el('button', { type: 'button', className: 'mp-paso', id: 'mp-p5', 'aria-label': 'Subir 5', onclick: () => cambiar({ bpm: cfg.bpm + 5 }) }, '+5')),
      el('input', {
        type: 'range', id: 'mp-rango', min: String(MIN), max: String(MAX), value: String(cfg.bpm), 'aria-label': 'Tempo',
        oninput: e => { cfg = limpiar({ ...cfg, bpm: valorDe(e) }); const n = raiz.querySelector('#mp-bpm'); if (n) n.textContent = String(cfg.bpm); },
        onchange: () => cambiar({})
      }),
      el('div', { className: 'mp-fino' }, el('button', { type: 'button', id: 'mp-m1', onclick: () => cambiar({ bpm: cfg.bpm - 1 }) }, '−1'),
        el('button', { type: 'button', id: 'mp-tap', className: 'mp-tapb', onclick: () => { const b = tap(marcas, Date.now()); if (b) cambiar({ bpm: b }); } }, 'Tap tempo'),
        el('button', { type: 'button', id: 'mp-p1', onclick: () => cambiar({ bpm: cfg.bpm + 1 }) }, '+1'))),
    el('div', { className: 'mp-tiempos', id: 'mp-tiempos', rol: 'group', 'aria-label': 'Acento de cada tiempo (toca para cambiar)' },
      ...cfg.acentos.map((a, k) => el('button', {
        type: 'button', className: 'mp-tiempo a' + a, 'aria-label': 'Tiempo ' + (k + 1) + ': ' + NOMBRE_ACENTO[a] + ' (toca para cambiar)',
        onclick: () => { const ac = [...cfg.acentos]; ac[k] = sigAcento(a); cambiar({ acentos: ac }); }
      }, String(k + 1)))),
    el('p', { className: 'a mp-nota', id: 'mp-compas-n' }, t + ' tiempos · toca un número para cambiar su fuerza'),
    chips<CompasId>('mp-compas', (Object.keys(COMPASES) as CompasId[]).map(c => [c, c] as const), cfg.compas, v => cambiar({ compas: v }), 'Compás'),
    el('div', { className: 'mp-doble' },
      chips<SubId>('mp-sub', ([1, 2, 3, 4] as const).map(s => [s, SUBS[s]] as const), cfg.sub, v => cambiar({ sub: v }), 'Subdivisión'),
      el('label', { className: 'mp-swing' + (cfg.sub === 2 ? '' : ' off') }, el('span', {}, 'Swing ' + cfg.swing + '%'),
        el('input', { type: 'range', id: 'mp-swing', min: '50', max: '75', value: String(cfg.swing), disabled: cfg.sub !== 2, 'aria-label': 'Swing', onchange: e => cambiar({ swing: Number(valorDe(e)) }) }))),
    el('details', { className: 'mp-mas' + (cfg.entrena ? ' activo' : ''), id: 'mp-mas', open: masAbierto, ontoggle: e => { if (e.target instanceof HTMLDetailsElement) masAbierto = e.target.open; } },
      el('summary', {}, el('span', { className: 'mp-mas-t' }, 'Entrenador y sonido'),
        el('span', { className: 'mp-estado' + (cfg.entrena ? ' on' : '') }, cfg.entrena ? 'Entrenador activo · +' + cfg.suma + ' cada ' + cfg.cada : 'Entrenador apagado'),
        el('span', { className: 'mp-flecha', 'aria-hidden': 'true' }, '⌄')),
      el('button', { type: 'button', className: 'mp-interruptor', id: 'mp-ent', rol: 'switch', 'aria-checked': String(cfg.entrena), onclick: () => cambiar({ entrena: !cfg.entrena }) },
        el('span', { className: 'mp-palanca' }), el('span', {}, 'Subir el tempo solo: ' + (cfg.entrena ? 'activado' : 'apagado'))),
      el('div', { className: 'mp-ent' + (cfg.entrena ? '' : ' off') },
        num('mp-cada', 'cada', cfg.cada, 1, 32, 'compases', v => cambiar({ cada: v })), num('mp-suma', 'sube', cfg.suma, 1, 20, 'bpm', v => cambiar({ suma: v })), num('mp-tope', 'hasta', cfg.tope, MIN, MAX, 'bpm', v => cambiar({ tope: v }))),
      chips<SonidoMetro>('mp-sonido', [['clic', 'Clic'], ['madera', 'Madera'], ['campana', 'Campana']], cfg.sonido, v => cambiar({ sonido: v }), 'Sonido'),
      el('label', { className: 'mp-vol' }, el('span', {}, 'Volumen'), el('input', {
        type: 'range', id: 'mp-vol', min: '10', max: '100', value: String(Math.round(cfg.vol * 100)), 'aria-label': 'Volumen',
        oninput: e => { cfg.vol = Math.min(1, Math.max(0.1, Number(valorDe(e)) / 100)); }, onchange: () => cambiar({})
      })),
      el('p', { className: 'a' }, 'Si no suena en el iPhone: sube el volumen y revisa el interruptor lateral de silencio.')),
    el('div', { className: 'mp-dock' }, el('button', { type: 'button', className: 'primario', id: 'mp-play', onclick: () => (sonando ? pararMetro() : iniciar()) }, sonando ? 'Parar' : 'Empezar')));
  const barra = el('div', { className: 'cbarra' }, el('button', { type: 'button', title: 'Volver a ' + rotuloVolver, onclick: () => { pararMetro(); volverFn(); } }, '← ' + rotuloVolver), el('span', { className: 'ctitulo visto' }, 'Metrónomo'));
  raiz.replaceChildren(barra, cuerpo); raiz.scrollTop = y;
}

/** Practicar lo abre dentro de su ventana; con `bpm` (el tempo de la canción) arranca en ese tempo. */
export const metroPro: ModuloPantalla<{ bpm?: number; volverA?: string }> = {
  abrir(cajaPantalla, volver, opciones) {
    caja = cajaPantalla; volverFn = volver; rotuloVolver = opciones?.volverA ?? 'Practicar'; cfg = limpiar(leer<unknown>(CLAVE, null));
    if (opciones?.bpm !== undefined) { cfg = limpiar({ ...cfg, bpm: limitar(opciones.bpm) }); guardar(CLAVE, cfg); }
    if (!escuchando) { escuchando = true; document.addEventListener('visibilitychange', () => { if (document.hidden) pararMetro(); else if (sonando) void pedirBloqueo(); }); }
    pintar(); caja.focus({ preventScroll: true });
  },
  atras() { pararMetro(); return false; }
};

// --- el mismo metrónomo, sobre la canción: su propia capa, con su propio atrás ---
let capa: HTMLElement | null = null;
/** ¿Está abierta la capa del metrónomo sobre la canción? (la canción no debe tomar ese atrás como suyo). */
export const metroEnCapa = (): boolean => capa !== null && !capa.hidden;
export function abrirMetroEnCapa(bpm?: number): void {
  if (!capa) {
    capa = el('div', { id: 'metro-capa', hidden: true, tabIndex: -1, 'aria-modal': 'true', 'aria-label': 'Metrónomo' });
    capa.setAttribute('role', 'dialog');
    document.body.append(capa);
    window.addEventListener('popstate', () => { if (capa && !capa.hidden) cerrarCapa(); });
  }
  const origen = document.activeElement instanceof HTMLElement ? document.activeElement : null;
  history.pushState({ metro: true }, '');
  capa.hidden = false;
  metroPro.abrir(capa, () => history.back(), { volverA: 'Canción', ...(bpm === undefined ? {} : { bpm }) });
  origenCapa = origen;
}
let origenCapa: HTMLElement | null = null;
function cerrarCapa(): void {
  pararMetro();
  if (capa) capa.hidden = true;
  const o = origenCapa?.isConnected ? origenCapa : null;
  origenCapa = null;
  o?.focus({ preventScroll: true });
}
