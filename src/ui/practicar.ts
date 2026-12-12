/**
 * Pantalla "Practicar": ejercicios de lectura de notas (pentagrama), oído, armaduras y escalas.
 * La lógica pura (preguntas, dibujo, estadísticas) está en music/notacion. Aquí: pantallas y teclado.
 * El progreso se guarda solo en este dispositivo (respaldo por archivo .json).
 * Digitación, Progresiones, Rearmonizar y el Metrónomo son pantallas aparte que se enchufan en `ganchos`.
 */
import { $, el, requerir, type Hijo } from '../core/dom';
import { copiaProgreso, diasContados, guardar, idNuevo, leer, leerCopiaProgreso, restaurarProgreso } from '../core/almacenamiento';
import * as N from '../music/notacion';
import { calcular, pendientes } from '../music/repaso';
import { AREA_IDS } from '../state/timer/areas';
import { diasSemanaActual, minutos, NOMBRES, resumenActual } from '../state/timer/registro';
import type {
  Calidad, DatosHoy, DatosPractica, Estadisticas, Fecha, Letra, ModuloDigitacion, ModuloPantalla, ModuloProgresiones, PantallaPractica,
  Pregunta, PreferenciasPractica, RegistroTono, Respuesta, RespuestaDada, SesionPractica, TemaId
} from '../types';
import { cerroCancionEn } from './cancion';
import { cascada } from './movimiento';
import { metroEnCapa } from './metro-pro';
import { parar, tocarPasos, esPiano } from './piano';

export const CFG = { pausa: 650 };   // ms antes de pasar sola a la siguiente tras un acierto

/** Pantallas que se enchufan desde otros archivos; mientras no estén, su fila no aparece. */
export const ganchos: {
  progresiones: ModuloProgresiones | null;
  digitacion: ModuloDigitacion | null;
  rearmonizar: ModuloPantalla | null;
  metronomo: ModuloPantalla<{ bpm?: number; volverA?: string }> | null;
  /** Tarjeta «Sincronizar mis dispositivos» (va dentro de Estadísticas › Copia y sincronización). */
  tarjetaSync: (() => HTMLElement) | null;
} = { progresiones: null, digitacion: null, rearmonizar: null, metronomo: null, tarjetaSync: null };

const GUARDADO = 'repertorio-practica-v1', PREF = 'repertorio-practica-pref';
const hoy = (): Fecha => new Date().toLocaleDateString('en-CA') as Fecha;   // AAAA-MM-DD en tu zona horaria
const esMapa = (v: unknown): v is Record<string, unknown> => typeof v === 'object' && v !== null && !Array.isArray(v);

// --- estado y sincronización ---
// servidor: lo último que se sabe del servidor; pend: sesiones hechas aquí que el servidor aún no confirmó.
// apartadas: sesiones que el servidor rechazó por no ser válidas; se guardan aquí (no se pierden) pero ya no bloquean el envío.
// Lo guardado puede venir dañado o de una versión vieja: se acepta solo lo que tiene la forma esperada y lo demás se descarta.
const esSesion = (s: unknown): s is SesionPractica => esMapa(s) && typeof s['id'] === 'string' && typeof s['t'] === 'string' && Array.isArray(s['q']);
export const datos: DatosPractica = { servidor: [], pend: [], apartadas: [] };
const persistir = (): void => { guardar(GUARDADO, { servidor: datos.servidor.slice(-500), pend: datos.pend.slice(-200), apartadas: datos.apartadas.slice(-50) }); };
export const todas = (): SesionPractica[] => { const m = new Map<string, SesionPractica>(); for (const s of [...datos.servidor, ...datos.pend]) m.set(s.id, s); return [...m.values()]; };
function leerDatos(): void {
  const crudo = leer<unknown>(GUARDADO, null);
  datos.servidor = []; datos.pend = []; datos.apartadas = [];
  if (!esMapa(crudo)) return;
  if (Array.isArray(crudo['servidor'])) datos.servidor = crudo['servidor'].filter(esSesion);
  if (Array.isArray(crudo['pend'])) datos.pend = crudo['pend'].filter(esSesion);
  if (Array.isArray(crudo['apartadas'])) datos.apartadas = crudo['apartadas'].filter(esMapa);
}

// --- pantalla ---
interface Fallo { item: string; era: string; dicho: string }
interface Sesion {
  tema: TemaId; nivel: number; total: number; i: number; hechas: Respuesta[];
  tq: number; fase: 'pregunta' | 'feedback'; previa: string | null; est: Estadisticas;
  errores: Fallo[]; preg: Pregunta | null; idGuardado?: string;
}
interface Retroalimentacion { ok: boolean; texto: string }

let caja: HTMLElement;
let ses: Sesion | null = null, origenFoco: HTMLElement | null = null, temporizador: ReturnType<typeof setTimeout> | undefined, mod = 0;
let pantalla: PantallaPractica = 'inicio', modRetos: ModuloPantalla<never> | null = null;   // modRetos: la pantalla enchufada que esté abierta
let volverHoy = false;    // Oído se abrió desde «Hoy en el piano»: su flecha vuelve ahí
let volverOido = false;   // la sesión se empezó desde Oído: Salir y "Otro ejercicio" vuelven a Oído, no al menú de Practicar
const alMenu = (): void => { (volverOido && (pantalla === 'sesion' || pantalla === 'resultado') ? pintarOido : pintarInicio)(); };
let yInicio = 0;   // hasta dónde habías bajado en el menú; al volver de una sesión o de estadísticas regresas ahí
const dejarInicio = (): void => { if (pantalla === 'inicio') yInicio = caja.scrollTop; };

// Nivel elegido en cada tema. Se lee con cuidado (puede venir dañado) y, si es de antes de quitar los niveles muy fáciles
// (Clave de sol 1-3 e Intervalos nivel 1), se baja en esa cantidad para que siga siendo el mismo ejercicio.
const VERSION_NIVELES = 2, QUITADOS: Partial<Record<TemaId, number>> = { sol: 3, 'int-asc': 1, 'int-desc': 1, 'int-arm': 1 };
function leerPref(): PreferenciasPractica {
  const g = leer<unknown>(PREF, null), p: PreferenciasPractica = { v: VERSION_NIVELES, nivel: {} };
  if (!esMapa(g) || !esMapa(g['nivel'])) return p;
  for (const [t, v] of Object.entries(g['nivel'])) {
    if (!Object.hasOwn(N.TEMAS, t) || typeof v !== 'number' || !Number.isInteger(v)) continue;
    const tema = t as TemaId, niveles = N.nivelesDe(tema);
    const nv = Math.max(1, v - (g['v'] === VERSION_NIVELES ? 0 : QUITADOS[tema] ?? 0));
    p.nivel[tema] = niveles.some(x => x.id === nv) ? nv : (niveles[niveles.length - 1]?.id ?? 1);      // si ya no existe, el más alto
  }
  if (g['v'] !== VERSION_NIVELES) guardar(PREF, p);
  return p;
}
let pref: PreferenciasPractica = { v: VERSION_NIVELES, nivel: {} };
const nivelDe = (t: TemaId): number => { const v = pref.nivel[t]; return v !== undefined && N.nivelesDe(t).some(x => x.id === v) ? v : 1; };
const pct = (x: number | null): string => (x == null ? '—' : Math.round(x * 100) + '%');
const mmss = (ms: number): string => { const s = Math.round(ms / 1000); return Math.floor(s / 60) + ':' + String(s % 60).padStart(2, '0'); };
const barra = (izq: HTMLElement, centro: string): HTMLElement => el('div', { className: 'cbarra' }, izq, el('span', { className: 'ctitulo' }, centro));
// Texto SVG de music/notacion (hecho solo con números y símbolos propios) -> nodo, sin innerHTML.
const nodoSvg = (texto: string): Node => document.importNode(new DOMParser().parseFromString(texto, 'image/svg+xml').documentElement, true);
const enfocar = (selector: string): void => { caja.querySelector<HTMLElement>(selector)?.focus({ preventScroll: true }); };
const alVolverDe = (m: ModuloPantalla<never> | null): void => { dejarInicio(); clearTimeout(temporizador); ses = null; mod = 0; pantalla = 'retos'; modRetos = m; };

