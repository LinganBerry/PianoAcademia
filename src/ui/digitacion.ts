// Pantalla de Digitación (dentro de la capa de Practicar): teclado con los dedos de cada escala, aviso de cruces y reproducción.
// La lógica (dedos, escalas, reto) está en music/digitacion; aquí solo hay pantalla y sonido.
import { el } from '../core/dom.ts';
import { guardar, leer } from '../core/almacenamiento.ts';
import { aviso, camino, escala, esNegra, MODOS, nombre, NOMBRES, retoAzar } from '../music/digitacion.ts';
import type { Direccion, Mano, ModoEscala, ModuloDigitacion, NotaDedo, PrefDigitacion } from '../types';
import { cortar as pararAudio, tocarPasos } from './piano.ts';

const PREF = 'repertorio-digitacion-pref';
const PREF0: PrefDigitacion = { modo: 'mayor', pc: 0, mano: 'ambas', octavas: 1, dir: 'ida', bpm: 60 };
const MODOS_CLAVES = Object.keys(MODOS) as ModoEscala[];
const esModo = (m: unknown): m is ModoEscala => typeof m === 'string' && (MODOS_CLAVES as string[]).includes(m);
const esMapa = (v: unknown): v is Record<string, unknown> => typeof v === 'object' && v !== null && !Array.isArray(v);

let caja: HTMLElement, volverFn: () => void = () => {};
let pref: PrefDigitacion = { ...PREF0 }, paso = 0, reloj: ReturnType<typeof setTimeout> | null = null;
let reto: { oculto: boolean } | null = null;   // null o el reto al azar (con los dedos tapados mientras oculto)
let escuchando = false;

interface DosManos { d: NotaDedo[]; i: NotaDedo[] }
const tonos = (): DosManos => ({
  d: pref.mano !== 'i' ? escala(pref.modo, pref.pc, 'd', pref.octavas) : [],
  i: pref.mano !== 'd' ? escala(pref.modo, pref.pc, 'i', pref.octavas) : []
});
const largo = (): number => (pref.modo === 'cromatica' ? 12 * pref.octavas + 1 : pref.octavas === 2 ? 15 : 8);
const ruta = (): number[] => camino(largo(), pref.dir);

const NS = 'http://www.w3.org/2000/svg';
type Atrs = Record<string, string | number>;
const svg = (tag: string, atrs: Atrs, ...hijos: Array<SVGElement | string>): SVGElement => {
  const n = document.createElementNS(NS, tag);
  for (const [k, v] of Object.entries(atrs)) n.setAttribute(k, String(v));
  n.append(...hijos);
  return n;
};

/** Teclado SVG con el número de dedo sobre cada nota. Tiene el rango de las notas que se tocan. */
function teclado(notas: DosManos, activo: readonly NotaDedo[], sinDedos: boolean): SVGElement {
  const todas = [...notas.d, ...notas.i].map(x => x.midi);
  let ini = Math.min(...todas), fin = Math.max(...todas);
  while (esNegra(ini)) ini--;
  while (esNegra(fin)) fin++;
  const blancas: number[] = []; for (let m = ini; m <= fin; m++) if (!esNegra(m)) blancas.push(m);
  const W = 24, H = 150, ancho = blancas.length * W, X = new Map<number, number>();
  blancas.forEach((m, k) => X.set(m, k * W + W / 2));
  const negras: number[] = [];
  for (let m = ini; m <= fin; m++) {
    const a = X.get(m - 1), b = X.get(m + 1);
    if (esNegra(m) && a !== undefined && b !== undefined) { X.set(m, (a + b) / 2); negras.push(m); }
  }
  const x = (m: number): number => X.get(m) ?? 0;
  const dos = notas.d.length > 0 && notas.i.length > 0;
  const act = new Set(activo.map(a => a.midi));
  const hijos: SVGElement[] = [];
  for (const m of blancas) hijos.push(svg('rect', { class: 'dg-b' + (act.has(m) ? ' act' : ''), x: x(m) - W / 2 + .5, y: 0, width: W - 1, height: H, rx: 3 }));
  for (const m of negras) hijos.push(svg('rect', { class: 'dg-n' + (act.has(m) ? ' act' : ''), x: x(m) - 7.5, y: 0, width: 15, height: 92, rx: 2.5 }));
  const pon = (lista: readonly NotaDedo[], cls: string, yB: number, yN: number): void => {
    for (const { midi, dedo } of lista) {
      const y = esNegra(midi) ? yN : yB;
      hijos.push(svg('g', { class: cls + (act.has(midi) ? ' act' : '') }, svg('circle', { cx: x(midi), cy: y, r: 10 }), svg('text', { x: x(midi), y: y + 4.5, 'text-anchor': 'middle' }, String(dedo))));
    }
  };
  if (!sinDedos) { pon(notas.d, 'dg-d', dos ? 100 : 114, dos ? 36 : 68); pon(notas.i, 'dg-i', dos ? 128 : 114, dos ? 62 : 68); }
  for (const m of blancas) if (m % 12 === 0) hijos.push(svg('text', { class: 'dg-et', x: x(m), y: H + 14, 'text-anchor': 'middle' }, 'Do' + (Math.floor(m / 12) - 1)));
  return svg('svg', { class: 'dg-teclado', viewBox: `0 0 ${ancho} ${H + 18}`, role: 'img', 'aria-label': 'Teclado con los dedos de la escala' }, ...hijos);
}

