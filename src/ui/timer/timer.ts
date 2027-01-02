/**
 * TimerPiano dentro de la app: un apartado propio y a pantalla completa para practicar en bloques cortos y mezclados
 * (solfeo, Hanon, canción a oído, repertorio). Inicio con minutos por área, sesión inmersiva con anillo, cuenta de 3,
 * metrónomo, descanso de estiramiento y modo foco, resumen al terminar, meta de la semana, progreso y mapa de calor.
 * Lo que no usa el DOM (racha, semana, mapa de días, mensajes) vive en state/timer. Las sesiones se guardan con `registrar`,
 * así Practicar y la racha las cuentan igual que siempre.
 */
import { guardar, leer } from '../../core/almacenamiento.ts';
import { $, el, type Hijo } from '../../core/dom.ts';
import { AREA_IDS, INDICES, suma, vacio } from '../../state/timer/areas.ts';
import { arcos, areaDescuidada, BASE, clave, dur, historial, limpiarArea, limpiarAreas, mapaDias, mensajeFin, mezclarAreas, mins, mmss, nivelDia, planDe, racha, segundosSemana, ultimosDias } from '../../state/timer/historial.ts';
import { estado as estadoGuardado, limpiarTotales, registrar } from '../../state/timer/registro.ts';
import { armarBloques, BLOQUES, limpiarMinutos, MAX_MIN, PASO, totalMin } from '../../state/timer/temporizador.ts';
import type { AreaId, AreasPersonales, AreaVisual, BloqueTimer, HistorialDias, MinutosPorArea, SesionTimer, VectorAreas } from '../../types';
import { cerroCancionEn } from '../cancion.ts';
import { chispas } from '../recompensa.ts';
import { cambiar as entraSuave } from '../transicion.ts';
import * as A from './sonido.ts';
import { BPM_MAX, BPM_MIN } from './sonido.ts';
import { icono, IC, svgEl, type Trazo } from './svg.ts';

const MAX_NOMBRE = 24, MAX_HINT = 40;
const PASO_META = 30, META_MIN = 30, META_MAX = 1200;
const PAUSA_CADA = 20 * 60, DESCANSO = 60;
const COLORES = ['#2ef2e0', '#ff8a3d', '#ff3d81', '#a98bff', '#4ade80', '#facc15', '#60a5fa', '#f87171'];
/** Texto legible sobre el color del área (que puede ser cualquiera): oscuro en colores claros, blanco en oscuros. */
const textoSobre = (hex: string): string => {
  const [r = 0, g = 0, b = 0] = [1, 3, 5].map(i => { const c = parseInt(hex.slice(i, i + 2), 16) / 255; return c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4; });
  return 0.2126 * r + 0.7152 * g + 0.0722 * b > 0.179 ? '#14120f' : '#fff';
};
const R_ANILLO = 46, C_ANILLO = 2 * Math.PI * R_ANILLO;

type Indice = (typeof INDICES)[number];
type Bloque = (typeof BLOQUES)[number];
type Vista = 'inicio' | 'sesion' | 'fin';
type Temporizador = number | null;

const acotar = (n: number, a: number, b: number): number => Math.max(a, Math.min(b, n));
const idx = (id: AreaId): Indice => AREA_IDS.indexOf(id) as Indice;
const mapa = (v: unknown): Record<string, unknown> | null => (typeof v === 'object' && v !== null && !Array.isArray(v) ? (v as Record<string, unknown>) : null);
const esBloque = (n: unknown): n is Bloque => BLOQUES.some(b => b === n);
const quitar = (t: Temporizador): void => { if (t !== null) clearTimeout(t); };
const vib = (p: number | number[]): void => { try { navigator.vibrate?.(p); } catch { /* sin vibración */ } };
const reducido = (): boolean => { try { return matchMedia('(prefers-reduced-motion: reduce)').matches; } catch { return false; } };
const tinta = (c: string): string => `color-mix(in srgb, ${c} var(--tm-mix, 100%), black)`;

// ---------- lo guardado en este aparato ----------
const PREF = 'repertorio-timerpiano-v1', SES = 'repertorio-timerpiano-ses', CLAVE_T = 'repertorio-timer-totales-v1', VIEJO = 'repertorio-temporizador-pref';
/** El Timer sigue el tema de la app (Papel o Escenario). */
const temaApp = (): 'claro' | 'noche' => document.documentElement.dataset['tema'] === 'papel' ? 'claro' : 'noche';
interface Prefs { minutos: MinutosPorArea; bloque: Bloque; sonido: boolean; tema: 'claro' | 'noche'; bpm: number; meta: number; areas: AreasPersonales }
const MINUTOS_DE_FABRICA = { solfeo: 10, hanon: 10, oido: 10, thompson: 10 };

function cargarPref(): Prefs {
  const p = mapa(leer<unknown>(PREF, null)) ?? {};
  const v = mapa(leer<unknown>(VIEJO, null)), vm = v && v['minutos'] && !p['minutos'] ? v : null;     // lo que ya tenías en el temporizador anterior
  const m = limpiarMinutos(p['minutos'] || vm?.['minutos'] || MINUTOS_DE_FABRICA);
  const bloque = esBloque(p['bloque']) ? p['bloque'] : (vm && esBloque(vm['bloque']) ? vm['bloque'] : 5);
  return {
    minutos: totalMin(m) ? m : limpiarMinutos(MINUTOS_DE_FABRICA), bloque,
    sonido: p['sonido'] !== false, tema: p['tema'] === 'claro' ? 'claro' : 'noche',
    bpm: acotar(Math.round(Number(p['bpm'])) || 80, BPM_MIN, BPM_MAX), meta: acotar(Math.round(Number(p['meta'])) || 150, META_MIN, META_MAX),
    areas: limpiarAreas(p['areas'])
  };
}
let P: Prefs = cargarPref();
const guardarP = (): void => { guardar(PREF, P); };
const areas = (): AreaVisual[] => mezclarAreas(P.areas);
function area(id: AreaId): AreaVisual {
  const a = areas().find(x => x.id === id);
  if (!a) throw new Error('Área desconocida: ' + id);
  return a;
}
function hist(): HistorialDias {
  let ses: SesionTimer[] = [], base: HistorialDias | null = null;
  try { ses = estadoGuardado().ses; const t = limpiarTotales(leer<unknown>(CLAVE_T, null)); base = t ? t.dias : null; } catch { /* sin historial todavía */ }
  return historial(ses, base);
}

// ---------- estado de la pantalla ----------
interface Sesion {
  bloques: BloqueTimer[]; i: number; estado: 'corre' | 'pausa'; fin: number | null; resto: number; hechos: VectorAreas;
  pre: number | null; desc: number | null; foco: boolean; met: boolean; ultDescanso: number; tPre: Temporizador; tDesc: Temporizador; confirmar: boolean;
}
interface TarjetaRef { card: HTMLElement; pct: HTMLElement; campo: HTMLInputElement; menos: HTMLButtonElement; mas: HTMLButtonElement }
interface RefsInicio { bloques: BloqueTimer[]; total: HTMLElement; tarjetas: Partial<Record<AreaId, TarjetaRef>>; barra: HTMLElement; ordenTxt: HTMLElement; mezclar: HTMLButtonElement; cta: HTMLButtonElement }
interface UltimoPintado { num?: string; sub?: string; off?: string; estado?: string; prog?: string; t?: string }
interface RefsSesion {
  ultimo: UltimoPintado; fills: HTMLElement[]; fg: SVGCircleElement; cabeza: SVGCircleElement; num: HTMLElement; sub: HTMLElement; anillo: HTMLButtonElement; pausa: HTMLButtonElement;
  fin: HTMLElement; descNum: HTMLElement | null; descanso: HTMLElement | null;
}