let temasAbiertos = false;
function pintarInicio(): void {
  const nueva = pantalla !== 'inicio';
  const yVuelta = pantalla === 'inicio' ? caja.scrollTop : yInicio;
  clearTimeout(temporizador); ses = null; mod = 0; pantalla = 'inicio'; volverOido = false; volverHoy = false; parar();
  const lista = todas(), est = N.estadisticas(lista);
  const hoyN = lista.filter(s => s.f === hoy()).reduce((x, s) => x + s.n, 0) + (diasHechos()[hoy()] ?? 0), racha = rachaTotal(lista);
  const hoyMinTimer = (() => { try { return minutos(resumenActual().hoy); } catch { return 0; } })();
  const sinPracticarHoy = hoyN === 0 && hoyMinTimer === 0 && new Date().getHours() >= 12;
  // Repetición espaciada: lo que toca repasar hoy (fallado antes y ya cerca de olvidarse), lo más atrasado primero.
  const debiles = pendientes(calcular(lista, hoy()), { max: 3, filtro: k => /^(sol|fa|ia|id|ih|ac|as|af|an|eg):/.test(k) });
  const estado = el('div', { className: 'parte', id: 'pr-diaria' },
    el('p', { className: 'pr-datos' }, el('b', {}, 'Hoy: '), hoyN + ' preguntas · ', hoyMinTimer + ' min · ', el('b', {}, 'Racha: '), racha + (racha === 1 ? ' día' : ' días'), sinPracticarHoy ? el('span', { className: 'aviso-a' }, ' · aún no practicas hoy') : null),
    puntosSemana(lista));
  const repaso = debiles.length ? el('div', { className: 'pr-repaso' }, el('b', {}, 'Repasar'),
    el('div', { className: 'chips' }, ...debiles.map(([item, i]) => el('span', { className: 'chip' }, el('b', {}, N.rotulo(item)), el('i', { className: 'rom' }, i.atraso > 0 ? 'hace ' + i.atraso + ' d' : 'hoy'))))) : null;
  const grupos = new Map<string, TemaId[]>();
  for (const id of N.TEMA_IDS) { const g = N.TEMAS[id].grupo; if (g === 'Oído') continue; grupos.set(g, [...(grupos.get(g) ?? []), id]); }   // el oído tiene su propia pantalla (Retos → Oído)
  const tarjetas = [...grupos].map(([g, temas]) => el('section', {}, el('h2', { className: 'pr-grupo' }, g),
    ...temas.map(id => {
      const T = N.TEMAS[id], nv = nivelDe(id);
      return el('div', { className: 'parte pr-tema', 'data-tema': id },
        el('h3', {}, T.nombre),
        el('div', { className: 'tg', rol: 'group', 'aria-label': 'Nivel de ' + T.nombre },
          ...T.niveles.map(n => el('button', { type: 'button', 'aria-pressed': String(n.id === nv), title: n.nombre, onclick: () => { pref.nivel[id] = n.id; guardar(PREF, pref); pintarInicio(); enfocar(`[data-tema="${id}"] [aria-pressed="true"]`); } },
            n.id + ' · ' + n.nombre, el('small', { className: 'pr-pct' }, ' ' + pct(N.precision(est, id, n.id)))))),
        el('p', { className: 'pr-acc' }, el('button', { type: 'button', className: 'primario', onclick: () => empezar(id, nv, 10) }, 'Empezar · 10'), ' ', el('button', { type: 'button', onclick: () => empezar(id, nv, 20) }, 'Empezar · 20')));
    })));
  // Una fila compacta: título, una línea y un botón. Los retos y las herramientas viven en una sola tarjeta cada grupo.
  const fila = (id: string, titulo: string, linea: string, idBtn: string, fn: () => void): HTMLElement => el('div', { className: 'pr-fila', id, onclick: e => { if (!(e.target instanceof Element && e.target.closest('button'))) fn(); } },
    el('div', { className: 'pr-fila-txt' }, el('b', {}, titulo), el('span', { className: 'a' }, linea)),
    el('button', { type: 'button', className: 'pr-ir', id: idBtn, 'aria-label': 'Abrir ' + titulo, onclick: fn }, '›'));
  const filasRetos = [
    fila('pr-oido', 'Oído', 'Intervalos, acordes y progresiones.', 'pr-oido-ir', pintarOido),
    ganchos.progresiones ? fila('pr-progs', 'Progresiones', 'Tus canciones en cualquier tono.', 'pr-progs-ir', pintarProgresiones) : null
  ].filter((f): f is HTMLElement => f !== null);
  const filasHerr = [
    ganchos.metronomo ? fila('pr-metro', 'Metrónomo', 'Compás, subdivisión, acentos, swing y tempo que sube solo.', 'pr-metro-ir', pintarMetronomo) : null,
    ganchos.digitacion ? fila('pr-dig', 'Digitación de escalas', 'Los dedos de cada mano, nota por nota.', 'pr-dig-ir', pintarDigitacion) : null,
    ganchos.rearmonizar ? fila('pr-rearm', 'Rearmonizar', 'Ideas para adornar tus canciones.', 'pr-rearm-ir', pintarRearmonizar) : null
  ].filter((f): f is HTMLElement => f !== null);
  // Los temas sueltos (lectura, oído, armaduras) van plegados: la sesión diaria ya los mezcla. Se recuerda si los dejaste abiertos.
  const temas = el('details', { className: 'pr-temas', id: 'pr-g-temas', open: temasAbiertos }, el('summary', {}, 'Ejercicios por tema'), ...tarjetas);
  temas.addEventListener('toggle', () => { temasAbiertos = temas.open; });
  const grupo = (titulo: string, id: string, filas: HTMLElement[]): HTMLElement | null => filas.length ? el('section', { id }, el('h2', { className: 'pr-grupo' }, titulo), el('div', { className: 'parte pr-filas' }, ...filas)) : null;
  const diaria = el('div', { className: 'pr-diaria-acc' },
    el('p', { className: 'pr-botones' }, el('button', { type: 'button', className: 'primario', id: 'pr-hoy-ir', title: 'Oído, una progresión y una escala en la tonalidad que toca trabajar.', onclick: () => pintarHoy() }, 'Hoy en el piano'), ' ',
      el('button', { type: 'button', id: 'pr-stats-ir', onclick: () => pintarEstadisticas() }, 'Estadísticas')));
  estado.append(diaria);   // Hoy y Sesión diaria en una sola tarjeta
  if (repaso) estado.append(repaso);
  caja.replaceChildren(barra(el('button', { type: 'button', title: 'Volver (Esc)', onclick: () => history.back() }, '← Volver'), 'Practicar'),
    el('div', { className: 'ccuerpo' }, el('section', { id: 'pr-hoy' }, estado),
      grupo('Retos', 'pr-g-retos', filasRetos), grupo('Herramientas', 'pr-g-herr', filasHerr),
      temas));
  caja.scrollTop = yVuelta;
  if (nueva) cascada(caja.querySelector('.ccuerpo'));
}

