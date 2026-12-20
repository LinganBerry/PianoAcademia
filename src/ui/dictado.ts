// Dictado melódico (dentro de la capa de Practicar): suena una melodía en un tono al azar, SIN tónica de referencia, y escribes el
// grado (1–7) de cada nota. La lógica pura (melodías, calificar, estadísticas) está en music/dictado; aquí solo pantalla y sonido.
import { contarHoy, guardar, leer } from '../core/almacenamiento.ts';
import { el } from '../core/dom.ts';
import {
  calificar, debiles, elegirModo, generar, limpiar, midis, NIVELES, nivelDe, nombreTonica, pasos, pasoTonica, POR_TANDA, precision, registrar, sugerirNivel, vacias
} from '../music/dictado.ts';
import type { Calificacion, EstadDictado, MelodiaDictado, ModoElegido, ModuloPantalla } from '../types';
import { eco } from './ecos.ts';
import { cortar as parar, tocarPasos } from './piano.ts';
import { chispas } from './recompensa.ts';

const KEY = 'repertorio-dictado-v1';
type Vista = 'menu' | 'sesion' | 'resultado' | 'fuera';
interface Hecha { perfecta: boolean; limpia: boolean; aciertos: number; n: number; fallados: number[] }
interface Sesion {
  total: number; nivel: number; hechas: Hecha[]; mel: MelodiaDictado; resp: number[];
  visto: boolean; cal: Calificacion | null; pista: boolean; escuchas: number; aviso: string;
}

let caja: HTMLElement, volverFn: () => void = () => {};
let vista: Vista = 'menu', ses: Sesion | null = null, est: EstadDictado = vacias(), escuchando = false;

const barra = (izq: HTMLElement, centro: string): HTMLElement => el('div', { className: 'cbarra' }, izq, el('span', { className: 'ctitulo' }, centro));
const poner = (...hijos: HTMLElement[]): void => { const y = caja.scrollTop; caja.replaceChildren(...hijos); caja.scrollTop = y; };
const pct = (x: number | null): string => (x === null ? '' : Math.round(x * 100) + ' %');
const guardarEst = (): void => { guardar(KEY, est); };
const MODOS: ReadonlyArray<readonly [ModoElegido, string]> = [['M', 'Mayor'], ['m', 'Menor'], ['ambos', 'Ambos']];

// --- sonido ---
function sonar(pasosAudio: ReturnType<typeof pasos>): void {
  tocarPasos(pasosAudio).catch(() => {
    if (ses) { ses.aviso = 'No se pudo cargar el sonido. La primera vez necesita internet (o usa «Preparar sin internet»).'; const a = document.getElementById('dm-aviso'); if (a) a.textContent = ses.aviso; }
  });
}
function escuchar(): void { if (!ses) return; ses.escuchas++; sonar(pasos(midis(ses.mel))); const n = document.getElementById('dm-escuchas'); if (n) n.textContent = textoEscuchas(ses.escuchas); }
const textoEscuchas = (n: number): string => (n ? 'Escuchada ' + n + (n === 1 ? ' vez' : ' veces') : '');