const caja = el('div', { id: 'timer', hidden: true, tabIndex: -1, 'aria-modal': 'true', 'aria-label': 'TimerPiano' });
let vista: Vista = 'inicio', S: Sesion | null = null, reloj: number | null = null, detenerMet: (() => void) | null = null, candado: WakeLockSentinel | null = null;
let tituloOriginal = document.title, origenFoco: HTMLElement | null = null, ultimoGuardado = 0;
let R: RefsInicio = { bloques: [], total: el('span'), tarjetas: {}, barra: el('div'), ordenTxt: el('p'), mezclar: el('button'), cta: el('button') };
let V: RefsSesion | null = null;

function ses(): Sesion {
  if (!S) throw new Error('No hay una sesión en marcha');
  return S;
}

async function pedirPantalla(): Promise<void> {
  try {
    if (!('wakeLock' in navigator) || candado) return;
    const c = await navigator.wakeLock.request('screen');
    if (!S || vista !== 'sesion') { void c.release(); return; }   // terminó mientras se pedía
    candado = c;
    c.addEventListener('release', () => { candado = null; });
  } catch { candado = null; }
}
function soltarPantalla(): void { try { void candado?.release(); } catch { /* nada */ } candado = null; }

/** Botón que suma una vez al tocar y repite rápido si lo mantienes apretado. */
function botonRepetir(b: HTMLButtonElement, paso: () => void): HTMLButtonElement {
  let t: Temporizador = null, r: Temporizador = null, sostenido = false;
  const parar = (): void => { quitar(t); if (r !== null) clearInterval(r); t = r = null; };
  b.addEventListener('pointerdown', () => { sostenido = false; parar(); t = window.setTimeout(() => { sostenido = true; paso(); r = window.setInterval(paso, 140); }, 420); });
  b.addEventListener('pointerup', () => { const s = sostenido; parar(); sostenido = false; if (!s) paso(); });
  for (const ev of ['pointercancel', 'pointerleave']) b.addEventListener(ev, () => { parar(); sostenido = false; });
  b.addEventListener('click', e => { if (e.detail === 0) paso(); });                       // con teclado
  b.addEventListener('contextmenu', e => e.preventDefault());
  return b;
}
const botonIcono = (trazos: readonly Trazo[], etiqueta: string, alTocar: () => void, extra = ''): HTMLButtonElement =>
  el('button', { type: 'button', className: 'tm-ib ' + extra, 'aria-label': etiqueta, onclick: alTocar }, icono(trazos));

// ---------- INICIO ----------
function pintarInicio(): void {
  entraSuave(caja);
  vista = 'inicio'; caja.dataset['vista'] = vista; parar(); S = null; V = null;
  caja.dataset.tm = temaApp(); caja.classList.remove('tm-en-sesion');
  document.title = tituloOriginal;
  const AR = areas(), h = hist(), run = racha(h), sug = areaDescuidada(h);
  const bloques = armarBloques(P.minutos, P.bloque);

  const cab = el('header', { className: 'tm-cab' },
    botonIcono(IC.atras, 'Volver', () => history.back()),
    el('h1', { className: 'tm-marca' }, el('button', { type: 'button', className: 'tm-marca-btn', title: 'Salir de TimerPiano', 'aria-label': 'Salir de TimerPiano', onclick: () => history.back() }, 'TimerPiano')),
    el('div', { className: 'tm-iconos' },
      botonIcono(temaApp() === 'claro' ? IC.luna : IC.sol, temaApp() === 'claro' ? 'Cambiar a modo noche' : 'Cambiar a modo claro', () => { document.getElementById('tema')?.click(); pintarInicio(); }),
      botonIcono(P.sonido ? IC.sonido : IC.mudo, P.sonido ? 'Sonido activado' : 'Sonido desactivado', () => { P.sonido = !P.sonido; guardarP(); if (P.sonido) { A.init(); A.tap(); } pintarInicio(); })));

  const total = el('span', { className: 'tm-num' }, '0');
  const resumen = el('section', { className: 'tm-resumen' },
    el('div', {}, el('p', { className: 'tm-dim' }, 'Hoy practicas'), el('p', { className: 'tm-grande' }, total, el('span', { className: 'tm-min' }, 'min'))),
    run > 0 ? el('span', { className: 'tm-pildora tm-num' }, el('span', { 'aria-hidden': 'true' }, '🔥'), ' Racha ', el('b', {}, String(run))) : null);

  const aviso = sug ? (() => {
    const a = area(sug);
    return el('div', { className: 'tm-aviso tm-vidrio' },
      el('p', {}, el('b', { style: `color: ${tinta(a.color)}` }, a.label), ' ', el('span', { className: 'tm-dim' }, 'va muy por debajo del resto esta semana.')),
      el('button', { type: 'button', className: 'tm-link', onclick: () => cambiar(sug, 10) }, '+10 min hoy'));
  })() : null;

  const tarjetasRef: Partial<Record<AreaId, TarjetaRef>> = {};
  const tarjetas = el('section', { className: 'tm-areas', 'aria-label': 'Minutos por área' }, ...AR.map(a => {
    const pct = el('span', { className: 'tm-num' });
    const campo = el('input', { className: 'tm-campo tm-pozo tm-num', inputMode: 'numeric', pattern: '[0-9]*', 'aria-label': 'Minutos de ' + a.label, value: String(P.minutos[a.id]) });
    campo.addEventListener('focus', () => { requestAnimationFrame(() => { try { campo.select(); } catch { /* nada */ } }); });
    campo.addEventListener('input', () => { campo.value = campo.value.replace(/\D/g, '').slice(0, 3); });
    const comprometer = (): void => {
      const n = parseInt(campo.value, 10);
      if (!Number.isNaN(n)) { P.minutos[a.id] = acotar(n, 0, MAX_MIN); guardarP(); vib(8); }
      campo.value = String(P.minutos[a.id]); refrescar();
    };
    campo.addEventListener('blur', comprometer);
    campo.addEventListener('keydown', e => { if (e.key === 'Enter') campo.blur(); });
    const menos = botonRepetir(el('button', { type: 'button', className: 'tm-tecla tm-signo', 'aria-label': 'Menos minutos de ' + a.label }, '−'), () => cambiar(a.id, -PASO));
    const mas = botonRepetir(el('button', { type: 'button', className: 'tm-tecla tm-signo', 'aria-label': 'Más minutos de ' + a.label }, '+'), () => cambiar(a.id, PASO));
    const card = el('div', { className: 'tm-card tm-area' },
      el('span', { className: 'tm-barra', style: `background: ${a.color}` }),
      el('div', { className: 'tm-area-txt' },
        el('div', { className: 'tm-area-nom' }, el('p', { className: 'tm-serif' }, a.label), botonIcono(IC.lapiz, 'Editar ' + a.label, () => abrirHoja(a.id), 'tm-ib-s')),
        el('p', { className: 'tm-dim tm-chico' }, pct, a.hint)),
      el('div', { className: 'tm-ctrl' }, menos, el('div', { className: 'tm-campo-caja' }, campo, el('span', { className: 'tm-campo-min', 'aria-hidden': 'true' }, 'min')), mas));
    tarjetasRef[a.id] = { card, pct, campo, menos, mas };
    return card;
  }));

  const seg = el('div', { className: 'tm-seg tm-vidrio', rol: 'radiogroup' }, ...BLOQUES.map(n => el('button', {
    type: 'button', rol: 'radio', className: 'tm-num' + (P.bloque === n ? ' on' : ''), 'aria-checked': String(P.bloque === n),
    onclick: () => {
      if (P.bloque === n) return;
      vib(8); if (P.sonido) { A.init(); A.tap(); }
      P.bloque = n; guardarP(); R.bloques = armarBloques(P.minutos, P.bloque); refrescar(true);
      [...seg.children].forEach((b, k) => { b.classList.toggle('on', BLOQUES[k] === n); b.setAttribute('aria-checked', String(BLOQUES[k] === n)); });
    }
  }, n + ' min')));
  const barra = el('div', { className: 'tm-orden-barra', 'aria-hidden': 'true' });
  const ordenTxt = el('p', { className: 'tm-dim tm-chico' });
  const mezclar = el('button', {
    type: 'button', className: 'tm-link', onclick: () => {
      vib([10, 30, 10, 30, 10]); if (P.sonido) { A.init(); A.mezcla(); }
      R.bloques = armarBloques(P.minutos, P.bloque); pintarOrden(true);
    }
  }, 'Mezclar de nuevo');
  const orden = el('section', { className: 'tm-card tm-orden' },
    el('div', { className: 'tm-fila-entre' }, el('p', { className: 'tm-serif' }, 'Tu orden de hoy'), mezclar), barra, ordenTxt,
    el('details', { className: 'tm-dim tm-chico' }, el('summary', {}, '¿Por qué mezclar?'), el('p', {}, 'Mezclar se siente más difícil que repetir lo mismo. Es normal: esa dificultad es la que ayuda a recordarlo después.')));

  const cta = el('button', { type: 'button', className: 'tm-cta tm-glow', onclick: iniciar }, 'Empezar');
  R = { bloques, total, tarjetas: tarjetasRef, barra, ordenTxt, mezclar, cta };
  caja.replaceChildren(el('main', { className: 'tm-main' }, cab, resumen, aviso,
    tarjetas, el('section', { className: 'tm-bloque' }, el('p', { className: 'tm-et' }, 'Cambio de área cada'), seg), orden, metaCard(), progreso(h, AR), mapa7(h)),
  el('div', { className: 'tm-pie' }, cta));
  refrescar(true); caja.scrollTop = 0;
}