// --- pantallas enchufadas ---
function pintarDigitacion(): void { const m = ganchos.digitacion; if (!m) return; alVolverDe(m); m.abrir(caja, pintarInicio); }
function pintarMetronomo(): void { const m = ganchos.metronomo; if (!m) return; alVolverDe(m); m.abrir(caja, pintarInicio); }
function pintarRearmonizar(): void { const m = ganchos.rearmonizar; if (!m) return; alVolverDe(m); m.abrir(caja, pintarInicio); }
function pintarProgresiones(): void { const m = ganchos.progresiones; if (!m) return; alVolverDe(m); parar(); m.abrir(caja, pintarInicio); }

// --- Oído: intervalos, acordes y progresiones en una sola pantalla ---
const OIDO_K = 'repertorio-oido-sel';
type TipoOido = 'int' | 'acorde' | 'prog';
type ModoInt = 'int-asc' | 'int-desc' | 'int-arm';
const TIPOS_OIDO: ReadonlyArray<readonly [TipoOido, string]> = [['int', 'Intervalos'], ['acorde', 'Acordes'], ['prog', 'Progresiones']];
const MODOS_INT: ReadonlyArray<readonly [ModoInt, string]> = [['int-asc', 'Suben'], ['int-desc', 'Bajan'], ['int-arm', 'A la vez']];
interface SelOido { tipo: TipoOido; modo: ModoInt }
const temaOido = (sel: SelOido): TemaId => (sel.tipo === 'int' ? sel.modo : sel.tipo === 'acorde' ? 'acordes' : 'prog-oido');
function pintarOido(): void {
  dejarInicio();
  clearTimeout(temporizador); ses = null; mod = 0; pantalla = 'oido'; modRetos = null; parar();
  const g = leer<unknown>(OIDO_K, null), crudo = esMapa(g) ? g : {};
  let sel: SelOido = { tipo: TIPOS_OIDO.find(t => t[0] === crudo['tipo'])?.[0] ?? 'int', modo: MODOS_INT.find(m => m[0] === crudo['modo'])?.[0] ?? 'int-asc' };
  const est = N.estadisticas(todas());
  const elegir = (c: Partial<SelOido>, grupo: string): void => { sel = { ...sel, ...c }; guardar(OIDO_K, { tipo: sel.tipo, modo: sel.modo }); parar(); dibujar(); enfocar(`[data-g="${grupo}"][aria-pressed="true"]`); };
  const seg = <V extends string>(grupo: string, etiqueta: string, lista: ReadonlyArray<readonly [V, string]>, actual: V, fn: (v: V) => void): HTMLElement => el('div', { className: 'tg', rol: 'group', 'aria-label': etiqueta },
    ...lista.map(([v, t]) => el('button', { type: 'button', 'data-g': grupo, 'data-sel': v, 'aria-pressed': String(v === actual), onclick: () => fn(v) }, t)));
  function dibujar(): void {
    const id = temaOido(sel), partes: HTMLElement[] = [];
    partes.push(el('div', { className: 'parte' }, el('h3', {}, 'Qué quieres entrenar'), seg('tipo', 'Tipo de ejercicio', TIPOS_OIDO, sel.tipo, v => elegir({ tipo: v }, 'tipo'))));
    if (sel.tipo === 'int') partes.push(el('div', { className: 'parte' }, el('h3', {}, 'Cómo suena'), seg('modo', 'Cómo suena', MODOS_INT, sel.modo, v => elegir({ modo: v }, 'modo'))));
    const T = N.TEMAS[id], nv = nivelDe(id);
    partes.push(el('div', { className: 'parte pr-tema', 'data-tema': id },
      el('h3', {}, 'Nivel'),
      el('div', { className: 'tg', rol: 'group', 'aria-label': 'Nivel de ' + T.nombre },
        ...T.niveles.map(n => el('button', { type: 'button', 'data-g': 'nivel', 'aria-pressed': String(n.id === nv), title: n.nombre, onclick: () => { pref.nivel[id] = n.id; guardar(PREF, pref); dibujar(); enfocar('[data-g="nivel"][aria-pressed="true"]'); } },
          n.id + ' · ' + n.nombre, el('small', { className: 'pr-pct' }, ' ' + pct(N.precision(est, id, n.id)))))),
      el('p', { className: 'pr-acc' }, el('button', { type: 'button', className: 'primario', id: 'pr-oido-empezar', onclick: () => { volverOido = true; empezar(id, nv, 10); } }, 'Empezar · 10'), ' ', el('button', { type: 'button', onclick: () => { volverOido = true; empezar(id, nv, 20); } }, 'Empezar · 20'))));
    caja.replaceChildren(barra(el('button', { type: 'button', title: volverHoy ? 'Volver a Hoy' : 'Volver a Practicar', onclick: () => (volverHoy ? pintarHoy() : pintarInicio()) }, volverHoy ? '← Hoy' : '← Practicar'), 'Oído'),
      el('div', { className: 'ccuerpo', 'data-oido': '1' }, el('h2', {}, 'Oído'), el('p', { className: 'a' }, 'Escucha y responde. Lo que fallas vuelve a salir más adelante.'), ...partes));
  }
  dibujar(); caja.focus({ preventScroll: true });
  cascada(caja.querySelector('.ccuerpo'));
}

// Tarjeta con el tiempo practicado que llegó desde el temporizador (solo si ya llegó alguna sesión).
function tiempoTimer(): HTMLElement | null {
  const r = resumenActual();
  if (!r.registros) return null;
  return el('div', { className: 'parte', id: 'pr-timer-stats' }, el('h3', {}, 'Tiempo de práctica (temporizador)'),
    el('p', { className: 'pr-datos' }, el('b', {}, 'Hoy: '), minutos(r.hoy) + ' min · ', el('b', {}, '7 días: '), minutos(r.semana) + ' min · ', el('b', {}, 'Racha: '), r.racha + (r.racha === 1 ? ' día' : ' días')),
    el('div', { className: 'chips' }, ...AREA_IDS.filter(a => r.areas[a] > 0).map(a => el('span', { className: 'chip' }, el('b', {}, NOMBRES[a]), el('i', { className: 'rom' }, minutos(r.areas[a]) + ' min')))));
}