// --- menú ---
function menu(conservar = false): void {
  vista = 'menu'; ses = null; parar();
  const y = conservar ? caja.scrollTop : 0, sug = sugerirNivel(est, est.pref.nivel), deb = debiles(est);
  const total = NIVELES.reduce((s, n) => s + (est.niv[String(n.id)]?.n ?? 0), 0);
  const cambiar = (c: Partial<EstadDictado['pref']>, foco: string): void => { Object.assign(est.pref, c); guardarEst(); menu(true); caja.querySelector<HTMLElement>(foco)?.focus({ preventScroll: true }); };
  poner(
    barra(el('button', { type: 'button', title: 'Volver a Practicar', onclick: () => { vista = 'fuera'; volverFn(); } }, '← Practicar'), 'Dictado melódico'),
    el('div', { className: 'ccuerpo', 'data-dictado': '1' },
      el('p', {}, 'Suena una melodía en un tono al azar y no te doy la tónica: la encuentras con el oído. Escribe el grado (1–7) de cada nota. Empieza en 1, 3 o 5 y casi siempre cierra en 1: ahí está tu pista.'),
      el('div', { className: 'parte' }, el('h3', {}, 'Nivel'),
        el('div', { className: 'tg', rol: 'group', 'aria-label': 'Nivel' }, ...NIVELES.map(n => el('button', {
          type: 'button', 'data-nivel': String(n.id), 'aria-pressed': String(est.pref.nivel === n.id), title: 'Melodías de ' + n.nombre,
          onclick: () => cambiar({ nivel: n.id }, `[data-nivel="${n.id}"]`)
        }, n.nombre, precision(est, n.id) === null ? null : el('small', { className: 'pr-pct' }, ' ' + pct(precision(est, n.id)))))),
        el('p', { className: 'a' }, 'El % es de melodías limpias: perfectas y sin usar la pista de la tónica.'),
        sug ? el('p', { className: 'pr-datos', id: 'dm-sugerencia' }, 'Llevas 8 o más limpias de las últimas 10: ',
          el('button', { type: 'button', id: 'dm-subir', onclick: () => cambiar({ nivel: sug }, `[data-nivel="${sug}"]`) }, 'probar ' + nivelDe(sug).nombre)) : null),
      el('div', { className: 'parte' }, el('h3', {}, 'Modo'),
        el('div', { className: 'tg', rol: 'group', 'aria-label': 'Modo' }, ...MODOS.map(([v, t]) => el('button', {
          type: 'button', 'data-modo': v, 'aria-pressed': String(est.pref.modo === v), onclick: () => cambiar({ modo: v }, `[data-modo="${v}"]`)
        }, t))),
        el('p', { className: 'a' }, 'En «Ambos» tampoco te digo si la melodía es mayor o menor: también se oye.')),
      el('div', { className: 'parte' }, el('h3', {}, 'Oír cada nota al pulsarla'),
        el('div', { className: 'tg', rol: 'group', 'aria-label': 'Oír cada nota al pulsarla' }, ...([[true, 'Sí'], [false, 'No']] as const).map(([v, t]) => el('button', {
          type: 'button', 'data-sonar': String(v), 'aria-pressed': String(est.pref.sonar === v), onclick: () => cambiar({ sonar: v }, `[data-sonar="${v}"]`)
        }, t))),
        el('p', { className: 'a' }, 'Con «Sí», al pulsar un grado suena esa nota en el mismo tono: puedes compararla con la melodía.')),
      deb.length ? el('div', { className: 'parte', id: 'dm-debiles' }, el('h3', {}, 'Lo que más fallas'),
        el('div', { className: 'chips' }, ...deb.map(d => el('span', { className: 'chip' }, el('b', {}, 'Grado ' + d.grado), el('i', { className: 'rom' }, pct(d.acierto) + ' · ' + d.intentos + ' notas'))))) : null,
      el('p', {}, el('button', { type: 'button', className: 'primario', id: 'dm-empezar', onclick: () => empezar(POR_TANDA) }, 'Empezar · ' + POR_TANDA + ' melodías')),
      total ? el('p', { className: 'a' }, total + (total === 1 ? ' melodía hecha en total.' : ' melodías hechas en total.')) : null));
  caja.scrollTop = y;
}

// --- sesión ---
const nuevaMelodia = (nivel: number): MelodiaDictado => generar(nivel, elegirModo(est.pref.modo));
function empezar(total: number): void {
  const nivel = est.pref.nivel;
  ses = { total, nivel, hechas: [], mel: nuevaMelodia(nivel), resp: [], visto: false, cal: null, pista: false, escuchas: 0, aviso: '' };
  vista = 'sesion'; pintar(); escuchar();
}
function siguiente(): void {
  if (!ses || !ses.visto) return;
  if (ses.hechas.length >= ses.total) { resultado(); return; }
  ses.mel = nuevaMelodia(ses.nivel); ses.resp = []; ses.visto = false; ses.cal = null; ses.pista = false; ses.escuchas = 0; ses.aviso = '';
  pintar(); escuchar();
}
function ingresar(g: number): void {
  if (!ses || ses.visto || ses.resp.length >= ses.mel.grados.length) return;
  ses.resp.push(g);
  if (est.pref.sonar) sonar(pasos(midis(ses.mel, [g]), 0).map(p => ({ ...p, dur: 0.8 })));
  pintar();
}
function borrar(): void { if (!ses || ses.visto || !ses.resp.length) return; ses.resp.pop(); pintar(); }
function pista(): void { if (!ses || ses.visto) return; ses.pista = true; sonar(pasoTonica(ses.mel)); pintar(); }
function comprobar(): void {
  if (!ses || ses.visto || ses.resp.length !== ses.mel.grados.length) return;
  const cal = calificar(ses.mel.grados, ses.resp);
  est = registrar(est, { nivel: ses.nivel, correcta: ses.mel.grados, dada: ses.resp, pista: ses.pista }); guardarEst(); contarHoy();
  ses.hechas.push({ perfecta: cal.perfecta, limpia: cal.perfecta && !ses.pista, aciertos: cal.aciertos, n: cal.ok.length, fallados: ses.mel.grados.filter((_, i) => !cal.ok[i]) });
  ses.visto = true; ses.cal = cal; parar();
  if (cal.perfecta) eco.ok(); else eco.mal();
  pintar();
  if (cal.perfecta) requestAnimationFrame(() => chispas(document.getElementById('dm-veredicto'), 18));
}