function cambiar(id: AreaId, d: number): void {
  const act = P.minutos[id], sig = acotar(act + d, 0, MAX_MIN);
  if (sig === act) return;
  P.minutos[id] = sig; guardarP(); vib(8);
  if (P.sonido) { A.init(); A.paso(sig / PASO); }
  R.bloques = armarBloques(P.minutos, P.bloque); refrescar();
}

/** Pone al día lo que depende de los minutos: el total, los %, los botones, la barra de orden y el botón de empezar. */
function refrescar(todo = false): void {
  const total = totalMin(P.minutos);
  R.total.textContent = String(total);
  for (const a of areas()) {
    const t = R.tarjetas[a.id], m = P.minutos[a.id];
    if (!t) continue;
    t.card.classList.toggle('apagada', m <= 0);
    t.pct.textContent = m > 0 && total > 0 ? Math.round((m / total) * 100) + '% · ' : '';
    if (document.activeElement !== t.campo) t.campo.value = String(m);
    t.menos.classList.toggle('limite', m <= 0); t.mas.classList.toggle('limite', m >= MAX_MIN);
    t.menos.setAttribute('aria-disabled', String(m <= 0)); t.mas.setAttribute('aria-disabled', String(m >= MAX_MIN));
  }
  pintarOrden(todo);
  R.cta.textContent = 'Empezar · ' + total + ' min'; R.cta.disabled = R.bloques.length === 0;
}

/** La barra de bloques: un segmento por bloque, con el color de su área. Solo se anima lo que es nuevo (o todo al mezclar). */
function pintarOrden(animarTodo: boolean): void {
  const b = R.bloques, AR = areas(), hijos = [...R.barra.children] as HTMLElement[];
  if (animarTodo) hijos.forEach(n => n.remove());
  const vivos = animarTodo ? [] : hijos;
  b.forEach((x, i) => {
    let n = vivos[i];
    if (!n) {
      n = el('div', { className: 'tm-seg-b' });
      if (!reducido()) { n.classList.add('pop'); n.style.animationDelay = Math.min(i, 30) * 22 + 'ms'; }
      R.barra.append(n);
    }
    n.style.flexGrow = String(x.seg); n.style.background = AR[idx(x.area)]?.color ?? '';
  });
  [...R.barra.children].slice(b.length).forEach(n => n.remove());
  R.ordenTxt.textContent = b.length ? b.length + (b.length === 1 ? ' bloque' : ' bloques') + ', sin repetir área seguida.' : 'Suma minutos a al menos un área.';
  R.mezclar.disabled = b.length < 2;
}

/** Meta de la semana (lunes a domingo): minutos hechos frente a la meta, con una barra que avanza. */
function metaCard(): HTMLElement {
  const hecho = Math.floor(segundosSemana(hist()) / 60);
  const num = el('p', { className: 'tm-meta-n tm-num' }), barra = el('div', { className: 'tm-fill' }), txt = el('p', { className: 'tm-dim tm-chico' });
  const pintar = (): void => {
    const pct = Math.min(1, hecho / P.meta);
    num.replaceChildren(String(hecho), el('span', { className: 'tm-dim' }, ' / ' + P.meta + ' min'));
    barra.style.transform = `scaleX(${pct})`;
    txt.textContent = hecho >= P.meta ? '¡Meta cumplida! Todo lo extra suma.' : `Te faltan ${P.meta - hecho} min. La semana empieza el lunes.`;
  };
  const mover = (d: number): void => { P.meta = acotar(P.meta + d, META_MIN, META_MAX); guardarP(); vib(8); pintar(); };
  pintar();
  return el('section', { className: 'tm-card tm-meta', 'aria-label': 'Meta de la semana' },
    el('div', { className: 'tm-fila-entre' }, el('div', {}, el('p', { className: 'tm-et' }, 'Meta de la semana'), num),
      el('div', { className: 'tm-ctrl' },
        el('button', { type: 'button', className: 'tm-tecla tm-signo', 'aria-label': 'Bajar la meta 30 minutos', onclick: () => mover(-PASO_META) }, '−'),
        el('button', { type: 'button', className: 'tm-tecla tm-signo', 'aria-label': 'Subir la meta 30 minutos', onclick: () => mover(PASO_META) }, '+'))),
    el('div', { className: 'tm-riel' }, barra), txt);
}

const stat = (n: Hijo[], t: string): HTMLElement => el('div', { className: 'tm-card tm-stat' }, el('p', { className: 'tm-stat-n tm-num' }, ...n), el('p', { className: 'tm-dim tm-chico' }, t));

