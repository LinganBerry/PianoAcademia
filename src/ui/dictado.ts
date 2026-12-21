// Dictado melódico (dentro de la capa de Practicar): suena una melodía compuesta con ritmo y armonía, te digo la tonalidad y la tocas
// en el piano de la pantalla (o en el tuyo y la marcas aquí). La música (componer, calificar, estadísticas) está en music/dictado.
import { contarHoy, guardar, leer } from '../core/almacenamiento.ts';
import { el } from '../core/dom.ts';
import {
  calificar, debiles, elegirModo, esTeclaNegra, generar, limpiar, midis, NIVELES, nivelDe, nombreCompleto, nombreNota, octavaDe, pasos, pasosConAcordes,
  pasoTonica, POR_TANDA, precision, registrar, sugerirNivel, textoTipo, tiposDe, vacias, ventana
} from '../music/dictado.ts';
import type { Calificacion, EstadDictado, MelodiaDictado, ModoElegido, ModuloPantalla, PasoAudio, TipoNota } from '../types';
import { eco } from './ecos.ts';
import { cortar as parar, despertarTone, frecuencia, tocarNotas, tocarPasos } from './piano.ts';
import { chispas } from './recompensa.ts';

const KEY = 'repertorio-dictado-v1';
type Vista = 'menu' | 'sesion' | 'resultado' | 'fuera';
interface Hecha { perfecta: boolean; aciertos: number; n: number; fallos: TipoNota[] }
interface Sesion { total: number; nivel: number; hechas: Hecha[]; mel: MelodiaDictado; resp: number[]; visto: boolean; cal: Calificacion | null; escuchas: number; aviso: string }

let caja: HTMLElement, volverFn: () => void = () => {};
let vista: Vista = 'menu', ses: Sesion | null = null, est: EstadDictado = vacias(), escuchando = false;

const barra = (izq: HTMLElement, centro: string): HTMLElement => el('div', { className: 'cbarra' }, izq, el('span', { className: 'ctitulo' }, centro));
const poner = (...hijos: HTMLElement[]): void => { const y = caja.scrollTop; caja.replaceChildren(...hijos); caja.scrollTop = y; };
const pct = (x: number | null): string => (x === null ? '' : Math.round(x * 100) + ' %');
const guardarEst = (): void => { guardar(KEY, est); };
const MODOS: ReadonlyArray<readonly [ModoElegido, string]> = [['M', 'Mayor'], ['m', 'Menor'], ['ambos', 'Ambos']];
const textoEscuchas = (n: number): string => (n ? 'Escuchada ' + n + (n === 1 ? ' vez' : ' veces') : '');
const avisarSinSonido = (): void => {
  if (!ses) return;
  ses.aviso = 'No se pudo cargar el sonido. La primera vez necesita internet (o usa «Preparar sin internet»).';
  const a = document.getElementById('dm-aviso'); if (a) a.textContent = ses.aviso;
};

// --- sonido ---
function sonar(p: PasoAudio[]): void { tocarPasos(p).catch(avisarSinSonido); }
function escuchar(): void {
  if (!ses) return;
  ses.escuchas++; sonar(pasos(ses.mel));
  const n = document.getElementById('dm-escuchas'); if (n) n.textContent = textoEscuchas(ses.escuchas);
}