function pintar(): void {
  const s = ses; if (!s) return;
  const n = s.mel.grados.length, cal = s.cal, completa = s.resp.length === n;
  const celdas = s.mel.grados.map((g, i) => {
    const dado = s.resp[i], malo = !!cal && !cal.ok[i];
    const clase = 'dm-slot' + (cal ? (malo ? ' mal' : ' ok') : (i === s.resp.length ? ' act' : ''));
    return el('span', { className: 'dm-celda' },
      el('span', { className: clase, 'aria-label': `Nota ${i + 1}: ${dado === undefined ? 'vacía' : dado}${cal ? (malo ? ', era ' + g : ', bien') : ''}` }, dado === undefined ? '·' : String(dado)),
      el('small', { className: 'dm-corr' }, malo ? String(g) : ''));
  });
  const veredicto = cal
    ? (cal.perfecta ? (s.pista ? 'Perfecta (con la pista)' : '¡Perfecta!') : `${cal.aciertos} de ${n} bien`) + ' · estaba en ' + nombreTonica(s.mel)
    : '';
  const ultima = s.hechas.length >= s.total;
  const pad = el('div', { className: 'dm-pad sin-eco', rol: 'group', 'aria-label': 'Grados' }, ...[1, 2, 3, 4, 5, 6, 7].map(g =>
    el('button', { type: 'button', 'data-grado': String(g), 'aria-label': 'Grado ' + g, disabled: s.visto || completa, onclick: () => ingresar(g) }, String(g))));
  const acciones = s.visto
    ? el('div', { className: 'dm-acc' },
      el('button', { type: 'button', className: 'sin-eco', id: 'dm-oir-correcta', onclick: () => sonar(pasos(midis(s.mel))) }, '▶ La correcta'),
      el('button', { type: 'button', className: 'sin-eco', id: 'dm-oir-mia', onclick: () => sonar(pasos(midis(s.mel, s.resp))) }, '▶ La mía'),
      el('button', { type: 'button', id: 'dm-siguiente', className: 'primario', onclick: siguiente }, ultima ? 'Ver resultado' : 'Siguiente →'))
    : el('div', { className: 'dm-acc' },
      el('button', { type: 'button', className: 'sin-eco', id: 'dm-escuchar', onclick: escuchar }, '▶ Escuchar otra vez'),
      el('button', { type: 'button', className: 'sin-eco', id: 'dm-pista', 'aria-pressed': String(s.pista), title: 'Suena la tónica (la melodía ya no cuenta como limpia)', onclick: pista }, s.pista ? '♪ Tónica otra vez' : '♪ Pista: la tónica'),
      el('button', { type: 'button', id: 'dm-borrar', disabled: !s.resp.length, onclick: borrar }, '⌫ Borrar'),
      el('button', { type: 'button', id: 'dm-comprobar', className: 'primario', disabled: !completa, onclick: comprobar }, 'Comprobar'));
  poner(
    barra(el('button', { type: 'button', title: 'Salir del dictado', onclick: () => history.back() }, '← Salir'), 'Dictado melódico'),
    el('div', { className: 'ccuerpo', 'data-dictado': '1' },
      el('p', { className: 'dm-prog' }, `Melodía ${Math.min(s.hechas.length + (s.visto ? 0 : 1), s.total)} de ${s.total} · ${nivelDe(s.nivel).nombre}`),
      el('div', { className: 'dm-slots', rol: 'group', 'aria-label': 'Tu respuesta' }, ...celdas),
      veredicto ? el('p', { className: 'dm-veredicto', id: 'dm-veredicto', 'aria-live': 'polite' }, veredicto) : null,
      s.visto ? null : pad,
      acciones,
      el('p', { className: 'a', id: 'dm-escuchas', 'aria-live': 'polite' }, textoEscuchas(s.escuchas)),
      el('p', { className: 'a', id: 'dm-aviso', 'aria-live': 'polite' }, s.aviso),
      s.visto ? null : el('p', { className: 'a' }, 'Teclado: 1–7 para poner, ⌫ para borrar, Enter para comprobar, R para oírla otra vez.')));
}