/** Tu semana: racha, minutos, días practicados, barras por día (apiladas por área) y minutos por área. */
function progreso(h: HistorialDias, AR: readonly AreaVisual[]): HTMLElement {
  const dias = ultimosDias(7), totales = dias.map(d => suma(h[d.key])), maxSeg = Math.max(30 * 60, ...totales), semana = suma(totales);
  const porArea = AR.map((a, i) => ({ ...a, seg: dias.reduce((t, d) => t + ((h[d.key] ?? vacio())[i] ?? 0), 0) })), maxArea = Math.max(1, ...porArea.map(a => a.seg));
  const run = racha(h), activos = totales.filter(t => t >= 60).length, mejor = totales.reduce((bi, t, i) => (t > (totales[bi] ?? 0) ? i : bi), 0);
  const titulo = el('h2', { className: 'tm-et tm-sec' }, 'Tu semana');
  if (semana === 0) {
    return el('section', { className: 'tm-prog', 'aria-label': 'Tu semana' }, titulo, el('div', { className: 'tm-vacio' },
      el('div', { className: 'tm-puntos-sem', 'aria-hidden': 'true' }, ...dias.map(d => el('div', {}, el('span', { className: 'tm-punto' + (d.hoy ? ' hoy' : '') }), el('span', { className: 'tm-dim tm-mini' + (d.hoy ? ' hoy' : '') }, d.label)))),
      el('p', { className: 'tm-fuerte' }, Object.keys(h).length ? 'Esta semana aún no practicas' : 'Completa tu primera sesión para empezar tu racha'),
      el('p', { className: 'tm-dim tm-chico' }, 'Aquí verás tus minutos por día y por área.')));
  }
  const mejorDia = dias[mejor], mejorSeg = totales[mejor] ?? 0;
  return el('section', { className: 'tm-prog', 'aria-label': 'Tu semana' }, titulo,
    el('div', { className: 'tm-trio' },
      stat([run > 0 ? el('span', { 'aria-hidden': 'true' }, '🔥') : '', String(run)], run === 1 ? 'día de racha' : 'días de racha'),
      stat([dur(semana)], 'últimos 7 días'),
      stat([String(activos), el('span', { className: 'tm-dim tm-sub' }, '/7')], 'días practicados')),
    el('div', { className: 'tm-card tm-barras' },
      el('div', { className: 'tm-cols' }, ...dias.map((d, i) => {
        const v = h[d.key], t = totales[i] ?? 0;
        const col = v ? AR.map((a, k) => ((v[k] ?? 0) > 0 ? el('div', { style: `flex-grow:${v[k]}; background:${a.color}` }) : null)) : [];
        return el('div', { className: 'tm-col' }, el('span', { className: 'tm-mini tm-num' + (i === mejor ? ' fuerte' : ' tm-dim') }, t > 0 ? String(mins(t)) : ''),
          el('div', { className: 'tm-col-cuerpo' }, el('div', { className: 'tm-pila' + (d.hoy ? ' hoy' : ''), style: `height:${t > 0 ? Math.max((t / maxSeg) * 100, 6) + '%' : '4px'}`, 'aria-label': mins(t) + ' minutos' }, ...col)),
          el('span', { className: 'tm-mini' + (d.hoy ? ' hoy' : ' tm-dim') }, d.label));
      })),
      mejorSeg > 0 && mejorDia ? el('p', { className: 'tm-dim tm-chico tm-mejor' }, 'Mejor día: ', el('b', {}, mejorDia.hoy ? 'hoy' : mejorDia.label), ' · ' + dur(mejorSeg)) : null),
    el('div', { className: 'tm-card tm-por-area' }, ...porArea.map(a => el('div', {},
      el('div', { className: 'tm-fila-entre tm-chico' }, el('span', { style: `color: ${tinta(a.color)}`, className: 'tm-fuerte' }, a.label), el('span', { className: 'tm-dim tm-num' }, el('b', { className: 'tm-fg' }, dur(a.seg)), ' · ' + Math.round((a.seg / semana) * 100) + '%')),
      el('div', { className: 'tm-riel' }, el('div', { className: 'tm-fill', style: `background:${a.color}; transform:scaleX(${a.seg / maxArea})` }))))));
}

/** Mapa de calor de los últimos 3 meses: un cuadro por día, más fuerte mientras más practicaste. */
function mapa7(h: HistorialDias): HTMLElement | null {
  if (!Object.keys(h).length) return null;
  const dias = mapaDias(13), hechos = dias.filter(d => !d.futuro && suma(h[d.key]) >= 60).length, op = [0, 30, 50, 75, 100];
  const fondo = (n: number): string => (n === 0 ? 'var(--tm-line)' : `color-mix(in srgb, var(--tm-gold) ${op[n]}%, transparent)`);
  return el('section', { className: 'tm-card tm-mapa', 'aria-label': 'Mapa de días practicados' },
    el('div', { className: 'tm-fila-entre' }, el('h2', { className: 'tm-et' }, 'Tus últimos 3 meses'), el('span', { className: 'tm-dim tm-chico tm-num' }, hechos + ' días')),
    el('div', { className: 'tm-rejilla', 'aria-hidden': 'true' }, ...dias.map(d => el('div', { title: d.futuro ? '' : `${d.key}: ${mins(suma(h[d.key]))} min`, style: `background:${d.futuro ? 'transparent' : fondo(nivelDia(suma(h[d.key])))}; opacity:${d.futuro ? 0 : 1}` }))),
    el('div', { className: 'tm-leyenda tm-dim', 'aria-hidden': 'true' }, 'menos', ...[0, 1, 2, 3, 4].map(n => el('span', { style: `background:${fondo(n)}` })), 'más'));
}

/** Hoja de abajo para cambiar el nombre, la descripción y el color de un área. */
function abrirHoja(id: AreaId): void {
  const a = area(id);
  let label = a.label, hint = a.hint;
  const poner = (patch: Record<string, string>): void => {
    const act: Record<string, unknown> = { ...(P.areas[id] ?? {}) };
    for (const [k, v] of Object.entries(patch)) { if (v.trim() === '') delete act[k]; else act[k] = v; }
    const l = limpiarArea(act);
    if (Object.keys(l).length) P.areas[id] = l; else delete P.areas[id];
    guardarP();
  };
  const guardarTextos = (): void => poner({ label, hint });
  const cerrar = (): void => {
    guardarTextos(); fondo.classList.add('sale');
    setTimeout(() => { fondo.remove(); pintarInicio(); }, 170);
    document.removeEventListener('keydown', tecla, true);
  };
  const tecla = (e: KeyboardEvent): void => { if (e.key === 'Escape') { e.preventDefault(); e.stopPropagation(); cerrar(); } };
  const iN = el('input', { id: 'tm-nombre', className: 'tm-input', value: label, maxLength: MAX_NOMBRE }), iD = el('input', { id: 'tm-desc', className: 'tm-input', value: hint, maxLength: MAX_HINT });
  iN.addEventListener('input', () => { label = iN.value; }); iD.addEventListener('input', () => { hint = iD.value; });
  const marcar = (): void => {
    const c = area(id).color.toLowerCase();
    for (const b of muestras.children) if (b instanceof HTMLElement && b.dataset.c) { b.setAttribute('aria-checked', String(b.dataset.c === c)); b.classList.toggle('on', b.dataset.c === c); }
  };
  const muestras = el('div', { className: 'tm-muestras', rol: 'radiogroup', 'aria-label': 'Color' }, ...COLORES.map(c => el('button', { type: 'button', rol: 'radio', className: 'tm-muestra', 'data-c': c, 'aria-label': 'Color ' + c, style: `background:${c}`, onclick: () => { poner({ color: c }); marcar(); } })));
  const otro = el('input', { type: 'color', className: 'tm-color', 'aria-label': 'Otro color', value: a.color });
  otro.addEventListener('input', () => { poner({ color: otro.value }); marcar(); });
  muestras.append(otro); marcar();
  const hoja = el('div', { className: 'tm-hoja', rol: 'dialog', 'aria-modal': 'true', 'aria-label': 'Editar área' },
    el('div', { className: 'tm-fila-entre' }, el('h2', { className: 'tm-hoja-t' }, 'Editar área'), el('button', { type: 'button', className: 'tm-link', onclick: cerrar }, 'Listo')),
    el('label', { className: 'tm-et', htmlFor: 'tm-nombre' }, 'Nombre'), iN, el('label', { className: 'tm-et', htmlFor: 'tm-desc' }, 'Descripción'), iD, el('p', { className: 'tm-et' }, 'Color'), muestras,
    el('button', {
      type: 'button', className: 'tm-reset', onclick: () => {
        delete P.areas[id]; guardarP();
        const f = BASE.find(x => x.id === id);
        if (!f) return;
        label = f.label; hint = f.hint; iN.value = label; iD.value = hint; otro.value = f.color; marcar();
      }
    }, 'Volver a los valores de fábrica'));
  hoja.addEventListener('click', e => e.stopPropagation());
  const fondo = el('div', { className: 'tm-fondo', onclick: cerrar }, hoja);
  caja.append(fondo); document.addEventListener('keydown', tecla, true); setTimeout(() => iN.focus({ preventScroll: true }), 60);
}