// --- menú ---
function menu(conservar = false): void {
  vista = 'menu'; ses = null; parar();
  const y = conservar ? caja.scrollTop : 0, sug = sugerirNivel(est, est.pref.nivel), deb = debiles(est);
  const total = NIVELES.reduce((s, n) => s + (est.niv[String(n.id)]?.n ?? 0), 0);
  const cambiar = (c: Partial<EstadDictado['pref']>, foco: string): void => { Object.assign(est.pref, c); guardarEst(); menu(true); caja.querySelector<HTMLElement>(foco)?.focus({ preventScroll: true }); };
  poner(
    barra(el('button', { type: 'button', title: 'Volver a Practicar', onclick: () => { vista = 'fuera'; volverFn(); } }, '← Practicar'), 'Dictado melódico'),
    el('div', { className: 'ccuerpo', 'data-dictado': '1' },
      el('p', {}, 'Suena una melodía corta, con su ritmo. Te digo la tonalidad y la tocas en el piano de la pantalla (o en el tuyo, y luego la marcas aquí). Compruebas y la oyes con acordes.'),
      el('div', { className: 'parte' }, el('h3', {}, 'Nivel'),
        el('div', { className: 'tg', rol: 'group', 'aria-label': 'Nivel' }, ...NIVELES.map(n => el('button', {
          type: 'button', 'data-nivel': String(n.id), 'aria-pressed': String(est.pref.nivel === n.id), title: 'Melodías de ' + n.nombre,
          onclick: () => cambiar({ nivel: n.id }, `[data-nivel="${n.id}"]`)
        }, n.nombre, precision(est, n.id) === null ? null : el('small', { className: 'pr-pct' }, ' ' + pct(precision(est, n.id)))))),
        el('p', { className: 'a' }, 'El % es de melodías perfectas. A más notas, más saltos.'),
        sug ? el('p', { className: 'pr-datos', id: 'dm-sugerencia' }, 'Llevas 8 o más perfectas de las últimas 10: ',
          el('button', { type: 'button', id: 'dm-subir', onclick: () => cambiar({ nivel: sug }, `[data-nivel="${sug}"]`) }, 'probar ' + nivelDe(sug).nombre)) : null),
      el('div', { className: 'parte' }, el('h3', {}, 'Modo'),
        el('div', { className: 'tg', rol: 'group', 'aria-label': 'Modo' }, ...MODOS.map(([v, t]) => el('button', {
          type: 'button', 'data-modo': v, 'aria-pressed': String(est.pref.modo === v), onclick: () => cambiar({ modo: v }, `[data-modo="${v}"]`)
        }, t))),
        el('p', { className: 'a' }, 'La tonalidad cambia en cada melodía (las 12 de cada modo).')),
      deb.length ? el('div', { className: 'parte', id: 'dm-debiles' }, el('h3', {}, 'Lo que más fallas'),
        el('div', { className: 'chips' }, ...deb.map(d => el('span', { className: 'chip' }, el('b', {}, d.texto), el('i', { className: 'rom' }, pct(d.acierto) + ' · ' + d.intentos + ' notas'))))) : null,
      el('p', {}, el('button', { type: 'button', className: 'primario', id: 'dm-empezar', onclick: () => empezar(POR_TANDA) }, 'Empezar · ' + POR_TANDA + ' melodías')),
      total ? el('p', { className: 'a' }, total + (total === 1 ? ' melodía hecha en total.' : ' melodías hechas en total.')) : null));
  caja.scrollTop = y;
}

// --- sesión ---
const nuevaMelodia = (nivel: number): MelodiaDictado => generar(nivel, elegirModo(est.pref.modo));
function empezar(total: number): void {
  const nivel = est.pref.nivel;
  ses = { total, nivel, hechas: [], mel: nuevaMelodia(nivel), resp: [], visto: false, cal: null, escuchas: 0, aviso: '' };
  vista = 'sesion'; pintar(); escuchar();
}
function reiniciarMelodia(): void {
  if (!ses) return;
  ses.mel = nuevaMelodia(ses.nivel); ses.resp = []; ses.visto = false; ses.cal = null; ses.escuchas = 0; ses.aviso = '';
  pintar(); escuchar();
}
function siguiente(): void {
  if (!ses || !ses.visto) return;
  if (ses.hechas.length >= ses.total) { resultado(); return; }
  reiniciarMelodia();
}
/** Una tecla del piano: siempre suena (para comparar a oído); entra en la respuesta si aún falta alguna nota. */
function ingresar(x: number): void {
  if (!ses) return;
  void despertarTone().then(() => tocarNotas(frecuencia(x), 1.4, 0.85)).catch(avisarSinSonido);
  if (ses.visto || ses.resp.length >= ses.mel.notas.length) return;
  ses.resp.push(x); pintar();
}
function borrar(): void { if (!ses || ses.visto || !ses.resp.length) return; ses.resp.pop(); pintar(); }
function comprobar(): void {
  if (!ses || ses.visto || ses.resp.length !== ses.mel.notas.length) return;
  const correcta = midis(ses.mel), cal = calificar(correcta, ses.resp);
  est = registrar(est, { nivel: ses.nivel, correcta, dada: ses.resp }); guardarEst(); contarHoy();
  ses.hechas.push({ perfecta: cal.perfecta, aciertos: cal.aciertos, n: correcta.length, fallos: tiposDe(correcta).filter((_, i) => !cal.ok[i]) });
  ses.visto = true; ses.cal = cal; parar();
  if (cal.perfecta) eco.ok(); else eco.mal();
  pintar();
  if (cal.perfecta) requestAnimationFrame(() => chispas(document.getElementById('dm-veredicto'), 18));
}