// --- resultado ---
function resultado(): void {
  const s = ses; if (!s) return;
  vista = 'resultado'; parar();
  const perfectas = s.hechas.filter(h => h.perfecta).length, limpias = s.hechas.filter(h => h.limpia).length;
  const notas = s.hechas.reduce((x, h) => x + h.n, 0), bien = s.hechas.reduce((x, h) => x + h.aciertos, 0);
  const fallos = new Map<number, number>(); for (const h of s.hechas) for (const g of h.fallados) fallos.set(g, (fallos.get(g) ?? 0) + 1);
  const peores = [...fallos].sort((a, b) => b[1] - a[1] || a[0] - b[0]).slice(0, 3);
  const frac = s.hechas.length ? perfectas / s.hechas.length : 0, sug = sugerirNivel(est, s.nivel);
  eco.fin(frac);
  poner(
    barra(el('button', { type: 'button', title: 'Volver al dictado', onclick: () => menu() }, '← Dictado'), 'Resultado'),
    el('div', { className: 'ccuerpo', 'data-dictado': '1' },
      el('div', { className: 'parte', id: 'dm-resultado' },
        el('h3', {}, perfectas + ' de ' + s.hechas.length + (perfectas === 1 ? ' melodía perfecta' : ' melodías perfectas')),
        el('p', {}, bien + ' de ' + notas + ' notas bien (' + pct(notas ? bien / notas : 0) + '). Limpias, sin pista: ' + limpias + '.'),
        peores.length ? el('p', {}, 'Lo que más se te escapó: ', ...peores.map(([g, v], i) => el('b', {}, (i ? ', ' : '') + 'grado ' + g + (v > 1 ? ' (×' + v + ')' : '')))) : el('p', {}, 'Sin fallos en ninguna nota.'),
        sug ? el('p', { className: 'pr-datos' }, 'Ya dominas este nivel: ', el('button', { type: 'button', id: 'dm-subir', onclick: () => { est.pref.nivel = sug; guardarEst(); empezar(s.total); } }, 'probar ' + nivelDe(sug).nombre)) : null),
      el('p', {}, el('button', { type: 'button', className: 'primario', id: 'dm-otra', onclick: () => empezar(s.total) }, 'Otra tanda'), ' ',
        el('button', { type: 'button', id: 'dm-menu', onclick: () => menu() }, 'Menú'))));
  requestAnimationFrame(() => { if (frac >= 0.8) chispas(document.getElementById('dm-resultado'), 24); });
}

// --- teclado (solo mientras estás en una sesión) ---
function tecla(e: KeyboardEvent): void {
  if (vista !== 'sesion' || !ses || !caja.isConnected || e.ctrlKey || e.metaKey || e.altKey) return;
  const t = e.target;
  if (t instanceof HTMLElement && /^(INPUT|TEXTAREA|SELECT)$/.test(t.tagName)) return;
  if (e.key >= '1' && e.key <= '7') { e.preventDefault(); ingresar(Number(e.key)); }
  else if (e.key === 'Backspace') { e.preventDefault(); borrar(); }
  else if (e.key.toLowerCase() === 'r' && !ses.visto) { e.preventDefault(); escuchar(); }
  else if (e.key === 'Enter' && !(t instanceof HTMLButtonElement)) { e.preventDefault(); if (ses.visto) siguiente(); else comprobar(); }
}

export const dictado: ModuloPantalla = {
  abrir(cajaPracticar, volver) {
    caja = cajaPracticar; volverFn = volver;
    if (!escuchando) {
      escuchando = true;
      document.addEventListener('keydown', tecla);
      document.addEventListener('visibilitychange', () => { if (document.hidden) parar(); });
    }
    est = limpiar(leer<unknown>(KEY, null));
    menu(); caja.focus({ preventScroll: true });
  },
  atras() {
    parar();
    if (vista === 'sesion' || vista === 'resultado') { menu(); return true; }
    return false;
  }
};