// ---------- SESIÓN ----------
const restante = (now = Date.now()): number => { const s = ses(); return s.estado === 'corre' && s.fin !== null ? Math.max(0, Math.ceil((s.fin - now) / 1000)) : s.resto; };
function parar(): void {
  if (reloj !== null) clearInterval(reloj);
  reloj = null;
  if (S) { quitar(S.tPre); quitar(S.tDesc); }
  if (detenerMet) { detenerMet(); detenerMet = null; }
  soltarPantalla();
}
/** Lo que queda en este aparato por si se cierra la app a media sesión: al volver se retoma en pausa (el tiempo cerrado no cuenta). */
function guardarSesion(): void {
  if (!S) return;
  ultimoGuardado = Date.now();
  guardar(SES, { b: S.bloques, i: S.i, r: restante(), h: S.hechos, u: S.ultDescanso, t: ultimoGuardado });
}
const borrarSesion = (): void => { guardar(SES, null); };
const nuevaSesion = (bloques: BloqueTimer[], i: number, resto: number, hechos: VectorAreas, ultDescanso: number): Sesion =>
  ({ bloques, i, estado: 'pausa', fin: null, resto, hechos, pre: null, desc: null, foco: false, met: false, ultDescanso, tPre: null, tDesc: null, confirmar: false });

function iniciar(): void {
  const bloques = R.bloques, primero = bloques[0];
  if (!primero) return;
  S = nuevaSesion(bloques, 0, primero.seg, vacio(), 0);
  A.init(); if (P.sonido) A.inicio(); vib([30, 40, 30]);
  vistaSesion(); entrarBloque(true); void pedirPantalla();
  if (reloj !== null) clearInterval(reloj);
  reloj = window.setInterval(tic, 250);
}

function recuperar(): boolean {
  const crudo = leer<unknown>(SES, null), g = mapa(crudo);
  if (!g || !Array.isArray(g['b']) || !g['b'].length || !(Date.now() - Number(g['t']) < 12 * 3600 * 1000)) { if (crudo) borrarSesion(); return false; }
  const b = g['b'] as unknown[], h4 = g['h'];
  const bloques: BloqueTimer[] = b.flatMap(x => {
    const m = mapa(x), area = AREA_IDS.find(a => a === m?.['area']), seg = m?.['seg'];
    return area && typeof seg === 'number' && Number.isFinite(seg) && seg > 0 ? [{ area, seg: Math.round(seg) }] : [];
  });
  const num = (k: Indice): number => Math.max(0, Number((h4 as unknown[])[k]) || 0);
  const hechos: VectorAreas | null = Array.isArray(h4) && h4.length === 4 ? [num(0), num(1), num(2), num(3)] : null;
  const i = g['i'], actual = typeof i === 'number' ? bloques[i] : undefined;
  if (bloques.length !== b.length || !hechos || typeof i !== 'number' || !Number.isInteger(i) || i < 0 || !actual) { borrarSesion(); return false; }
  const resto = acotar(Math.round(Number(g['r'])) || 0, 1, actual.seg);
  if (suma(hechos) === 0 && resto === actual.seg) { borrarSesion(); return false; }       // no se llegó a practicar nada
  S = nuevaSesion(bloques, i, resto, hechos, Number(g['u']) || 0);
  vistaSesion(); ui(); void pedirPantalla();
  if (reloj !== null) clearInterval(reloj);
  reloj = window.setInterval(tic, 250);
  return true;
}

/** Al empezar cada bloque el reloj espera: un descanso de estiramiento si ya llevas ~20 min practicados, y si no, la cuenta de 3. */
function entrarBloque(primero: boolean, resto?: number): void {
  const s = ses(), b = s.bloques[s.i];
  if (!b) return;
  quitar(s.tPre); quitar(s.tDesc);
  s.estado = 'pausa'; s.fin = null; s.resto = resto !== undefined ? Math.max(1, resto) : b.seg;
  if (!primero) { if (P.sonido) A.bloque(b.area); vib([60, 40, 60]); }
  if (!primero && suma(s.hechos) - s.ultDescanso >= PAUSA_CADA) { s.ultDescanso = suma(s.hechos); s.desc = DESCANSO; s.pre = null; pintarDescanso(); cuentaDescanso(); }
  else { s.pre = 3; s.desc = null; cuentaPre(); }
  sincronizarMet(); ui(); guardarSesion();
}
function cuentaPre(): void {
  const s = ses();
  quitar(s.tPre);
  if (s.pre === null) return;
  if (P.sonido) A.cuenta(s.pre);
  vib(12); ui();
  s.tPre = window.setTimeout(() => {
    if (!S || S.pre === null) return;
    if (S.pre <= 1) { S.pre = null; reanudar(); } else { S.pre--; cuentaPre(); }
  }, 1000);
}
function cuentaDescanso(): void {
  const s = ses();
  quitar(s.tDesc);
  if (s.desc === null) return;
  if (V?.descNum) V.descNum.textContent = String(s.desc);
  s.tDesc = window.setTimeout(() => {
    if (!S || S.desc === null) return;
    if (S.desc <= 1) { S.desc = null; quitarDescanso(); S.pre = 3; cuentaPre(); } else { S.desc--; cuentaDescanso(); }
  }, 1000);
}
function reanudar(): void { const s = ses(); s.estado = 'corre'; s.fin = Date.now() + s.resto * 1000; sincronizarMet(); ui(); guardarSesion(); }
function sincronizarMet(): void {
  const suena = !!S && S.met && S.estado === 'corre' && S.pre === null && S.desc === null;
  if (suena && !detenerMet) detenerMet = A.metronomo(() => P.bpm);
  else if (!suena && detenerMet) { detenerMet(); detenerMet = null; }
}
function tic(): void {
  const s = S;
  if (!s || s.estado !== 'corre' || s.fin === null) return;
  const ahora = Date.now();
  if (ahora >= s.fin) {                                         // el bloque terminó (o varios, si el teléfono estuvo bloqueado)
    let i = s.i, fin = s.fin;
    const h: VectorAreas = [...s.hechos];
    while (ahora >= fin) {
      const b = s.bloques[i];
      if (!b) break;
      h[idx(b.area)] += b.seg;
      if (i === s.bloques.length - 1) { s.hechos = h; terminar(); return; }
      i++; fin += (s.bloques[i]?.seg ?? 0) * 1000;
    }
    s.hechos = h; s.i = i; s.fin = fin;
    vistaSesion(); entrarBloque(false, Math.ceil((fin - ahora) / 1000));
    return;
  }
  ui(ahora);
  if (ahora - ultimoGuardado > 10000) guardarSesion();
}
function alternar(): void {
  const s = S;
  if (!s) return;
  if (s.pre !== null) { quitar(s.tPre); s.pre = null; reanudar(); return; }       // durante la cuenta, tocar el anillo empieza ya
  if (s.desc !== null) return;
  if (s.estado === 'corre') { s.resto = restante(); s.estado = 'pausa'; s.fin = null; if (P.sonido) A.pausa(); vib(20); }
  else { reanudar(); if (P.sonido) A.reanuda(); vib([12, 30, 12]); }
  sincronizarMet(); ui(); guardarSesion();
}
function saltar(): void {
  const s = S, b = s?.bloques[s.i];
  if (!s || !b) return;
  vib(15); s.hechos[idx(b.area)] += Math.max(0, b.seg - restante());
  if (s.i === s.bloques.length - 1) { terminar(); return; }
  s.i++; vistaSesion(); entrarBloque(false);
}
function terminarAhora(): void {
  const s = ses(), b = s.bloques[s.i];
  if (b) s.hechos[idx(b.area)] += Math.max(0, b.seg - restante());
  terminar();
}
function terminar(): void {
  const s = ses(), r = (i: Indice): number => Math.max(0, Math.round(s.hechos[i]));
  const hechos: VectorAreas = [r(0), r(1), r(2), r(3)], plan = planDe(s.bloques);
  parar(); S = null; borrarSesion();
  let guardado = false;
  try { guardado = suma(hechos) >= 1 ? registrar(hechos) : false; } catch { guardado = false; }
  if (P.sonido) A.fin();
  vib([80, 60, 80, 60, 160]);
  vistaFin(hechos, plan, guardado);
  if (suma(hechos) > 0) requestAnimationFrame(() => chispas(caja.querySelector('h2'), 26));
}