function parar(): void { if (reloj) { clearTimeout(reloj); reloj = null; } pararAudio(); }
function sonarPaso(): void {
  const n = tonos(), idx = ruta()[paso] ?? 0, midis: number[] = [];
  const d = n.d[idx], i = n.i[idx];
  if (d) midis.push(d.midi);
  if (i) midis.push(i.midi);
  tocarPasos([{ midis, en: 0, dur: 1.1 }]).catch(() => {});
}
function reproducir(): void {
  if (reloj) { parar(); pintar(true); return; }
  paso = 0;
  const siguiente = (): void => {
    reloj = setTimeout(() => {
      if (paso >= ruta().length - 1) { reloj = null; pintar(true); return; }
      paso++; sonarPaso(); pintar(true); siguiente();
    }, 30000 / pref.bpm);
  };
  siguiente();                 // el reloj antes de dibujar: así el botón ya dice «Parar» al instante (antes tardaba medio segundo)
  sonarPaso(); pintar(true);   // y se pide el sonido antes que el dibujo
}
const ir = (d: number): void => { parar(); paso = Math.max(0, Math.min(ruta().length - 1, paso + d)); sonarPaso(); pintar(true); };
function cambiar(c: Partial<PrefDigitacion>): void {
  const sonaba = !!reloj; parar(); reto = null; Object.assign(pref, c);
  if (pref.octavas === 2 && pref.mano === 'ambas') pref.mano = 'd';
  paso = 0; guardar(PREF, pref); pintar(); if (sonaba) reproducir();
}
function nuevoReto(): void {
  parar();
  const r = retoAzar();
  Object.assign(pref, { modo: r.modo, pc: r.pc, mano: r.mano, octavas: 1 });
  reto = { oculto: true }; paso = 0; guardar(PREF, pref); pintar();
}