/** El piano de la pantalla: dos octavas de Do a Do. La tónica lleva un punto; tras comprobar, las notas de la melodía llevan su número. */
function teclado(s: Sesion): HTMLElement {
  const m = s.mel, { inicio, fin } = ventana(m), blancas: number[] = [], negras: number[] = [], correcta = midis(m);
  for (let x = inicio; x <= fin; x++) (esTeclaNegra(x) ? negras : blancas).push(x);
  const w = 100 / blancas.length, bw = w * 0.62;
  const tecla = (x: number, negra: boolean, izq: number, ancho: number): HTMLElement => {
    let c = 'dm-tecla ' + (negra ? 'negra' : 'blanca');
    if (x % 12 === m.tonica % 12) c += ' tonica';
    if (s.visto) { if (correcta.includes(x)) c += ' meta'; else if (s.resp.includes(x)) c += ' mala'; }
    else if (s.resp[s.resp.length - 1] === x) c += ' ult';
    const num = s.visto ? correcta.flatMap((v, i) => (v === x ? [String(i + 1)] : [])).join('·') : '';
    const b = el('button', {
      type: 'button', className: c, 'data-midi': String(x), 'aria-label': nombreCompleto(m, x), style: `left:${izq}%;width:${ancho}%`,
      onpointerdown: (e: PointerEvent) => { if (e.pointerType === 'mouse' && e.button !== 0) return; e.preventDefault(); ingresar(x); },
      onclick: (e: MouseEvent) => { if (e.detail === 0) ingresar(x); }   // con teclado (Enter/Espacio); el toque ya entró por pointerdown
    }, num ? el('i', { className: 'dm-num' }, num) : null, negra ? null : el('span', { className: 'dm-nom' }, nombreNota(m, x) + (x % 12 === 0 ? String(octavaDe(x)) : '')));
    return b;
  };
  return el('div', { className: 'dm-teclado sin-eco', rol: 'group', 'aria-label': 'Piano' },
    ...blancas.map((x, i) => tecla(x, false, i * w, w)),
    ...negras.map(x => tecla(x, true, blancas.filter(b => b < x).length * w - bw / 2, bw)));
}

function pintar(): void {
  const s = ses; if (!s) return;
  const m = s.mel, n = m.notas.length, cal = s.cal, correcta = midis(m), completa = s.resp.length === n, ultima = s.hechas.length >= s.total;
  const celdas = correcta.map((x, i) => {
    const dado = s.resp[i], malo = !!cal && !cal.ok[i], oct = !!cal && !!cal.octava[i];
    const clase = 'dm-slot' + (cal ? (malo ? (oct ? ' oct' : ' mal') : ' ok') : (i === s.resp.length ? ' act' : ''));
    return el('span', { className: 'dm-celda' },
      el('span', { className: clase, 'aria-label': `Nota ${i + 1}: ${dado === undefined ? 'vacía' : nombreCompleto(m, dado)}${cal ? (malo ? ', era ' + nombreCompleto(m, x) : ', bien') : ''}` },
        dado === undefined ? '·' : [nombreNota(m, dado), el('sub', {}, String(octavaDe(dado)))]),
      el('small', { className: 'dm-corr' }, malo ? nombreCompleto(m, x) : ''));
  });
  const octavas = cal ? cal.octava.filter(Boolean).length : 0;
  const veredicto = cal ? (cal.perfecta ? '¡Perfecta!' : `${cal.aciertos} de ${n} bien`) + (octavas ? ` · ${octavas} ${octavas === 1 ? 'era la nota correcta pero en otra octava' : 'eran la nota correcta pero en otra octava'}` : '') : '';
  const acciones = s.visto
    ? el('div', { className: 'dm-acc' },
      el('button', { type: 'button', className: 'sin-eco', id: 'dm-oir-correcta', onclick: () => sonar(pasos(m)) }, '▶ La correcta'),
      el('button', { type: 'button', className: 'sin-eco', id: 'dm-oir-acordes', onclick: () => sonar(pasosConAcordes(m)) }, '▶ Con acordes'),
      el('button', { type: 'button', className: 'sin-eco', id: 'dm-oir-mia', onclick: () => sonar(pasos(m, s.resp)) }, '▶ La mía'),
      el('button', { type: 'button', id: 'dm-siguiente', className: 'primario', onclick: siguiente }, ultima ? 'Ver resultado' : 'Siguiente →'))
    : el('div', { className: 'dm-acc' },
      el('button', { type: 'button', className: 'sin-eco', id: 'dm-escuchar', onclick: escuchar }, '▶ Escuchar otra vez'),
      el('button', { type: 'button', className: 'sin-eco', id: 'dm-tonica', title: 'Suena la tónica', onclick: () => sonar(pasoTonica(m)) }, '♪ La tónica'),
      el('button', { type: 'button', id: 'dm-borrar', disabled: !s.resp.length, onclick: borrar }, '⌫ Borrar'),
      el('button', { type: 'button', id: 'dm-otra-mel', title: 'Cambia esta melodía por otra; no cuenta', onclick: reiniciarMelodia }, '↻ Otra'),
      el('button', { type: 'button', id: 'dm-comprobar', className: 'primario', disabled: !completa, onclick: comprobar }, 'Comprobar'));
  poner(
    barra(el('button', { type: 'button', title: 'Salir del dictado', onclick: () => history.back() }, '← Salir'), 'Dictado melódico'),
    el('div', { className: 'ccuerpo', 'data-dictado': '1' },
      el('p', { className: 'dm-prog' }, `Melodía ${Math.min(s.hechas.length + (s.visto ? 0 : 1), s.total)} de ${s.total} · ${nivelDe(s.nivel).nombre}`),
      el('p', { className: 'dm-tono', id: 'dm-tono' }, el('small', {}, 'Tonalidad'), el('strong', {}, m.tono)),
      el('div', { className: 'dm-slots', rol: 'group', 'aria-label': 'Tu respuesta' }, ...celdas),
      veredicto ? el('p', { className: 'dm-veredicto', id: 'dm-veredicto', 'aria-live': 'polite' }, veredicto) : null,
      teclado(s),
      acciones,
      el('p', { className: 'a', id: 'dm-escuchas', 'aria-live': 'polite' }, textoEscuchas(s.escuchas)),
      el('p', { className: 'a', id: 'dm-aviso', 'aria-live': 'polite' }, s.aviso),
      s.visto ? null : el('p', { className: 'a' }, 'El punto marca la tónica. Cada tecla suena al tocarla, para que compares. Teclado del ordenador: ⌫ borra, Enter comprueba, R la oye otra vez.')));
}