// Pintar la sesión: se arma una vez por bloque y después solo se tocan el reloj, el anillo y las barras (nada de rehacer el DOM cada cuarto de segundo).
function vistaSesion(): void {
  const s = ses(), b = s.bloques[s.i];
  if (!b) return;
  entraSuave(caja);
  vista = 'sesion'; caja.dataset['vista'] = vista; caja.classList.add('tm-en-sesion'); caja.dataset.tm = temaApp();
  const a = area(b.area), AR = areas(), prox = s.bloques[s.i + 1];
  const color = (id: AreaId): string => AR[idx(id)]?.color ?? '';
  const fills = s.bloques.map((x, i) => el('div', { className: 'tm-seg-fill', style: `background:${color(x.area)}; transform:scaleX(${i < s.i ? 1 : 0})` }));
  const prog = el('div', { className: 'tm-prog-seg', rol: 'progressbar', 'aria-valuemin': 0, 'aria-valuemax': s.bloques.length, 'aria-valuenow': s.i },
    ...s.bloques.map((x, i) => el('div', { className: 'tm-seg-track', style: `flex-grow:${x.seg}` }, fills[i])));
  const fg = svgEl('circle', { cx: 50, cy: 50, r: R_ANILLO, fill: 'none', stroke: a.color, 'stroke-width': 3.5, 'stroke-linecap': 'round', 'stroke-dasharray': C_ANILLO.toFixed(2), 'stroke-dashoffset': C_ANILLO.toFixed(2), class: 'tm-fg-anillo' });
  const cabeza = svgEl('circle', { cx: 50 + R_ANILLO, cy: 50, r: 0, fill: a.color, class: 'tm-cabeza', opacity: 0 });
  const num = el('span', { className: 'tm-reloj tm-num' }), sub = el('span', { className: 'tm-dim tm-chico tm-sub-reloj' });
  const anillo = el('button', { type: 'button', className: 'tm-anillo', onclick: alternar },
    svgEl('svg', { viewBox: '0 0 100 100', class: 'tm-svg', 'aria-hidden': 'true' }, svgEl('circle', { cx: 50, cy: 50, r: R_ANILLO, fill: 'none', stroke: 'var(--tm-line)', 'stroke-width': 3.5 }), fg, cabeza),
    el('div', { className: 'tm-hora' }, num, sub));
  const pausa = el('button', { type: 'button', className: 'tm-cta tm-glow tm-pausa', style: `background:${a.color};color:${textoSobre(a.color)}`, onclick: alternar });
  const sigue = el('div', { className: 'tm-sigue tm-dim' }, prox ? ['Sigue: ', el('b', { style: `color:${tinta(color(prox.area))}` }, area(prox.area).label), ' · ' + mins(prox.seg) + ' min'] : 'Este es el último bloque');
  const bpm = el('button', {
    type: 'button', className: 'tm-bpm tm-num', 'aria-pressed': String(s.met), onclick: () => {
      if (!S) return;
      A.init(); vib(8); S.met = !S.met; bpm.setAttribute('aria-pressed', String(S.met)); bpm.classList.toggle('on', S.met); sincronizarMet();
    }
  }, '♩ ' + P.bpm + ' BPM');
  bpm.classList.toggle('on', s.met);
  const ajustar = (d: number): void => { P.bpm = acotar(P.bpm + d, BPM_MIN, BPM_MAX); guardarP(); bpm.textContent = '♩ ' + P.bpm + ' BPM'; vib(6); };
  const met = el('div', { className: 'tm-met', rol: 'group', 'aria-label': 'Metrónomo' },
    el('button', { type: 'button', className: 'tm-cuadro', 'aria-label': 'Bajar el tempo', onclick: () => ajustar(-5) }, '−'), bpm,
    el('button', { type: 'button', className: 'tm-cuadro', 'aria-label': 'Subir el tempo', onclick: () => ajustar(5) }, '+'));
  const fin = el('div', { className: 'tm-terminar' });
  const foco = el('button', {
    type: 'button', className: 'tm-foco-b', 'aria-pressed': String(s.foco), 'aria-label': s.foco ? 'Salir del modo foco' : 'Modo foco', onclick: () => {
      if (!S) return;
      S.foco = !S.foco; raiz.classList.toggle('foco', S.foco); foco.setAttribute('aria-pressed', String(S.foco));
    }
  }, icono(IC.ojo));
  const raiz = el('main', { className: 'tm-ses' + (s.foco ? ' foco' : '') },
    el('div', { className: 'tm-luz tm-fade', 'aria-hidden': 'true', style: `background: radial-gradient(90% 70% at 50% 0%, color-mix(in srgb, ${a.color} 26%, transparent), transparent 75%)` }),
    prog, foco,
    el('div', { className: 'tm-centro' },
      el('p', { className: 'tm-sup' }, `Bloque ${s.i + 1} de ${s.bloques.length}`),
      el('h2', { className: 'tm-area-t tm-fade', style: `color:${tinta(a.color)}` }, a.label),
      el('p', { className: 'tm-dim tm-hint' }, a.hint), anillo, sigue, met),
    el('div', { className: 'tm-acciones' }, el('div', { className: 'tm-fila-botones' }, pausa, el('button', { type: 'button', className: 'tm-saltar tm-tecla', onclick: saltar }, 'Saltar')), fin));
  V = { ultimo: {}, fills, fg, cabeza, num, sub, anillo, pausa, fin, descNum: null, descanso: null };
  caja.replaceChildren(raiz); caja.scrollTop = 0;
  pintarTerminar();
  if (s.desc !== null) pintarDescanso();
  reiniciarAnillo();
}
function pintarTerminar(): void {
  const s = S, v = V;
  if (!s || !v) return;
  v.fin.replaceChildren(s.confirmar
    ? el('div', { className: 'tm-confirma' }, el('span', { className: 'tm-dim' }, '¿Terminar y guardar lo practicado?'),
      el('button', { type: 'button', className: 'tm-link', onclick: terminarAhora }, 'Sí'),
      el('button', { type: 'button', className: 'tm-link tm-dim', onclick: () => { s.confirmar = false; pintarTerminar(); } }, 'No'))
    : el('button', { type: 'button', className: 'tm-link tm-dim', onclick: () => { s.confirmar = true; pintarTerminar(); } }, 'Terminar sesión'));
}
/** Pone al día lo que se ve y cambia: el tiempo, el anillo, las barras y los textos. Solo escribe lo que cambió. */
function ui(ahora = Date.now()): void {
  const s = S, v = V, b = s?.bloques[s.i];
  if (!s || !v || !b || vista !== 'sesion') return;
  const corre = s.estado === 'corre', secs = restante(ahora), prog = 1 - secs / b.seg, u = v.ultimo;
  const num = s.pre !== null ? String(s.pre) : mmss(secs);
  // En la cuenta regresiva el número lleva el color del área, para que no parezca apagado.
  v.num.style.color = s.pre !== null ? (caja.querySelector<HTMLElement>('.tm-area-t')?.style.color ?? '') : '';
  if (u.num !== num) { v.num.textContent = num; u.num = num; }
  const sub = s.pre !== null ? 'Prepárate · toca para empezar' : corre ? 'Toca para pausar' : 'En pausa · toca para seguir';
  if (u.sub !== sub) { v.sub.textContent = sub; u.sub = sub; }
  const off = (C_ANILLO * (1 - prog)).toFixed(2);
  arrancarAnillo();                                                                      // el anillo lo mueve `animarAnillo` (se reactiva solo al seguir)
  if (!cuadro && u.off !== off) { v.fg.style.strokeDashoffset = off; u.off = off; }        // sin animación (reducir movimiento): como antes
  const estado = (corre ? 'c' : 'p') + (s.pre !== null ? 'x' : '') + (corre && secs <= 10 ? 'u' : '');
  if (u.estado !== estado) {
    u.estado = estado;
    v.anillo.classList.toggle('quieto', !corre); v.anillo.classList.toggle('pulso', corre && secs <= 10); v.anillo.classList.toggle('respira', corre && s.pre === null && secs > 10);
    const accion = s.pre !== null ? 'Empezar ya' : corre ? 'Pausar' : 'Seguir';
    v.pausa.textContent = accion; v.anillo.setAttribute('aria-label', accion);
  }
  const p = Math.max(0, Math.min(1, prog)).toFixed(3), relleno = v.fills[s.i];
  if (u.prog !== p && relleno) { relleno.style.transform = `scaleX(${p})`; u.prog = p; }
  const t = num + ' · ' + area(b.area).label;
  if (u.t !== t) { document.title = t; u.t = t; }
}
// ---------- anillo vivo ----------
// El avance sale del tiempo real, pero lo dibujado lo persigue con suavizado (no a saltos de 250 ms) y, mientras corre, "respira":
// el trazo y el brillo suben y bajan con un ciclo lento, y un punto marca la cabeza del arco. Con "reducir movimiento" vuelve al anillo simple.
const CICLO_RESPIRO = 5;                                           // segundos por respiración completa
let cuadro = 0, mostrado = 0, tPrevio = 0;
function arrancarAnillo(): void { if (!cuadro && !reducido()) cuadro = requestAnimationFrame(animarAnillo); }
function reiniciarAnillo(): void {
  mostrado = 0; tPrevio = 0;
  if (cuadro) { cancelAnimationFrame(cuadro); cuadro = 0; }
  if (V && !reducido()) { V.fg.style.transition = 'none'; arrancarAnillo(); }
}
function animarAnillo(t: number): void {
  const s = S, v = V, b = s?.bloques[s.i];
  if (!s || !v || !b || vista !== 'sesion') { cuadro = 0; return; }
  const corre = s.estado === 'corre', dt = Math.min(0.1, tPrevio ? (t - tPrevio) / 1000 : 0.016);
  tPrevio = t;
  const falta = corre && s.fin !== null ? Math.max(0, (s.fin - Date.now()) / 1000) : s.resto;
  const objetivo = acotar(1 - falta / b.seg, 0, 1);
  mostrado += (objetivo - mostrado) * (1 - Math.exp(-dt / 0.2));
  const quieto = Math.abs(objetivo - mostrado) < 0.0003;
  if (quieto) mostrado = objetivo;
  const resp = corre && s.pre === null ? 0.5 - 0.5 * Math.cos((2 * Math.PI * t) / (CICLO_RESPIRO * 1000)) : 0;   // 0 → 1 → 0, suave
  const color = v.fg.getAttribute('stroke') ?? '#2ef2e0', ang = 2 * Math.PI * mostrado;
  v.fg.style.strokeDashoffset = (C_ANILLO * (1 - mostrado)).toFixed(2);
  v.fg.setAttribute('stroke-width', (3.5 + 1.1 * resp).toFixed(2));
  v.fg.style.filter = resp > 0 ? `drop-shadow(0 0 ${(1.5 + 3.5 * resp).toFixed(1)}px ${color})` : '';
  v.anillo.style.scale = resp > 0 ? (1 + 0.014 * resp).toFixed(4) : '';
  v.cabeza.setAttribute('cx', (50 + R_ANILLO * Math.cos(ang)).toFixed(2));
  v.cabeza.setAttribute('cy', (50 + R_ANILLO * Math.sin(ang)).toFixed(2));
  v.cabeza.setAttribute('r', (mostrado > 0.004 ? 2.2 + 1.3 * resp : 0).toFixed(2));
  v.cabeza.setAttribute('opacity', mostrado > 0.004 && mostrado < 0.999 ? '1' : '0');
  if (quieto && !corre) { cuadro = 0; return; }                  // en pausa y asentado: deja de gastar batería
  cuadro = requestAnimationFrame(animarAnillo);
}
function pintarDescanso(): void {
  const s = S, v = V;
  if (!s || !v) return;
  quitarDescanso();
  const descNum = el('p', { className: 'tm-desc-num tm-num' }, String(s.desc));
  const descanso = el('div', { className: 'tm-descanso tm-fade', rol: 'dialog', 'aria-label': 'Descanso' },
    el('p', { className: 'tm-sup' }, 'Descanso'), descNum,
    el('ul', {}, el('li', {}, 'Abre y cierra las manos, 10 veces'), el('li', {}, 'Gira las muñecas en los dos sentidos'), el('li', {}, 'Estira la espalda y los hombros')),
    el('button', { type: 'button', className: 'tm-cta tm-glow tm-ya', onclick: () => { if (!S) return; quitar(S.tDesc); S.desc = null; quitarDescanso(); S.pre = 3; cuentaPre(); } }, 'Seguir ya'));
  v.descNum = descNum; v.descanso = descanso;
  caja.append(descanso);
}
function quitarDescanso(): void {
  if (!V?.descanso) return;
  V.descanso.remove(); V.descanso = null; V.descNum = null;
}