type Opcion<V> = readonly [valor: V, texto: string, desactivado?: boolean];
// parcial: mientras suena la escala solo se redibujan las piezas que cambian (teclado, dedos, aviso, mandos); así las filas de tonos y modos no se interrumpen al deslizarlas.
function pintar(parcial = false): void {
  const n = tonos(), r = ruta(), idx = r[Math.min(paso, r.length - 1)] ?? 0, hay = !!reloj;
  const activo = [n.d[idx], n.i[idx]].filter((x): x is NotaDedo => !!x);
  const previo = r[paso - 1] ?? 0;
  const avisos = ([['Derecha', n.d], ['Izquierda', n.i]] as const).filter(([, l]) => l.length)
    .map(([t, l]) => ({ t, txt: paso > 0 ? aviso(l[previo]?.dedo, l[idx]?.dedo) : '' })).filter(x => x.txt);
  const seg = <C extends 'mano' | 'octavas' | 'dir'>(campo: C, opciones: ReadonlyArray<Opcion<PrefDigitacion[C]>>, etiqueta: string): HTMLElement =>
    el('div', { className: 'tg', rol: 'group', 'aria-label': etiqueta }, ...opciones.map(([v, t, off]) =>
      el('button', { type: 'button', 'data-op': campo + ':' + v, 'aria-pressed': String(pref[campo] === v), disabled: !!off, onclick: () => cambiar({ [campo]: v }) }, t)));
  const filaDedos = (titulo: string, lista: readonly NotaDedo[], cls: string): HTMLElement | null => lista.length ? el('div', { className: 'dg-fila' }, el('span', { className: 'dg-tit ' + cls }, titulo),
    el('div', { className: 'dg-nums' }, ...lista.map((x, k) => el('span', { className: 'dg-num' + (k === idx ? ' ahora ' + cls : '') }, String(x.dedo))))) : null;
  const titulo = nombre(pref.modo, pref.pc) + ' ' + MODOS[pref.modo].nombre.toLowerCase();
  const oculto = !!(reto && reto.oculto), manoTxt = pref.mano === 'd' ? 'derecha' : pref.mano === 'i' ? 'izquierda' : 'ambas manos';
  const nota = pref.modo === 'cromatica' ? 'Pulgar en blancas, dedo 3 en negras; dos pulgares entre Mi–Fa y Si–Do.' : pref.octavas === 2 ? 'Con dos octavas se toca una mano a la vez.' : '';
  const tec = el('div', { className: 'dg-tec', id: 'dg-tec' }, teclado(n, activo, oculto));
  const caja2 = el('div', { className: 'ccuerpo dg', 'data-digitacion': '1' },
    el('div', { className: 'dg-cab' },
      el('div', { className: 'dg-tt' }, el('h2', {}, titulo), el('span', { className: 'a' }, oculto ? 'Reto: tócala y luego mira los dedos' : (pref.mano === 'ambas' ? 'Ambas manos' : 'Mano ' + manoTxt) + ' · 1 pulgar … 5 meñique')),
      el('button', { type: 'button', id: 'dg-reto-ir', className: 'dg-dado', 'aria-label': 'Reto al azar', title: 'Reto al azar', onclick: nuevoReto }, '🎲')),
    el('div', { className: 'dg-tonos', rol: 'group', 'aria-label': 'Tonalidad' }, ...NOMBRES[MODOS[pref.modo].familia].map((t, pc) =>
      el('button', { type: 'button', 'data-pc': String(pc), 'aria-pressed': String(pref.pc === pc), onclick: () => cambiar({ pc }) }, t))),
    el('div', { className: 'dg-tonos dg-modos', rol: 'group', 'aria-label': 'Tipo de escala' }, ...MODOS_CLAVES.map(k =>
      el('button', { type: 'button', 'data-modo': k, 'aria-pressed': String(pref.modo === k), onclick: () => cambiar({ modo: k }) }, MODOS[k].nombre.replace('Menor ', 'Men. ').replace('natural', 'nat.')))),
    el('div', { className: 'dg-doble' },
      seg<'mano'>('mano', [['d', 'Der.'], ['i', 'Izq.'], ['ambas', 'Ambas', pref.octavas === 2]], 'Mano'),
      seg<'octavas'>('octavas', [[1, '1 oct.'], [2, '2 oct.']], 'Octavas')),
    tec,
    oculto
      ? el('div', { className: 'dg-reto', id: 'dg-reto' }, el('button', { type: 'button', className: 'primario', id: 'dg-ver', onclick: () => { if (reto) reto.oculto = false; pintar(); } }, 'Ver los dedos'))
      : el('div', { className: 'dg-dedos' }, filaDedos('Der.', n.d, 'd'), filaDedos('Izq.', n.i, 'i')),
    el('div', { className: 'dg-aviso', 'aria-live': 'polite', id: 'dg-aviso' }, el('b', {}, 'Paso ' + (paso + 1) + '/' + r.length + (hay ? ' · sonando' : '')),
      avisos.length ? avisos.map(a => el('span', {}, ' ' + (n.d.length && n.i.length ? a.t + ': ' : '') + a.txt)) : (nota ? el('span', { className: 'a' }, ' ' + nota) : null)),
    el('div', { className: 'dg-dock' },
      el('div', { className: 'dg-mandos' },
        el('button', { type: 'button', id: 'dg-ant', 'aria-label': 'Nota anterior', disabled: paso === 0, onclick: () => ir(-1) }, '‹'),
        el('button', { type: 'button', className: 'primario sin-eco', id: 'dg-play', onclick: reproducir }, hay ? 'Parar' : 'Reproducir'),
        el('button', { type: 'button', id: 'dg-sig', 'aria-label': 'Nota siguiente', disabled: paso >= r.length - 1, onclick: () => ir(1) }, '›')),
      el('div', { className: 'dg-tempo' }, seg<'dir'>('dir', [['sube', '↑'], ['baja', '↓'], ['ida', '↕']], 'Dirección'),
        el('div', { className: 'paso', rol: 'group', 'aria-label': 'Tempo: 2 notas por pulso' },
          el('button', { type: 'button', id: 'dg-menos', 'aria-label': 'Más lento', onclick: () => cambiar({ bpm: Math.max(30, pref.bpm - 5) }) }, '−'),
          el('span', { className: 'dg-bpm', id: 'dg-bpm' }, String(pref.bpm)),
          el('button', { type: 'button', id: 'dg-mas', 'aria-label': 'Más rápido', onclick: () => cambiar({ bpm: Math.min(160, pref.bpm + 5) }) }, '+')))));
  const barra = el('div', { className: 'cbarra' }, el('button', { type: 'button', title: 'Volver a Practicar', onclick: () => { parar(); volverFn(); } }, '← Practicar'), el('span', { className: 'ctitulo visto' }, 'Digitación'));
  const actual = parcial ? caja.querySelector('[data-digitacion]') : null;
  if (actual) {
    for (const sel of ['.dg-tt', '#dg-tec', '.dg-dedos', '.dg-reto', '#dg-aviso', '.dg-mandos']) { const v = actual.querySelector(sel), nu = caja2.querySelector(sel); if (v && nu) v.replaceWith(nu); }
    return;
  }
  const y = caja.scrollTop;
  caja.replaceChildren(barra, caja2); caja.scrollTop = y;
}