// --- estadísticas: tarjetas, barras de los últimos 7 días y una barra de acierto por tema ---
const colorPct = (p: number | null): string => (p == null ? 'var(--line)' : p >= 0.85 ? '#3f9b4a' : p >= 0.6 ? '#d9a400' : 'var(--peligro)');
const diaCorto = (f: string): string => new Date(f + 'T12:00:00').toLocaleDateString('es', { weekday: 'short' }).replace('.', '');
const tarjeta = (valor: string | number, rotulo: string): HTMLElement => el('div', { className: 'est-tarjeta' }, el('b', {}, String(valor)), el('span', {}, rotulo));
function barrasSemana(semana: ReturnType<typeof N.resumenSemana>): HTMLElement {
  const max = Math.max(1, ...semana.map(d => d.n));
  return el('div', { className: 'est-barras', rol: 'img', 'aria-label': 'Preguntas por día: ' + semana.map(d => diaCorto(d.f) + ' ' + d.n).join(', ') },
    ...semana.map((d, i) => el('div', { className: 'est-col' + (i === semana.length - 1 ? ' hoy' : '') },
      el('i', {}, d.n ? String(d.n) : ''),
      el('div', { className: 'est-pila' }, el('span', { className: 'est-barra', style: 'height:' + (d.n ? Math.max(6, Math.round(d.n / max * 100)) : 2) + '%;background:' + (d.n ? colorPct(d.a / d.n) : 'var(--line)') })),
      el('small', {}, diaCorto(d.f)))));
}
interface FilaTema { tema: TemaId; nivel: number; t: Estadisticas['temas'][string] }
function medidorTema(x: FilaTema, est: Estadisticas): HTMLElement {
  const p = N.precision(est, x.tema, x.nivel);
  return el('div', { className: 'est-tema' },
    el('div', { className: 'est-tema-cab' }, el('b', {}, N.TEMAS[x.tema].nombre + ' · nivel ' + x.nivel), el('span', {}, pct(p) + ' · ' + x.t.n + ' preguntas')),
    el('div', { className: 'est-medidor', rol: 'img', 'aria-label': 'Acierto reciente ' + pct(p) }, el('span', { style: 'width:' + Math.round((p || 0) * 100) + '%;background:' + colorPct(p) })));
}
// Respuestas de Reconocer acordes, Progresiones y Escalas (conteo por día, aparte de las sesiones de leer notas).
const diasHechos = (): Record<Fecha, number> => diasContados();
const diasTimer = (): Record<Fecha, number> => { try { return diasSemanaActual(); } catch { return {}; } };   // últimos 7 días
const rachaTotal = (lista: readonly SesionPractica[]): number => N.racha([...lista, ...Object.keys(diasHechos()).map(f => ({ f })), ...Object.entries(diasTimer()).filter(([, s]) => s > 0).map(([f]) => ({ f }))], hoy());
// Puntos de los últimos 7 días: relleno si ese día se practicó algo (notas, acordes/progresiones/escalas o el temporizador).
function puntosSemana(lista: readonly SesionPractica[]): HTMLElement {
  const porDia: Record<string, number> = {}; for (const s of lista) porDia[s.f] = (porDia[s.f] ?? 0) + s.n;
  const dh = diasHechos(), dt = diasTimer(), hoyF = hoy(), dias: string[] = [];
  for (let i = 6; i >= 0; i--) { const d = new Date(); d.setDate(d.getDate() - i); dias.push(d.toLocaleDateString('en-CA')); }
  return el('p', { className: 'pr-datos', 'aria-label': 'Práctica de los últimos 7 días' },
    ...dias.map(f => el('span', {
      title: f, style: 'display:inline-block;width:.6rem;height:.6rem;margin-right:.3rem;border-radius:99px;' +
        (((porDia[f] ?? 0) > 0 || ((dh as Record<string, number>)[f] ?? 0) > 0 || ((dt as Record<string, number>)[f] ?? 0) > 0) ? 'background:var(--accent)' : 'background:var(--line)') + (f === hoyF ? ';outline:1.5px solid var(--ink)' : '')
    })));
}
function tarjetaOtros(): HTMLElement | null {
  const d: Record<string, number> = diasHechos();
  let sem = 0;
  for (let i = 0; i < 7; i++) { const x = new Date(); x.setDate(x.getDate() - i); sem += d[x.toLocaleDateString('en-CA')] ?? 0; }
  if (!sem) return null;
  return el('div', { className: 'parte' }, el('h3', {}, 'Acordes, progresiones y escalas'),
    el('p', { className: 'pr-datos' }, el('b', {}, 'Hoy: '), (d[hoy()] ?? 0) + ' preguntas · ', el('b', {}, '7 días: '), sem + ' preguntas'));
}
// Mapa de calor: un cuadro por intervalo o acorde; verde = lo dominas, amarillo = regular, rojo = lo que más fallas, gris = sin datos.
function mapaCalorUI(est: Estadisticas): HTMLElement | null {
  const filas = N.mapaCalor(est).filter(f => f.celdas.some(c => c.v > 0));
  if (!filas.length) return null;
  return el('div', { className: 'parte', id: 'pr-mapa' }, el('h3', {}, 'Mapa de calor'),
    ...filas.map(f => el('div', { className: 'mc-fila' }, el('p', { className: 'mc-titulo' }, f.titulo),
      el('div', { className: 'mc-celdas', style: 'grid-template-columns:repeat(' + f.celdas.length + ',minmax(0,1fr))' }, ...f.celdas.map(c =>
        el('div', { className: 'mc-celda', title: c.rotulo + ': ' + (c.v ? pct(c.acierto) + ' en ' + c.v + ' intentos' : 'sin datos'), 'aria-label': c.rotulo + ': ' + (c.v ? pct(c.acierto) : 'sin datos') },
          el('span', { className: 'mc-cuadro', style: 'background:' + colorPct(c.acierto) + (c.v ? '' : ';opacity:.5') }), el('span', { className: 'mc-rot' }, c.corta)))))),
    el('p', { className: 'a' }, 'Verde: lo dominas · amarillo: regular · rojo: lo que más fallas · gris: aún sin datos.'));
}
// Copia del progreso: un archivo .json con tus sesiones y estadísticas de este dispositivo. Importar solo suma lo que falte.
let avisoCopia = '';
function descargarProgreso(): void {
  const copia = copiaProgreso(), nombre = 'pianoacademia-progreso-' + hoy() + '.json';
  const url = URL.createObjectURL(new Blob([JSON.stringify(copia, null, 2)], { type: 'application/json' }));
  const a = el('a', { href: url, download: nombre }); document.body.append(a); a.click(); a.remove(); setTimeout(() => URL.revokeObjectURL(url), 2000);
  const m = $('pr-copia-msg'); if (m) m.textContent = 'Listo: ' + nombre;
}
async function importarProgreso(archivo: File): Promise<void> {
  try {
    const r = leerCopiaProgreso(await archivo.text());
    if (!r.ok) avisoCopia = r.motivo;
    else {
      const res = restaurarProgreso(r.datos);
      leerDatos();
      avisoCopia = res.puso.length ? `Importado: ${res.sesionesNuevas} sesiones nuevas y ${res.puso.length} conjuntos de datos actualizados.` : 'No había nada nuevo que sumar: ya lo tenías todo.';
    }
  } catch { avisoCopia = 'No se pudo leer ese archivo.'; }
  pintarEstadisticas();
}
function tarjetaCopia(): HTMLElement {
  const archivo = el('input', { type: 'file', accept: 'application/json,.json', hidden: true, onchange: e => { const i = e.target; if (!(i instanceof HTMLInputElement)) return; const f = i.files?.[0]; i.value = ''; if (f) void importarProgreso(f); } });
  const nota = avisoCopia; avisoCopia = '';
  const sinc = ganchos.tarjetaSync ? ganchos.tarjetaSync() : null;
  return el('div', { className: 'parte', id: 'pr-copia' }, sinc, el('h3', {}, 'Copia de tu progreso'),
    el('p', { className: 'a' }, 'Un archivo con tus sesiones y estadísticas de este dispositivo. Importar suma lo que falte y no borra nada.'),
    el('p', {}, el('button', { type: 'button', id: 'pr-copia-bajar', onclick: descargarProgreso }, 'Descargar copia'), ' ',
      el('button', { type: 'button', id: 'pr-copia-subir', onclick: () => archivo.click() }, 'Importar copia'), archivo),
    el('p', { className: 'a', id: 'pr-copia-msg', 'aria-live': 'polite' }, nota));
}
// Secciones que se abren y cierran: la pantalla queda corta y ves el resumen de cada una antes de abrirla.
const plegable = (titulo: string, resumen: string, ...cont: Array<HTMLElement | null>): HTMLElement | null => {
  const hijos = cont.filter((h): h is HTMLElement => h !== null); if (!hijos.length) return null;
  return el('details', { className: 'est-plegable' }, el('summary', {}, el('span', { className: 'est-t' }, titulo), resumen ? el('small', {}, resumen) : null, el('span', { className: 'est-flecha', 'aria-hidden': 'true' }, '⌄')), ...hijos);
};