// ---------- FIN ----------
function vistaFin(hechos: VectorAreas, plan: VectorAreas, guardado: boolean): void {
  entraSuave(caja);
  vista = 'fin'; caja.dataset['vista'] = vista; V = null; caja.classList.remove('tm-en-sesion'); caja.dataset.tm = temaApp(); document.title = tituloOriginal;
  const AR = areas(), h = hist(), run = racha(h), hoyS = suma(h[clave()]), sem = suma(ultimosDias(7).map(d => suma(h[d.key])));
  const total = suma(hechos), planeado = suma(plan), pct = planeado > 0 ? Math.min(100, Math.round((total / planeado) * 100)) : 0, msg = mensajeFin(pct, total, run);
  const filas = AR.filter((_a, i) => (plan[i as Indice] ?? 0) > 0 || (hechos[i as Indice] ?? 0) > 0);
  const color = (id: AreaId): string => AR[idx(id)]?.color ?? '';
  const arcs = arcos(hechos, plan).map(c => svgEl('circle', { cx: 50, cy: 50, r: R_ANILLO, fill: 'none', stroke: color(c.id), 'stroke-width': 5, 'stroke-linecap': 'round', 'stroke-dasharray': `${c.len} ${c.C}`, 'stroke-dashoffset': c.off, class: 'tm-arco', style: `filter: drop-shadow(0 0 3px ${color(c.id)})` }));
  caja.replaceChildren(el('main', { className: 'tm-fin' },
    el('div', { className: 'tm-luz-fin tm-fade', 'aria-hidden': 'true' }),
    el('div', { className: 'tm-fin-centro' },
      el('p', { className: 'tm-sup tm-gold tm-fade' }, total > 0 ? 'Sesión guardada' : 'Sesión terminada'),
      el('h1', { className: 'tm-fin-t tm-fade' }, msg.titulo), el('p', { className: 'tm-dim tm-fin-p tm-fade' }, msg.texto),
      // Sin minutos no se muestran ceros: solo una invitación a volver.
      ...(total === 0 ? [el('div', { className: 'tm-invita', 'aria-hidden': 'true' }), el('p', { className: 'tm-centrado tm-fuerte' }, 'Con unos minutos ya enciendes una tecla.')] : [
      el('div', { className: 'tm-anillo-fin', rol: 'img', 'aria-label': `${mins(total)} minutos practicados de ${mins(planeado)} planeados` },
        svgEl('svg', { viewBox: '0 0 100 100', class: 'tm-svg', 'aria-hidden': 'true' }, svgEl('circle', { cx: 50, cy: 50, r: R_ANILLO, fill: 'none', stroke: 'var(--tm-line)', 'stroke-width': 5 }), ...arcs),
        el('div', { className: 'tm-hora' }, el('p', { className: 'tm-fin-n tm-num' }, String(mins(total))), el('p', { className: 'tm-dim tm-chico' }, 'min practicados'), planeado > 0 ? el('p', { className: 'tm-dim tm-mini tm-num' }, pct + '% de lo planeado') : null)),
      el('div', { className: 'tm-trio' },
        stat([run > 0 ? el('span', { 'aria-hidden': 'true' }, '🔥') : '', String(run)], run === 1 ? 'día de racha' : 'días de racha'), stat([dur(hoyS)], 'hoy'), stat([dur(sem)], 'últimos 7 días')),
      el('div', { className: 'tm-card tm-por-area' }, ...filas.map(a => {
        const i = idx(a.id), hecho = hechos[i], meta = plan[i], ok = meta > 0 && hecho >= meta * 0.9;
        return el('div', {}, el('div', { className: 'tm-fila-entre tm-chico' }, el('span', { className: 'tm-fuerte', style: `color:${tinta(a.color)}` }, a.label),
          el('span', { className: 'tm-dim tm-num' }, ok ? el('b', { className: 'tm-ok', style: `color:${tinta(a.color)}`, 'aria-label': 'completado' }, '✓ ') : '', mins(hecho) + (meta > 0 ? ' / ' + mins(meta) : '') + ' min')),
        el('div', { className: 'tm-riel' }, el('div', { className: 'tm-fill tm-grow', style: `background:${a.color}; transform:scaleX(${Math.min(1, hecho / Math.max(meta, hecho, 1))})` })));
      }),
      ),
      guardado ? el('p', { className: 'tm-dim tm-chico tm-centrado' }, 'Guardada en tu historial de Practicar.') : null])),
    el('div', { className: 'tm-pie tm-pie-fin' }, el('button', { type: 'button', className: 'tm-cta tm-glow', onclick: () => { A.silenciar(); pintarInicio(); } }, 'Volver al inicio'))));
  caja.scrollTop = 0;
}