export const digitacion: ModuloDigitacion = {
  abrir(cajaPracticar, volver, inicio) {
    caja = cajaPracticar; volverFn = volver; paso = 0; reloj = null; reto = null;
    if (!escuchando) { escuchando = true; document.addEventListener('visibilitychange', () => { if (document.hidden) parar(); }); }
    const g = leer<unknown>(PREF, {});
    pref = { ...PREF0, ...(esMapa(g) ? g : {}) };
    if (!esModo(pref.modo)) pref.modo = 'mayor';
    if (!Number.isInteger(pref.pc) || pref.pc < 0 || pref.pc > 11) pref.pc = 0;
    if (!(['d', 'i', 'ambas'] as Array<Mano | 'ambas'>).includes(pref.mano)) pref.mano = 'ambas';
    if (pref.octavas !== 2) pref.octavas = 1;
    if (pref.octavas === 2 && pref.mano === 'ambas') pref.mano = 'd';
    if (!(['sube', 'baja', 'ida'] as Direccion[]).includes(pref.dir)) pref.dir = 'ida';
    if (!Number.isInteger(pref.bpm) || pref.bpm < 30 || pref.bpm > 160) pref.bpm = 60;
    if (inicio && Number.isInteger(inicio.pc) && inicio.pc >= 0 && inicio.pc <= 11 && esModo(inicio.modo)) { pref.pc = inicio.pc; pref.modo = inicio.modo; paso = 0; guardar(PREF, pref); }
    pintar(); caja.focus({ preventScroll: true });
  },
  atras() { parar(); return false; }
};