// --- tus 24 tonalidades y la ruta «Hoy en el piano» ---
const TONOS_K = 'repertorio-tonos-v1', HOY_K = 'repertorio-hoy-v1', FECHA_D = /^\d{4}-\d{2}-\d{2}$/;
const tonosGuardados = (): Record<string, RegistroTono> => (ganchos.progresiones ? ganchos.progresiones.limpiarTonos(leer<unknown>(TONOS_K, null)) : {});
const largoTono = (t: string): string => (t.endsWith('m') ? t.slice(0, -1) + ' menor' : t + ' mayor');
const pcDe = (t: string): number => { const r = t.replace(/m$/, ''), l = r[0] as Letra; return (N.PC[l] + (r[1] === '#' ? 1 : r[1] === 'b' ? -1 : 0) + 12) % 12; };
const diasDesde = (f: string | undefined): number | null => (f ? Math.max(0, Math.round((new Date(hoy() + 'T00:00').getTime() - new Date(f + 'T00:00').getTime()) / 864e5)) : null);
const haceTxt = (f: string | undefined): string => { const d = diasDesde(f); return d === null ? '' : d === 0 ? 'hoy' : d === 1 ? 'ayer' : 'hace ' + d + ' días'; };
const calidadDe = (t: string): Calidad => (t.endsWith('m') ? 'm' : 'M');
const poolProgs = (): ReadonlyArray<{ cal: Calidad }> => { try { return ganchos.progresiones?.pool() ?? []; } catch { return []; } };
function irAProgresion(t: string, volver: () => void): void {
  const P = ganchos.progresiones; if (!P) return;
  alVolverDe(P); parar();
  P.abrir(caja, volver, { fijo: t });
}
function mapaTonalidades(): HTMLElement | null {
  const P = ganchos.progresiones; if (!P) return null;
  const tonos = tonosGuardados(), dom = P.TODAS.filter(t => P.estadoTono(tonos[t]) === 'dominada').length;
  const detalle = el('p', { className: 'a tn-detalle', id: 'tn-detalle', 'aria-live': 'polite' }, dom + ' de 24 dominadas · toca una para ver el detalle');
  const celda = (t: string): HTMLElement => el('button', { type: 'button', className: 'tn tn-' + P.estadoTono(tonos[t]), 'aria-label': largoTono(t), onclick: () => {
    const r = tonos[t];
    detalle.replaceChildren(el('b', {}, largoTono(t)), r ? ` · ${r.a} de ${r.n} bien · ${haceTxt(r.f)} ` : ' · aún sin tocar ',
      el('button', { type: 'button', className: 'tn-ir', onclick: () => irAProgresion(t, pintarEstadisticas) }, 'Practicar'));
  } }, t.replace(/m$/, ''));
  return el('div', { className: 'parte tn-mapa' }, el('h3', {}, 'Tus 24 tonalidades'),
    el('div', { className: 'tn-fila' }, el('span', { className: 'tn-et' }, 'Mayores'), el('div', { className: 'tn-rejilla' }, ...P.TONOS.M.map(celda))),
    el('div', { className: 'tn-fila' }, el('span', { className: 'tn-et' }, 'Menores'), el('div', { className: 'tn-rejilla' }, ...P.TONOS.m.map(celda))),
    el('p', { className: 'tn-leyenda a' }, el('i', { className: 'tn-p tn-nuevo' }), ' sin tocar  ', el('i', { className: 'tn-p tn-proceso' }), ' en proceso  ', el('i', { className: 'tn-p tn-dominada' }), ' dominada (4 bien y 80 %)'),
    detalle);
}
const rachaDias = (dias: readonly string[]): number => { let k = 0; const d = new Date(hoy() + 'T00:00'); if (!dias.includes(hoy())) d.setDate(d.getDate() - 1); while (dias.includes(d.toLocaleDateString('en-CA'))) { k++; d.setDate(d.getDate() - 1); } return k; };
function leerHoy(): DatosHoy {
  const g = leer<unknown>(HOY_K, null), h = esMapa(g) ? g : {};
  const dias = Array.isArray(h['dias']) ? h['dias'].filter((d): d is string => typeof d === 'string' && FECHA_D.test(d)).slice(-90) : [];
  const pasos = Array.isArray(h['pasos']) && h['pasos'].length === 3 ? h['pasos'].map(Boolean) : [false, false, false];
  return { f: typeof h['f'] === 'string' ? h['f'] as Fecha : '' as Fecha, tono: typeof h['tono'] === 'string' ? h['tono'] : '', pasos, dias };
}
function pintarHoy(): void {
  const nueva = pantalla !== 'hoy';
  dejarInicio(); clearTimeout(temporizador); ses = null; mod = 0; pantalla = 'hoy'; volverOido = false; volverHoy = false; modRetos = null; parar();
  const P = ganchos.progresiones, tonos = tonosGuardados(), lista = todas();
  let h = leerHoy();
  const dias = h.dias;
  const guardarHoy = (): void => { guardar(HOY_K, h); };
  const calidades = (): Calidad[] => { const cals = [...new Set(poolProgs().map(x => x.cal))]; return cals.length ? cals : ['M', 'm']; };
  const elegirTono = (): string => (P ? P.siguienteTono(tonos, Math.random, calidades()) : 'C');
  if (h.f !== hoy() || !(P && P.TODAS.includes(h.tono))) h = { f: hoy(), tono: elegirTono(), pasos: [false, false, false], dias };
  const t = h.tono, rec = tonos[t];
  // Oído y la progresión se marcan solos; la escala la marcas tú al terminarla.
  const oidoHoy = lista.filter(s => s.f === hoy() && N.TEMAS[s.t].grupo === 'Oído').reduce((x, s) => x + s.n, 0);
  if (oidoHoy >= 10) h.pasos[0] = true;
  if (rec && rec.f === hoy()) h.pasos[1] = true;
  const completa = h.pasos.every(Boolean);
  if (completa && !h.dias.includes(hoy())) h.dias.push(hoy());
  guardarHoy();
  const paso = (i: number, titulo: string, linea: string, boton: string, ir: () => void, manual = false): HTMLElement => el('div', { className: 'hoy-paso' + (h.pasos[i] ? ' hecho' : ''), 'data-paso': String(i) },
    manual ? el('button', { type: 'button', className: 'hoy-check', 'aria-pressed': String(h.pasos[i]), 'aria-label': 'Marcar hecho: ' + titulo, onclick: () => { h.pasos[i] = !h.pasos[i]; guardarHoy(); pintarHoy(); } }, h.pasos[i] ? '✓' : String(i + 1))
      : el('span', { className: 'hoy-check auto', 'aria-hidden': 'true' }, h.pasos[i] ? '✓' : String(i + 1)),
    el('div', { className: 'hoy-txt' }, el('b', {}, titulo), el('span', { className: 'a' }, linea)),
    el('button', { type: 'button', className: h.pasos[i] ? 'hoy-ir' : 'primario hoy-ir', id: 'hoy-ir-' + i, onclick: ir }, boton));
  const progOk = poolProgs().some(x => x.cal === calidadDe(t));
  const racha = rachaDias(h.dias);
  caja.replaceChildren(barra(el('button', { type: 'button', title: 'Volver a Practicar', onclick: () => pintarInicio() }, '← Practicar'), 'Hoy en el piano'),
    el('div', { className: 'ccuerpo hoy' },
      el('div', { className: 'hoy-cab' }, el('span', { className: 'tn-et' }, 'Tonalidad de hoy'), el('h2', { id: 'hoy-tono' }, largoTono(t)),
        el('p', { className: 'a' }, rec ? `${rec.a} de ${rec.n} bien · ${haceTxt(rec.f)}` : 'Aún no la has tocado en un reto'),
        el('button', { type: 'button', className: 'hoy-otra', id: 'hoy-otra', onclick: () => {
          const cals = [...new Set(poolProgs().map(x => x.cal))], otras = (P?.TODAS ?? []).filter(x => x !== t && (!cals.length || cals.includes(calidadDe(x))));
          h.tono = otras.length ? (otras[Math.floor(Math.random() * otras.length)] ?? t) : t; h.pasos = [false, false, false]; guardarHoy(); pintarHoy();
        } }, 'Cambiar tonalidad')),
      paso(0, 'Oído · 10 preguntas', oidoHoy >= 10 ? 'Hecho hoy.' : (oidoHoy ? oidoHoy + ' de 10 hoy.' : 'Intervalos, acordes o progresiones.'), 'Ir', () => { volverHoy = true; pintarOido(); }),
      paso(1, 'Progresión en ' + t, progOk ? 'Una progresión de tus canciones, tocada en ' + t + '.' : 'No hay canciones de esa calidad en tu repertorio.', 'Ir', () => { if (progOk) irAProgresion(t, pintarHoy); }),
      paso(2, 'Escala de ' + largoTono(t), 'Los dedos de cada mano, en el piano.', 'Ir', () => { const D = ganchos.digitacion; if (!D) return; alVolverDe(D); D.abrir(caja, pintarHoy, { pc: pcDe(t), modo: t.endsWith('m') ? 'menor' : 'mayor' }); }, true),
      completa ? el('p', { className: 'hoy-listo', id: 'hoy-listo' }, 'Ruta completa. Ve a tocar.' + (racha > 1 ? ' ' + racha + ' días seguidos.' : '')) : (racha ? el('p', { className: 'a hoy-racha' }, racha + (racha === 1 ? ' día' : ' días') + ' completando la ruta') : null)));
  caja.scrollTop = 0;
  if (nueva) cascada(caja.querySelector('.ccuerpo'));
}
function pintarEstadisticas(): void {
  const nueva = pantalla !== 'estadisticas';
  dejarInicio();
  clearTimeout(temporizador); ses = null; pantalla = 'estadisticas'; parar();
  const lista = todas(), est = N.estadisticas(lista), semana = N.resumenSemana(lista, hoy()), deb = N.debiles(est, 8), len = N.lentos(est, 5);
  const total = lista.reduce((x, s) => x + s.n, 0), aciertos = lista.reduce((x, s) => x + s.a, 0);
  const ultimaSemana = semana[semana.length - 1], sumaSemana = semana.reduce((x, d) => x + d.n, 0), seguidos = rachaTotal(lista);
  const filas: FilaTema[] = Object.entries(est.temas).map(([k, t]) => { const i = k.lastIndexOf(':'); return { tema: k.slice(0, i) as TemaId, nivel: Number(k.slice(i + 1)), t }; })
    .filter(x => Object.hasOwn(N.TEMAS, x.tema) && N.nivelesDe(x.tema).some(v => v.id === x.nivel)).sort((a, b) => N.TEMA_IDS.indexOf(a.tema) - N.TEMA_IDS.indexOf(b.tema) || a.nivel - b.nivel);
  const cuerpo: Hijo[] = [
    el('h2', { id: 'pr-stats', tabIndex: -1 }, total ? `${total} preguntas · ${pct(aciertos / total)}` : 'Aún no hay práctica'),
    !total && el('p', { className: 'a' }, 'Haz una sesión y aquí verás tu progreso.'),
    mapaTonalidades(),
    total ? el('div', { className: 'est-resumen' }, tarjeta(ultimaSemana?.n ?? 0, 'hoy'), tarjeta(sumaSemana, '7 días'), tarjeta(pct(aciertos / total), 'aciertos'), tarjeta(seguidos, seguidos === 1 ? 'día seguido' : 'días seguidos')) : null,
    total ? el('div', { className: 'parte' }, el('h3', {}, 'Últimos 7 días'), barrasSemana(semana)) : null,
    deb.length ? el('div', { className: 'parte' }, el('h3', {}, 'Para repasar ahora'), el('div', { className: 'chips' }, ...deb.slice(0, 4).map(d => el('span', { className: 'chip' }, el('b', {}, d.rotulo), el('i', { className: 'rom' }, pct(d.acierto)))))) : null,
    el('div', { className: 'est-mas' },
      plegable('Tiempo practicado', 'sesiones y áreas', tiempoTimer()),
      plegable('Por tema', filas.length ? filas.length + (filas.length === 1 ? ' tema' : ' temas') : '', filas.length ? el('div', { className: 'parte' }, ...filas.map(x => medidorTema(x, est))) : null),
      plegable('Mapa de aciertos', 'dónde fallas', mapaCalorUI(est)),
      plegable('Puntos débiles y lentos', (deb.length + len.length) + ' señales', deb.length ? el('div', { className: 'parte' }, el('h3', {}, 'Puntos débiles'), el('div', { className: 'chips' }, ...deb.map(d => el('span', { className: 'chip' }, el('b', {}, d.rotulo), el('i', { className: 'rom' }, pct(d.acierto) + ' · ' + d.intentos + ' int.'))))) : null, len.length ? el('div', { className: 'parte' }, el('h3', {}, 'Los más lentos'), el('div', { className: 'chips' }, ...len.map(d => el('span', { className: 'chip' }, el('b', {}, d.rotulo), el('i', { className: 'rom' }, d.seg + ' s'))))) : null),
      plegable('Otros ejercicios', 'acordes, escalas…', tarjetaOtros()),
      plegable('Copia y sincronización', 'respaldo y dispositivos', tarjetaCopia())),
    el('p', { className: 'est-dock' }, el('button', { type: 'button', className: 'primario', onclick: () => pintarHoy() }, 'Hoy en el piano'))
  ];
  caja.replaceChildren(barra(el('button', { type: 'button', title: 'Volver a Practicar', onclick: () => pintarInicio() }, '← Practicar'), 'Estadísticas'), el('div', { className: 'ccuerpo est' }, ...cuerpo));
  requerir('pr-stats').focus(); caja.scrollTop = 0;
  if (nueva) cascada(caja.querySelector('.ccuerpo'));
}