// --- resultado ---
function resultado(): void {
  const s = ses; if (!s) return;
  vista = 'resultado'; parar();
  const perfectas = s.hechas.filter(h => h.perfecta).length, notas = s.hechas.reduce((x, h) => x + h.n, 0), bien = s.hechas.reduce((x, h) => x + h.aciertos, 0);
  const fallos = new Map<TipoNota, number>(); for (const h of s.hechas) for (const t of h.fallos) fallos.set(t, (fallos.get(t) ?? 0) + 1);
  const peores = [...fallos].sort((a, b) => b[1] - a[1]).slice(0, 3), frac = s.hechas.length ? perfectas / s.hechas.length : 0, sug = sugerirNivel(est, s.nivel);
  eco.fin(frac);
  poner(
    barra(el('button', { type: 'button', title: 'Volver al dictado', onclick: () => menu() }, '← Dictado'), 'Resultado'),
    el('div', { className: 'ccuerpo', 'data-dictado': '1' },
      el('div', { className: 'parte', id: 'dm-resultado' },
        el('h3', {}, perfectas + ' de ' + s.hechas.length + (perfectas === 1 ? ' melodía perfecta' : ' melodías perfectas')),
        el('p', {}, bien + ' de ' + notas + ' notas bien (' + pct(notas ? bien / notas : 0) + ').'),
        peores.length ? el('p', {}, 'Lo que más se te escapó: ', ...peores.map(([t, v], i) => el('b', {}, (i ? ', ' : '') + textoTipo(t).toLowerCase() + (v > 1 ? ' (×' + v + ')' : '')))) : el('p', {}, 'Sin fallos en ninguna nota.'),
        sug ? el('p', { className: 'pr-datos' }, 'Ya dominas este nivel: ', el('button', { type: 'button', id: 'dm-subir', onclick: () => { est.pref.nivel = sug; guardarEst(); empezar(s.total); } }, 'probar ' + nivelDe(sug).nombre)) : null),
      el('p', {}, el('button', { type: 'button', className: 'primario', id: 'dm-otra', onclick: () => empezar(s.total) }, 'Otra tanda'), ' ',
        el('button', { type: 'button', id: 'dm-menu', onclick: () => menu() }, 'Menú'))));
  requestAnimationFrame(() => { if (frac >= 0.8) chispas(document.getElementById('dm-resultado'), 24); });
}

// --- teclado del ordenador (solo mientras estás en una sesión) ---
function tecla(e: KeyboardEvent): void {
  if (vista !== 'sesion' || !ses || !caja.isConnected || e.ctrlKey || e.metaKey || e.altKey) return;
  const t = e.target;
  if (t instanceof HTMLElement && /^(INPUT|TEXTAREA|SELECT)$/.test(t.tagName)) return;
  if (e.key === 'Backspace') { e.preventDefault(); borrar(); }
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