// ---------- abrir, cerrar y el botón de atrás ----------
export function abrirTimer(): void {
  P = cargarPref(); origenFoco = $('timer-btn'); tituloOriginal = document.title;
  history.pushState({ timer: true }, '', '#timer');
  caja.hidden = false; document.body.classList.add('fija'); caja.focus({ preventScroll: true });
  if (!recuperar()) pintarInicio();
}
function cerrar(): void {
  parar(); if (S) guardarSesion(); S = null; A.silenciar();
  caja.hidden = true; document.body.classList.remove('fija'); document.title = tituloOriginal;
  const o = origenFoco?.isConnected ? origenFoco : $('timer-btn');
  if (o) setTimeout(() => o.focus({ preventScroll: true }), 0);
  origenFoco = null;
}

export function iniciarTimer(): void {
  document.body.append(caja);
  tituloOriginal = document.title;
  // Llegó lo del Timer de otro dispositivo (nombres de las áreas, minutos, meta, sesiones…): se vuelve a leer. En plena sesión solo cambian los nombres y colores.
  document.addEventListener('pa-sync', e => {
    if (!(e instanceof CustomEvent) || e.detail?.dominio !== 'timer') return;
    const nuevo = cargarPref();
    if (vista === 'sesion') P.areas = nuevo.areas; else { P = nuevo; if (vista === 'inicio' && !caja.hidden && !caja.querySelector('.tm-fondo')) pintarInicio(); }
  });
  // Atrás: con una hoja abierta la cierra; en plena sesión la pausa y pregunta si terminar; en el inicio o el resumen sale.
  window.addEventListener('popstate', () => {
    if (caja.hidden) return;
    if (performance.now() - cerroCancionEn() < 300) return;
    const hoja = caja.querySelector<HTMLElement>('.tm-fondo');
    if (hoja) { history.pushState({ timer: true }, '', '#timer'); hoja.click(); return; }
    if (S && vista === 'sesion') { history.pushState({ timer: true }, '', '#timer'); if (S.estado === 'corre') alternar(); S.confirmar = true; pintarTerminar(); return; }
    cerrar();
  });
  caja.addEventListener('keydown', e => {
    if (vista === 'sesion' && S && e.key === ' ' && !(e.target instanceof HTMLElement && /^(INPUT|TEXTAREA|SELECT|BUTTON)$/.test(e.target.tagName))) { e.preventDefault(); alternar(); }
  });
  document.addEventListener('visibilitychange', () => {
    if (document.hidden) { guardarSesion(); return; }
    if (S && S.estado === 'corre') { tic(); void pedirPantalla(); }
  });
  window.addEventListener('pagehide', () => guardarSesion());
  $('timer-btn')?.addEventListener('click', abrirTimer);
}