// --- sonido (oído) ---
const PREGUNTA_OIDO: Record<string, string> = { asc: 'Suenan dos notas, una y luego otra más aguda. ¿Qué intervalo es?', desc: 'Suenan dos notas, una y luego otra más grave. ¿Qué intervalo es?', arm: 'Suenan dos notas al mismo tiempo. ¿Qué intervalo es?', acorde: '¿Qué acorde suena?', prog: '¿Qué progresión suena? (en números romanos)' };
let audioTexto = '';
const marcarAudio = (t: string): void => { audioTexto = t; const n = $('pr-audio'); if (n) n.textContent = t; };
async function reproducir(): Promise<void> {
  const p = ses?.preg;
  if (!p || p.tipo !== 'oido') return;
  try {
    if (!esPiano()) marcarAudio('Cargando el piano…');
    await tocarPasos(p.pasos);
    marcarAudio('');
  } catch { marcarAudio('No se pudo cargar el sonido (la primera vez necesita internet). Toca “Escuchar otra vez” para reintentar.'); }
}

// --- sesión ---
export function empezar(tema: TemaId, nivel: number, total: number): void {
  dejarInicio();
  ses = { tema, nivel, total, i: 0, hechas: [], tq: 0, fase: 'pregunta', previa: null, est: N.estadisticas(todas()), errores: [], preg: null };
  mod = 0; pantalla = 'sesion'; siguiente(true);
}
function siguiente(primera = false): void {
  const s = ses;
  if (!s) return;
  if (!primera && s.fase !== 'feedback') return;
  clearTimeout(temporizador);
  // Repaso espaciado: qué toca repasar, contando también lo que ya contestaste en esta sesión.
  s.est.repaso = calcular([...todas(), { f: hoy(), q: s.hechas }], hoy());
  if (s.i >= s.total) return terminar();
  s.preg = N.crearPregunta(s.tema, s.nivel, s.est, Math.random, s.previa);
  s.previa = s.preg.item; s.fase = 'pregunta'; s.tq = performance.now(); mod = 0;
  pintarPregunta();
}
function pintarPregunta(feedback?: Retroalimentacion): void {
  const s = ses, p = s?.preg;
  if (!s || !p) return;
  const T = N.TEMAS[s.tema], niv = N.nivelesDe(s.tema).find(n => n.id === s.nivel), b = N.botones(s.tema, s.nivel);
  const hechas = s.hechas.length, aciertos = s.hechas.filter(h => h[1]).length;
  let visual: Hijo = null;
  if (p.tipo === 'pentagrama') visual = nodoSvg(N.svgPentagrama(p.clave, p.nota));
  else if (p.tipo === 'armadura') visual = nodoSvg(N.svgArmadura(p.clave, p.f));
  else if (p.tipo === 'oido') visual = el('div', { className: 'pr-oido' },
    el('p', { className: 'pr-pedido' }, T.tipo === 'oido' ? PREGUNTA_OIDO[T.modo] : ''),
    el('button', { type: 'button', className: 'primario pr-oir', id: 'pr-oir', onclick: () => { void reproducir(); } }, '🔊 Escuchar otra vez (R)'),
    el('p', { className: 'a', id: 'pr-audio', 'aria-live': 'polite' }, audioTexto));
  const pedido = 'pedido' in p ? el('p', { className: 'pr-pedido', 'aria-live': 'polite' }, p.pedido) : null;
  const area = el('div', { className: 'pr-visual' }, pedido, visual);
  let respuestas: HTMLElement;
  if (b.tipo === 'letras') {
    respuestas = el('div', { className: 'pr-resp' },
      b.alteraciones && el('div', { className: 'tg pr-mod', rol: 'group', 'aria-label': 'Alteración' },
        ...[['-1', '♭ bemol'], ['0', '♮ natural'], ['1', '♯ sostenido']].map(([v, t]) => el('button', { type: 'button', 'data-mod': v ?? '', 'aria-pressed': String(String(mod) === v), onclick: () => { mod = Number(v); refrescarMod(); } }, t))),
      el('div', { className: 'pr-letras' }, ...b.letras.map(l => el('button', { type: 'button', 'data-letra': l, disabled: !!feedback, onclick: () => responder({ l, a: b.alteraciones ? mod : 0 }) }, l))));
  } else {
    respuestas = el('div', { className: 'pr-resp' }, el('div', { className: 'pr-letras pr-opciones' }, ...b.opciones.map((o, i) =>
      el('button', { type: 'button', 'data-op': o.id, title: o.titulo, disabled: !!feedback, onclick: () => responder({ id: o.id }) }, i < 9 ? el('small', { className: 'pr-n' }, (i + 1) + ' ') : null, o.texto, o.sub ? el('small', { className: 'pr-sub' }, o.sub) : null))));
  }
  const cierre = feedback && el('div', { className: 'pr-feedback ' + (feedback.ok ? 'ok' : 'mal'), rol: 'status' },
    el('p', {}, feedback.ok ? '✓ Correcto' : '✗ ' + feedback.texto),
    !feedback.ok && el('p', {}, el('button', { type: 'button', className: 'primario', id: 'pr-sig', onclick: () => siguiente() }, s.i >= s.total ? 'Ver resultado' : 'Siguiente')));
  caja.replaceChildren(
    barra(el('button', { type: 'button', title: 'Salir (Esc)', onclick: () => history.back() }, '← Salir'), `${Math.min(hechas + (feedback ? 0 : 1), s.total)} / ${s.total}`),
    el('div', { className: 'ccuerpo pr-sesion' + (feedback ? '' : ' nueva') },
      el('p', { className: 'a' }, T.nombre + ' · nivel ' + (niv?.id ?? s.nivel) + ' · ' + (niv?.nombre ?? '') + ' · ' + pct(hechas ? aciertos / hechas : null)),
      area, respuestas, cierre));
  if (feedback && !feedback.ok) $('pr-sig')?.focus();
  if (p.tipo === 'oido' && (!feedback || !feedback.ok)) void reproducir();
}
const refrescarMod = (): void => caja.querySelectorAll('[data-mod]').forEach(b => b.setAttribute('aria-pressed', String(b.getAttribute('data-mod') === String(mod))));

/** Lo que la persona dijo, escrito para mostrarlo en el aviso de fallo. */
function dichoDe(p: Pregunta, resp: RespuestaDada, s: Sesion): string {
  const T = N.TEMAS[s.tema];
  if ('id' in resp) {
    if (p.tipo === 'oido') return (T.tipo === 'oido' ? T.datos.find(d => d.id === resp.id)?.nombre : undefined) ?? '';
    const b = N.botones(s.tema, s.nivel);
    return (b.tipo === 'opciones' ? b.opciones.find(o => o.id === resp.id)?.texto : undefined) ?? '';
  }
  return N.bonito({ l: resp.l, a: resp.a || 0 });
}
export function responder(resp: RespuestaDada): void {
  const s = ses, p = s?.preg;
  if (!s || !p || s.fase !== 'pregunta') return;
  const ok = N.comprobar(p, resp), ms = Math.min(120000, Math.max(0, Math.round(performance.now() - s.tq)));
  s.fase = 'feedback'; s.i++; s.hechas.push([p.item, ok ? 1 : 0, ms]);
  const T = N.TEMAS[s.tema];
  const dicho = dichoDe(p, resp, s);
  const era = p.tipo === 'pentagrama' ? N.bonito(p.nota) : p.etiqueta.replace(/#/g, '♯').replace(/b/g, '♭');
  if (!ok) s.errores.push({ item: p.item, era: 'contexto' in p && p.contexto ? p.contexto + ': ' + era : era, dicho });
  const detalle = p.tipo === 'oido' && p.detalle ? ' ' + p.detalle
    : p.tipo === 'oido' ? ' (' + p.notas.map(N.nombreMidi).join(T.tipo === 'oido' && (T.modo === 'asc' || T.modo === 'desc') ? ' → ' : ' + ').replace(/#/g, '♯') + ')'
      : 'detalle' in p && p.detalle ? ' ' + p.detalle : '';
  pintarPregunta({ ok, texto: 'Era ' + era + detalle + ' · dijiste ' + dicho });
  if (ok) temporizador = setTimeout(() => siguiente(), CFG.pausa);
}

// Guardar a medias (al ocultar la app) y otra vez al terminar no duplica: la sesión conserva su id y reemplaza lo pendiente.
const ponerPend = (s: SesionPractica): void => { const i = datos.pend.findIndex(x => x.id === s.id); if (i >= 0) datos.pend[i] = s; else datos.pend.push(s); };
function guardarSesion(): SesionPractica | null {
  const s = ses;
  if (!s || !s.hechas.length) return null;
  const n = Math.min(100, s.hechas.length), q = s.hechas.slice(0, n);
  const sesion: SesionPractica = { id: s.idGuardado ?? (s.idGuardado = idNuevo()), t: s.tema, l: s.nivel, f: hoy(), n, a: q.filter(h => h[1]).length, ms: Math.min(3600000, q.reduce((x, h) => x + h[2], 0)), q };
  ponerPend(sesion); persistir();
  return sesion;
}
function terminar(): void {
  clearTimeout(temporizador);
  parar();
  const s = guardarSesion(), cfg = ses;
  if (!cfg) return;
  ses = null; pantalla = 'resultado';
  const est = N.estadisticas(todas());
  const prefijos = new Set(cfg.hechas.map(h => h[0].split(':')[0]));
  const repasar = Object.entries(est.items).filter(([k]) => prefijos.has(k.split(':')[0])).filter(([, i]) => i.v >= 2 && i.a / i.v < 0.8).sort((a, b) => a[1].a / a[1].v - b[1].a / b[1].v).slice(0, 3);
  caja.replaceChildren(barra(el('button', { type: 'button', onclick: () => history.back() }, '← Salir'), 'Resultado'),
    el('div', { className: 'ccuerpo pr-sesion' },
      el('h2', { id: 'pr-resultado', tabIndex: -1 }, s ? `${s.a} de ${s.n} · ${pct(s.a / s.n)}` : 'Sin respuestas'),
      s && el('p', { className: 'a' }, `Tiempo: ${mmss(s.ms)} · ${Math.round(s.ms / s.n / 100) / 10} s por pregunta`),
      cfg.errores.length ? el('div', { className: 'parte' }, el('h3', {}, 'Fallos de esta sesión'), el('div', { className: 'chips' }, ...cfg.errores.map(e => el('span', { className: 'chip' }, el('b', {}, e.era), el('i', { className: 'rom' }, 'dijiste ' + e.dicho))))) : el('p', {}, 'Sin fallos. 👏'),
      repasar.length ? el('div', { className: 'parte' }, el('h3', {}, 'Para repasar'), el('div', { className: 'chips' }, ...repasar.map(([k, i]) => el('span', { className: 'chip' }, el('b', {}, N.rotulo(k)), el('i', { className: 'rom' }, pct(i.a / i.v)))))) : null,
      el('p', {}, el('button', { type: 'button', className: 'primario', id: 'pr-repetir', onclick: () => empezar(cfg.tema, cfg.nivel, cfg.total) }, 'Repetir'), ' ',
        el('button', { type: 'button', onclick: () => { alMenu(); } }, 'Otro ejercicio'))));
  requerir('pr-resultado').focus();
  cascada(caja.querySelector('.ccuerpo'));
}

// --- teclado del ordenador / tablet con teclado ---
function alTeclear(e: KeyboardEvent): void {
  const s = ses;
  if (caja.hidden || !s || e.ctrlKey || e.metaKey || e.altKey || e.defaultPrevented) return;
  if (e.target instanceof HTMLElement && /^(INPUT|TEXTAREA|SELECT)$/.test(e.target.tagName)) return;
  if (s.fase === 'feedback' && (e.key === 'Enter' || e.key === ' ')) { e.preventDefault(); siguiente(); return; }
  if (s.fase !== 'pregunta') return;
  const b = N.botones(s.tema, s.nivel);
  if (b.tipo === 'opciones') {
    if (e.key.toLowerCase() === 'r') { e.preventDefault(); void reproducir(); }
    else if (/^[1-9]$/.test(e.key)) { const o = b.opciones[Number(e.key) - 1]; if (o) { e.preventDefault(); responder({ id: o.id }); } }
    return;
  }
  if (e.key === '#' || e.key === '+') { mod = 1; refrescarMod(); return; }
  if (e.key === '-') { mod = -1; refrescarMod(); return; }
  if (e.key === '0' || e.key === '=') { mod = 0; refrescarMod(); return; }
  const k = e.key.toUpperCase();
  const letra = b.letras.find(l => l === k);
  if (!letra) return;
  e.preventDefault();
  responder({ l: letra, a: b.alteraciones ? mod : 0 });
}

// --- abrir y cerrar ---
function abrir(): void {
  origenFoco = $('practica-btn');
  history.pushState({ practica: true }, '');
  pantalla = 'inicio'; yInicio = 0;
  caja.hidden = false; document.body.classList.add('fija');
  pintarInicio(); caja.focus({ preventScroll: true }); caja.scrollTop = 0;
  cascada(caja.querySelector('.ccuerpo'));
}
function cerrar(): void {
  parar();
  if (ses && ses.hechas.length >= 1) guardarSesion();        // una sesión a medias se conserva si respondiste al menos 1
  clearTimeout(temporizador); ses = null;
  caja.hidden = true; document.body.classList.remove('fija');
  const o = origenFoco?.isConnected ? origenFoco : $('practica-btn');
  if (o) setTimeout(() => o.focus({ preventScroll: true }), 0);
  origenFoco = null;
}
/** Estado de la sesión en curso (para pruebas). */
export const estadoSesion = (): Sesion | null => ses;

export function iniciarPracticar(): void {
  leerDatos(); pref = leerPref();
  caja = el('div', { id: 'practica', hidden: true, tabIndex: -1, 'aria-modal': 'true', 'aria-label': 'Practicar' });
  caja.setAttribute('role', 'dialog');
  document.body.append(caja);
  document.addEventListener('keydown', alTeclear);
  // Si cierras la app o bloqueas el teléfono a mitad de una sesión, lo respondido (aunque sea una sola) queda guardado en el aparato y se sube después.
  const guardarAlOcultar = (): void => { if (ses && ses.hechas.length >= 1) guardarSesion(); };
  document.addEventListener('visibilitychange', () => { if (document.hidden) guardarAlOcultar(); });
  window.addEventListener('pagehide', guardarAlOcultar);
  // Atrás dentro de Practicar (sesión, resultado, estadísticas) vuelve al menú de Practicar; solo desde el menú se sale.
  window.addEventListener('popstate', () => {
    if (caja.hidden || metroEnCapa()) return;
    if (performance.now() - cerroCancionEn() < 300) return;   // ese atrás cerró la canción que abriste desde aquí
    if (pantalla === 'inicio') return cerrar();
    if (pantalla === 'retos' && modRetos && modRetos.atras()) { history.pushState({ practica: true }, ''); return; }
    if (ses && ses.hechas.length >= 1) guardarSesion();        // igual que al salir: una sesión a medias se conserva
    history.pushState({ practica: true }, '');
    alMenu();
    caja.focus({ preventScroll: true });
  });
  $('practica-btn')?.addEventListener('click', abrir);
}
