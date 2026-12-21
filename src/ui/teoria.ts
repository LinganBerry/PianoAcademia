/**
 * Pantalla "Teoría": escalas, modos, diccionario de acordes, tonalidades (armadura, relativos y funciones) y círculo de quintas.
 * La teoría la calcula la librería Tonal (https://github.com/tonaljs/tonal, licencia MIT), incluida tal cual en vendor/tonal.min.js.
 * Aquí solo se dibuja. El sonido vive en ./piano; los nombres, grados y alturas en music/teoria. Nada de esto toca el servidor.
 */
import { $, el, type Hijo, type Props } from '../core/dom.ts';
import {
  alteracion, alturas, armadura, bonitoNombre, CQ_C, CQ_MAYOR, CQ_MENOR, CQ_R, CQ_ROM, cqArmadura, cqPosicion, cqPunto, cqSector,
  grado, gradoBonito, limpiarSimbolo, MAS_ACORDES, MODOS, nombreIntervalo, OTRAS, partir, pesoAlt, romano, ROM, signo, TIPOS, TONICAS
} from '../music/teoria.ts';
import type { EstadoTeoria, ParOpcion, TonalCampo, TonalLib } from '../types';
import { cascada, guardarGrupos, vivirGrupos } from './movimiento.ts';
import { cancionUltima } from './cancion.ts';
import { cargarTonal, cargarTone, cortar, crearPiano, despertarTone, encolar, estadoPiano, frecuencia, parar, tocarNotas, toneCargado } from './piano.ts';

const SVG = 'http://www.w3.org/2000/svg';
const sv = (tag: string, attrs: Record<string, string | number> = {}, ...hijos: Array<Node | string>): SVGElement => {
  const n = document.createElementNS(SVG, tag);
  for (const [k, v] of Object.entries(attrs)) n.setAttribute(k, String(v));
  n.append(...hijos);
  return n;
};

/** Lo que cada pestaña entrega para dibujar. */
interface Resultado {
  titulo?: string;
  notas?: string[];
  raiz?: string;
  botones?: HTMLElement[];
  controles: Node[];
  detalles: Node[];
}

const est: EstadoTeoria = { tab: 'escalas', tonica: 'C', modo: 'ionian', otra: '', tipo: 'maj7', cual: 'mayor' };
let T: TonalLib | null = null;
let caja: HTMLElement;
let origenFoco: HTMLElement | null = null;
let cqMasAbierto = false;
let gen = 0;
let aplicadaId = '';                                         // última canción cuyo tono ya se aplicó (no se pisa lo que elijas después)
let deCancion: { titulo: string; tono: string; raiz: string } | null = null;
let tabDibujada = '';   // pestaña que está en pantalla ahora (para animar solo dentro de la misma)

const tonal = (): TonalLib => { if (!T) throw new Error('Tonal no está cargado'); return T; };
// Botón de la tónica elegida: si viene de otro lado con otro nombre (G# del círculo), se marca la del mismo tono.
const tonicaMarcada = (): string => { const N = tonal().Note; return TONICAS.find(t => N.chroma(t) === N.chroma(est.tonica)) ?? est.tonica; };

// --- teclado de 2 octavas: se marcan las notas (con su nombre bien escrito, F# o Gb) ---
function teclado(notas: readonly string[], raiz: string): SVGElement {
  const N = tonal().Note;
  const W = 24, H = 104, NEG = 64, BW = 16;
  const por = new Map<number, string>();
  notas.forEach(n => { const c = N.chroma(n); if (c !== undefined && !por.has(c)) por.set(c, n); });
  const cRaiz = N.chroma(raiz);
  const clase = (c: number, base: string): string => base + (por.has(c) ? ' on' : '') + (c === cRaiz ? ' raiz' : '');
  const blancas = [0, 2, 4, 5, 7, 9, 11], negras: ReadonlyArray<readonly [number, number]> = [[1, 0], [3, 1], [6, 3], [8, 4], [10, 5]];
  const svg = sv('svg', { viewBox: `0 0 ${W * 14} ${H}`, class: 'teclado', role: 'img', 'aria-label': 'Teclado con las notas ' + notas.join(' ') + '. Para oírlas usa los botones de sonido.' });
  const etiquetas: SVGElement[] = [];
  for (let o = 0; o < 2; o++) {
    blancas.forEach((c, i) => {
      const x = (o * 7 + i) * W;
      const r = sv('rect', { x, y: 0, width: W, height: H, class: clase(c, 'tk-b'), 'data-midi': 60 + o * 12 + c });
      if (por.has(c)) r.style.setProperty('--k', (x / W).toFixed(2));   // posición: las teclas encendidas se iluminan en ola, de izquierda a derecha
      svg.append(r);
      const n = por.get(c);
      if (n !== undefined) etiquetas.push(sv('text', { x: x + W / 2, y: H - 8, class: 'tk-t' }, n));
    });
  }
  for (let o = 0; o < 2; o++) {
    negras.forEach(([c, izq]) => {
      const x = (o * 7 + izq + 1) * W - BW / 2;
      const r = sv('rect', { x, y: 0, width: BW, height: NEG, class: clase(c, 'tk-n'), 'data-midi': 60 + o * 12 + c });
      if (por.has(c)) r.style.setProperty('--k', ((x + BW / 2) / W).toFixed(2));
      svg.append(r);
      const n = por.get(c);
      if (n !== undefined) etiquetas.push(sv('text', { x: x + BW / 2, y: NEG - 8, class: 'tk-t' }, n));
    });
  }
  svg.append(...etiquetas);
  svg.addEventListener('pointerdown', e => {
    const m = Number(e.target instanceof Element ? e.target.getAttribute('data-midi') : null);
    if (m) { e.preventDefault(); tocarTecla(m); }
  });
  return svg;
}

// --- sonido de la pantalla ---
// Ilumina un momento la tecla (si el sonido sale de las 2 octavas dibujadas, usa la misma nota en ellas).
function pulsar(m: number, ms: number): void {
  const k = 60 + (((m - 60) % 24) + 24) % 24;
  document.querySelectorAll(`#teoria .teclado [data-midi="${k}"]`).forEach(r => { r.classList.add('pulsa'); onda(r); setTimeout(() => r.classList.remove('pulsa'), ms); });
}
// Un aro fino que se abre desde la parte baja de la tecla y se apaga (el golpe del martillo). Con "reducir movimiento" no sale.
function onda(r: Element): void {
  const svg = r.closest('svg');
  if (!svg || matchMedia('(prefers-reduced-motion: reduce)').matches || document.documentElement.classList.contains('ligero')) return;
  const x = Number(r.getAttribute('x')), w = Number(r.getAttribute('width')), h = Number(r.getAttribute('height'));
  const marcada = r.classList.contains('on') || r.classList.contains('raiz');
  const c = sv('circle', { cx: x + w / 2, cy: h - (r.classList.contains('tk-n') ? 10 : 15), r: 8, class: 'tk-onda' + (marcada ? ' clara' : '') });
  svg.append(c);
  setTimeout(() => c.remove(), 650);
}
const precargar = (): void => { void cargarTone().then(crearPiano).catch(() => { /* sin sonido */ }); };
// Tocar una tecla del teclado dibujado: suena con el piano y se ilumina al instante.
function tocarTecla(m: number): void {
  pulsar(m, 280);
  const Tone = toneCargado();
  if (!Tone) { precargar(); return; }
  void despertarTone().then(() => tocarNotas(frecuencia(m), 1.8));
}
function escuchar(midis: number[], junto: boolean): void {
  const Tone = toneCargado();
  if (!Tone) { precargar(); return; }   // aún cargando: se precarga al abrir Teoría
  void despertarTone().then(() => {
    parar();
    if (junto) { tocarNotas(midis.map(frecuencia), 2.2); midis.forEach(m => pulsar(m, 700)); }
    else {
      midis.forEach((m, i) => encolar(i * 420, () => { tocarNotas(frecuencia(m), 0.6); pulsar(m, 380); }));
      encolar(midis.length * 420 + 60, () => midis.forEach(m => pulsar(m, 520)));   // al final se encienden todas juntas: cierre visual
    }
  });
}
function escucharAcordes(lista: number[][]): void {
  const Tone = toneCargado();
  if (!Tone) { precargar(); return; }
  void despertarTone().then(() => {
    parar();
    lista.forEach((midis, i) => encolar(i * 1000, () => { tocarNotas(midis.map(frecuencia), 1.5); midis.forEach(m => pulsar(m, 850)); }));
  });
}
const sonarAcordes = (etiqueta: string, lista: number[][]): HTMLButtonElement => el('button', { type: 'button', onclick: () => escucharAcordes(lista) }, etiqueta);
const sonar = (etiqueta: string, midis: number[], junto: boolean): HTMLButtonElement => el('button', { type: 'button', onclick: () => escuchar(midis, junto) }, etiqueta);
const alt = (notas: readonly string[], cerrar: boolean): number[] => alturas(tonal().Note, notas, cerrar);

// --- piezas de interfaz ---
function grupo(opciones: readonly ParOpcion[], activo: string, alElegir: (v: string) => void, etiqueta?: string, clase = ''): HTMLDivElement {
  const p: Props<'div'> = { className: clase ? 'tg ' + clase : 'tg' };
  if (etiqueta) { p.rol = 'group'; p['aria-label'] = etiqueta; }
  return el('div', p, ...opciones.map(([v, texto]) => el('button', { type: 'button', 'aria-pressed': String(v === activo), onclick: () => alElegir(v) }, texto)));
}
function selector(etiqueta: string, opciones: readonly ParOpcion[], valor: string, alElegir: (v: string) => void, clase = ''): HTMLSelectElement {
  const hay = opciones.some(([v]) => v === valor);   // si el valor actual no está en la lista, que no quede en blanco
  const s = el('select', { className: clase, 'aria-label': etiqueta, onchange: () => alElegir(s.value) },
    ...(hay ? [] : [el('option', { value: '', disabled: true }, etiqueta + '…')]),
    ...opciones.map(([v, t]) => el('option', { value: v }, t)));
  s.value = hay ? valor : '';
  return s;
}
const fichas = (notas: readonly string[], grados: readonly string[]): HTMLDivElement =>
  el('div', { className: 'chips' }, ...notas.map((n, i) => el('span', { className: 'chip' }, el('b', {}, n), el('i', { className: 'rom' }, grados[i]))));
const nota = (txt: string): HTMLParagraphElement => el('p', { className: 'a' }, txt);

// --- Escalas y modos ---
function escalas(): Resultado {
  const { Scale, Mode, Chord, Note } = tonal();
  const otraES = OTRAS.find(o => o[0] === est.otra);
  if (!otraES) est.otra = '';
  const nombre = est.otra || est.modo;
  // Si el otro nombre del mismo tono deja la escala con menos alteraciones (G♯ eólico en vez de A♭ eólico), se usa ese.
  let tonica = est.tonica, sc = Scale.get(`${tonica} ${nombre}`);
  const otro = Note.enharmonic(est.tonica), sc2 = otro && otro !== est.tonica ? Scale.get(`${otro} ${nombre}`) : null;
  const cambio = !!sc2 && !sc2.empty && !sc.empty && pesoAlt(sc2.notes) < pesoAlt(sc.notes);
  if (cambio && sc2) { tonica = otro; sc = sc2; }
  const modoES = MODOS.find(m => m[0] === est.modo);
  const titulo = otraES && est.otra ? `${tonica} ${otraES[1].toLowerCase()}` : `${tonica} ${(modoES?.[1] ?? '').toLowerCase()}`;
  const controles: Node[] = [
    grupo(TONICAS.map((t): ParOpcion => [t, t]), tonicaMarcada(), v => { est.tonica = v; void dibujar(); }, 'Tónica', 'teo-tonicas'),
    el('div', { className: 'teo-doble' },   // modos y otras escalas en una sola fila deslizable
      grupo(MODOS.map((m): ParOpcion => [m[0], m[1]]), est.otra ? '' : est.modo, v => { est.modo = v; est.otra = ''; void dibujar(); }, 'Modo'),
      grupo(OTRAS, est.otra, v => { est.otra = v; void dibujar(); }, 'Otras escalas'))
  ];
  if (sc.empty) return { controles, detalles: [el('p', { className: 'vacio' }, 'No se pudo calcular esa escala.')] };
  const grados = sc.intervals.map(grado), detalles: Node[] = [];
  if (cambio) detalles.push(nota('Se escribe ' + bonitoNombre(tonica) + ' y no ' + bonitoNombre(est.tonica) + ' porque así la escala lleva menos alteraciones.'));
  if (!est.otra && modoES?.[2]) detalles.push(nota('Es la escala ' + modoES[2] + '.'));
  detalles.push(fichas(sc.notes, grados));   // los grados ya salen bajo cada nota: no se repiten en una línea de "Fórmula"
  if (sc.intervals.length === 7) {
    const dif = grados.filter(g => /^[♭♯]/.test(g));
    if (dif.length || est.otra || !(modoES && modoES[2] === 'mayor')) detalles.push(nota(dif.length ? 'Diferencia con la mayor: ' + dif.join(' · ') : 'Es igual a la escala mayor.'));   // en Jónico ya se dijo arriba
  }
  if (!est.otra) {
    const tri = Mode.triads(est.modo, tonica).map(limpiarSimbolo);
    const sep = Mode.seventhChords(est.modo, tonica).map(limpiarSimbolo);
    const rom = tri.map((s, i) => {
      const q = Chord.get(s).quality, base = ROM[i] ?? '', p = partir(sc.intervals[i] ?? '');
      const menor = q === 'Minor' || q === 'Diminished';
      return (p ? signo(alteracion(p)) : '') + (menor ? base.toLowerCase() : base) + (q === 'Diminished' ? '°' : q === 'Augmented' ? '+' : '');
    });
    detalles.push(el('div', { className: 'parte' }, el('h3', { title: 'Números romanos respecto a la escala mayor de la misma tónica (♭ y ♯ = grados alterados)' }, 'Tríadas del modo'), fichas(tri, rom), el('h3', {}, 'Séptimas del modo'), fichas(sep, rom)));
  }
  return { titulo, notas: sc.notes, raiz: sc.notes[0] ?? tonica, botones: [sonar('▶ Escala', alt(sc.notes, true), false)], controles, detalles };
}

// --- Cómo se usa: los acordes que más cuesta entender (disminuido, aumentado, séptima disminuida, semidisminuido) ---
interface Uso { texto: string[]; ejemplo: string[]; nombre: string }
function usoDeAcorde(tipo: string): Uso | null {
  const { Note } = tonal(), X = est.tonica;
  const base = Note.chroma(X) ?? 0;
  const tono = (semitonos: number): string => { const c = (((base + semitonos) % 12) + 12) % 12; return TONICAS.find(t => Note.chroma(t) === c) ?? X; };
  const mas1 = tono(1);
  switch (tipo) {
    case 'dim': return {
      nombre: X + 'dim → ' + mas1,
      texto: ['Dos terceras menores seguidas: suena tenso e inestable y pide resolver.',
        'Aparece como vii° en mayor (B° en Do mayor) y como ii° en menor.',
        'Lo típico: sube medio tono. ' + X + 'dim → ' + mas1 + '.'],
      ejemplo: [X + 'dim', mas1]
    };
    case 'aug': return {
      nombre: X + ' → ' + X + 'aug → ' + X + '6',
      texto: ['Dos terceras mayores seguidas: suena suspendido, sin una dirección clara.',
        'Se usa como puente: la 5ª sube medio tono y resuelve. ' + X + ' → ' + X + 'aug → ' + X + '6 (o → ' + tono(5) + ').',
        'En menor armónica aparece como III+.'],
      ejemplo: [X, X + 'aug', X + '6']
    };
    case 'dim7': return {
      nombre: X + 'dim7 → ' + mas1,
      texto: ['Tres terceras menores: es simétrico. ' + [0, 3, 6, 9].map(n => tono(n) + '°7').join(' = ') + ' tienen las mismas notas (solo cambia el bajo).',
        'Suena como un dominante sin su fundamental: ' + X + 'dim7 ≈ ' + tono(8) + '7b9 sin la nota ' + tono(8) + '.',
        'Como acorde de paso, sube medio tono: ' + X + 'dim7 → ' + mas1 + '.'],
      ejemplo: [X + 'dim7', mas1]
    };
    case 'm7b5': return {
      nombre: X + 'm7b5 → ' + tono(5) + '7 → ' + tono(10) + 'm',
      texto: ['Tríada disminuida con 7ª menor. Es el ii de una tonalidad menor.',
        'Ii–V–i menor: ' + X + 'm7b5 → ' + tono(5) + '7 → ' + tono(10) + 'm.',
        'En mayor aparece como vii (Bm7b5 en Do mayor).'],
      ejemplo: [X + 'm7b5', tono(5) + '7', tono(10) + 'm']
    };
    default: return null;
  }
}

// --- Diccionario de acordes ---
function acordes(): Resultado {
  const { Chord, ChordType } = tonal();
  const todos = MAS_ACORDES.map(alias => ({ alias, c: ChordType.get(alias) }));
  const ch = Chord.getChord(est.tipo, est.tonica);
  const curado = TIPOS.find(t => t[0] === est.tipo);
  // Todo lo que eliges va junto y arriba (tónica, tipo y "más acordes"): las inversiones quedan a la vista sin bajar.
  const controles: Node[] = [
    grupo(TONICAS.map((t): ParOpcion => [t, t]), tonicaMarcada(), v => { est.tonica = v; void dibujar(); }, 'Tónica', 'teo-tonicas'),
    grupo(TIPOS.map((t): ParOpcion => [t[0], t[1]]), est.tipo, v => { est.tipo = v; void dibujar(); }, 'Tipo'),
    selector('Más acordes', todos.map(({ alias, c }): ParOpcion => [alias, est.tonica + alias + (c.name ? ' — ' + c.name : '')]), est.tipo, v => { est.tipo = v; void dibujar(); }, 'teo-mas')
  ];
  if (ch.empty) return { controles, detalles: [el('p', { className: 'vacio' }, 'No se pudo calcular ese acorde.')] };
  const sim = est.tonica + est.tipo, grados = ch.intervals.map(grado), detalles: Node[] = [];
  // Inversiones: las mismas notas con otra nota en el bajo (C/E, C/G...). Cada tarjeta se toca para oírla.
  if (ch.notes.length >= 3) {
    const ORDEN = ['Fundamental', '1.ª inversión', '2.ª inversión', '3.ª inversión'];
    detalles.push(el('div', { className: 'parte' }, el('h3', {}, 'Inversiones ', el('small', {}, '· toca para escuchar')), el('div', { className: 'teo-invs' }, ...ch.notes.map((_, i) => {
      const rot = [...ch.notes.slice(i), ...ch.notes.slice(0, i)], gr = [...grados.slice(i), ...grados.slice(0, i)], nom = i ? sim + '/' + rot[0] : sim;
      const orden = ORDEN[i] ?? (i + '.ª inversión');
      return el('button', { type: 'button', className: 'teo-inv', 'data-inv': String(i), 'aria-label': orden + ', ' + nom + '. Escuchar', onclick: () => escuchar(alt(rot, false), true) },
        el('span', { className: 'teo-inv-n' }, orden),
        el('b', { className: 'teo-inv-s' }, nom),
        el('span', { className: 'teo-inv-notas' }, ...rot.map((n, k) => el('span', { className: 'teo-inv-nota' + (k === 0 ? ' bajo' : '') }, n, el('i', {}, gr[k])))));
    }))));
  }
  detalles.push(nota(curado ? curado[1] : (ch.name || ch.aliases.join(' · '))));
  const uso = usoDeAcorde(est.tipo);
  if (uso) detalles.push(el('div', { className: 'parte teo-uso' }, el('h3', {}, 'Cómo se usa'), ...uso.texto.map(t => nota(t)),
    el('div', { className: 'tbot' }, sonarAcordes('▶ ' + uso.nombre, uso.ejemplo.map(a => alt(tonal().Chord.get(a).notes, false))))));
  const otros = ch.aliases.filter(a => a !== est.tipo).map(a => est.tonica + a);
  if (otros.length) detalles.push(nota('También se escribe: ' + otros.slice(0, 6).join(', ')));
  detalles.push(fichas(ch.notes, grados), nota('Intervalos: ' + ch.intervals.map(nombreIntervalo).join(', ')));
  const a = alt(ch.notes, false);
  return { titulo: sim, notas: ch.notes, raiz: ch.notes[0] ?? est.tonica, botones: [sonar('▶ Acorde', a, true), sonar('▶ Arpegio', a, false)], controles, detalles };
}

// --- Tonalidades: armadura, relativos, acordes del campo armónico y sus funciones ---
function tonalidades(): Resultado {
  const { Key, Chord, Note } = tonal(), menor = est.cual === 'menor';
  const controles: Node[] = [
    el('p', { className: 'a' }, 'Tónica'),
    grupo(TONICAS.map((t): ParOpcion => [t, t]), tonicaMarcada(), v => { est.tonica = v; void dibujar(); }),
    el('p', { className: 'a' }, 'Tonalidad'),
    grupo([['mayor', 'Mayor'], ['menor', 'Menor']], est.cual, v => { est.cual = v === 'menor' ? 'menor' : 'mayor'; void dibujar(); })
  ];
  const km = menor ? Key.minorKey(est.tonica) : null, kM = menor ? null : Key.majorKey(est.tonica);
  const c: TonalCampo | undefined = km ? km.natural : kM ?? undefined;
  if (!c || !c.scale || !c.scale.length) return { controles, detalles: [el('p', { className: 'vacio' }, 'No se pudo calcular esa tonalidad.')] };
  const relativa = km ? km.relativeMajor : (kM?.minorRelative ?? '');
  const relativaTxt = menor ? relativa + ' mayor' : relativa + 'm';
  const alteraciones = km ? Key.majorKey(relativa).alteration : (kM?.alteration ?? 0);
  const dom = Note.transpose(est.tonica, '5P');
  const detalles: Node[] = [
    nota(armadura(alteraciones) + ' · Relativa: ' + relativaTxt)
  ];
  const tri = c.triads;
  detalles.push(el('div', { className: 'parte' }, el('h3', {}, 'Acordes'),
    el('div', { className: 'chips' }, ...tri.map((a, i) => el('span', { className: 'chip' }, el('b', {}, a), el('i', { className: 'rom' }, romano(c.grades[i] ?? '', Chord.get(a).quality)), el('span', { className: 'fn' }, c.chordsHarmonicFunction[i]))))));
  // Lo menos usado va plegado en "Más" (y recuerda si lo dejaste abierto).
  const sec = (c.secondaryDominants ?? []).map((d, i) => d && i !== 0 ? d + ' → ' + tri[i] : '').filter(Boolean);
  const mas: Node[] = [el('div', { className: 'parte' }, el('h3', {}, 'Notas de la escala'), fichas(c.scale, c.grades.map(gradoBonito))), nota('T = reposo · SD = se aleja · D = pide resolver. El acorde disminuido (' + (menor ? 'ii°' : 'vii°') + ') no entra en el círculo.')];
  if (sec.length) mas.push(el('div', { className: 'parte' }, el('h3', {}, 'Dominantes secundarios'), el('div', { className: 'chips' }, ...sec.map(t => el('span', { className: 'chip' }, el('b', {}, t))))));
  if (km) mas.push(el('div', { className: 'parte' }, el('h3', {}, 'Otras formas de la escala menor'),
    nota('Armónica: ' + km.harmonic.scale.join(' ')), nota('Melódica (subiendo): ' + km.melodic.scale.join(' '))));
  const det = el('details', { className: 'cq-mas', open: cqMasAbierto }, el('summary', {}, 'Más'), ...mas);
  det.addEventListener('toggle', () => { cqMasAbierto = det.open; });
  detalles.push(det);
  const acorde = (a: string): number[] => alt(Chord.get(a).notes, false);
  const [t0 = '', t3 = '', t4 = ''] = [tri[0], tri[3], tri[4]];
  const cad = menor ? [t0, t3, dom, t0] : [t0, t3, t4, t0];
  const botones = [sonar('▶ Escala', alt(c.scale, true), false), sonarAcordes(menor ? '▶ i–iv–V–i' : '▶ I–IV–V–I', cad.map(acorde))];
  return { titulo: est.tonica + ' ' + est.cual, notas: c.scale, raiz: c.scale[0] ?? est.tonica, botones, controles, detalles };
}

// --- Círculo de quintas: toca una tonalidad y ves su armadura, sus 6 acordes (con número romano) y todo lo de la tonalidad ---
// Anillo de afuera: tonalidades mayores. Anillo de adentro: sus relativas menores (misma armadura). Cada paso a la derecha sube una quinta.
// Los 6 acordes de una tonalidad quedan juntos: la tónica y sus dos vecinas, en los dos anillos (el séptimo, el disminuido, no entra).
function circuloSvg(pos: number, menor: boolean): SVGElement {
  const { Note, Key } = tonal();
  const svg = sv('svg', { viewBox: '0 0 320 320', class: 'cq', role: 'group', 'aria-label': 'Círculo de quintas. Toca una tonalidad.' });
  const sectores = (anillo: string, rFuera: number, rDentro: number, rTexto: number, esMenor: boolean, lista: readonly ParOpcion[]): void => lista.forEach(([valor, rotulo], i) => {
    const sel = i === pos && esMenor === menor, d = (i - pos + 12) % 12;
    const fila = CQ_ROM[menor ? 'm' : 'M'][esMenor ? 'm' : 'M'], rom = d === 11 ? fila[0] : d === 0 ? fila[1] : d === 1 ? fila[2] : null;
    const vecina = !!rom && !sel;
    const nombre = (esMenor ? rotulo.slice(0, -1) : rotulo).replace('♯', ' sostenido').replace('♭', ' bemol') + (esMenor ? ' menor' : ' mayor');
    const elegir = (): void => { est.tonica = valor; est.cual = esMenor ? 'menor' : 'mayor'; void dibujar(); };
    const [tx, ty] = cqPunto(rTexto, i * 30 - 90);
    const g = sv('g', { class: 'cq-s ' + anillo + (sel ? ' sel' : '') + (vecina ? ' vec' : ''), role: 'button', tabindex: '0', 'aria-pressed': String(sel), 'aria-label': nombre },
      sv('path', { d: cqSector(i, rFuera, rDentro) }), sv('text', { x: tx, y: rom ? Number(ty) - (esMenor ? 5 : 6) : ty }, rotulo));
    if (!esMenor) {                                           // franja fina con el color de ese tono (el mismo de las pastillas)
      const arco = sv('path', { d: cqSector(i, rFuera - 1, rFuera - 8), class: 'cq-arco' });
      arco.style.setProperty('--h', String((Note.chroma(valor) ?? 0) * 30)); g.append(arco);
    }
    if (rom) g.append(sv('text', { x: tx, y: Number(ty) + (esMenor ? 10 : 12), class: 'cq-r' }, rom));   // número romano, debajo del nombre
    g.addEventListener('click', elegir);
    g.addEventListener('keydown', e => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); elegir(); } });
    svg.append(g);
  });
  sectores('cq-M', CQ_R[0], CQ_R[1], 128, false, CQ_MAYOR);
  sectores('cq-m', CQ_R[1], CQ_R[2], 84, true, CQ_MENOR);
  const mayor = CQ_MAYOR[pos]?.[0] ?? 'C', alteraciones = Key.majorKey(mayor).alteration;
  const nombre = (menor ? CQ_MENOR[pos]?.[1] : CQ_MAYOR[pos]?.[1]) ?? '';
  const centro = sv('circle', { cx: CQ_C, cy: CQ_C, r: CQ_R[2] - 3, class: 'cq-centro' });
  centro.style.setProperty('--h', String((Note.chroma(menor ? (CQ_MENOR[pos]?.[0] ?? mayor) : mayor) ?? 0) * 30));       // el aro del centro lleva el color de la tonalidad
  svg.append(centro, sv('text', { x: CQ_C, y: 140, class: 'cq-c' }, nombre), sv('text', { x: CQ_C, y: 168, class: 'cq-c2' }, cqArmadura(alteraciones)), sv('text', { x: CQ_C, y: 192, class: 'cq-c3' }, 'armadura'));
  return svg;
}
function circulo(): Resultado {
  const menor = est.cual === 'menor', pos = cqPosicion(tonal().Note.chroma(est.tonica) ?? 0, menor);
  const t = tonalidades();   // mismos datos que la pestaña Tonalidades: armadura, relativa, acordes, dominantes y sonido
  t.controles = [circuloSvg(pos, menor), el('p', { className: 'a cq-leyenda' }, 'Toca una tonalidad · se iluminan sus 6 acordes')];
  return t;
}

// --- pantalla ---
async function dibujar(): Promise<void> {
  cortar();
  const mi = ++gen, cu0 = caja.querySelector<HTMLElement>('.ccuerpo'), y = caja.scrollTop, yCuerpo = cu0 ? cu0.scrollTop : 0;   // el que se desliza es .ccuerpo
  guardarGrupos(caja, tabDibujada);
  const enfocables = (): HTMLElement[] => [...caja.querySelectorAll<HTMLElement>('button, select, a, [tabindex="0"]')];
  const idxFoco = document.activeElement instanceof HTMLSelectElement ? -1 : enfocables().indexOf(document.activeElement as HTMLElement);   // en un <select> no se devuelve el foco: en el iPhone volvería a abrir la lista
  const barra = el('div', { className: 'cbarra' },
    el('button', { type: 'button', title: 'Volver (Esc)', onclick: () => history.back() }, '← Volver'),
    el('span', { className: 'ctitulo' }, 'Teoría'));
  let panel: HTMLElement | null = null, cuerpo: Hijo[];
  try {
    T = await cargarTonal();
    if (mi !== gen) return;                      // se pidió otro dibujo mientras cargaba: gana el último
    const r = est.tab === 'escalas' ? escalas() : est.tab === 'acordes' ? acordes() : circulo();
    // Arriba (fijo): título, botones de sonido y teclado. Abajo: lo que eliges y los detalles.
    if (r.notas && r.titulo !== undefined && r.botones && r.raiz !== undefined) panel = el('div', { className: 'tpanel' },
      el('div', { className: 'tfila' }, el('h2', {}, r.titulo), el('div', { className: 'tbot' }, ...r.botones, el('button', { type: 'button', 'aria-label': 'Parar', onclick: cortar }, '■'))),
      teclado(r.notas, r.raiz),
      el('p', { className: 'a estado-piano' }, estadoPiano()));
    const N = tonal().Note, nota0 = deCancion && N.chroma(deCancion.raiz) === N.chroma(est.tonica)
      ? el('p', { className: 'a' }, 'En el tono de «' + deCancion.titulo + '» (' + deCancion.tono + ').') : null;   // desaparece si cambias de tónica
    cuerpo = [
      ...(nota0 ? [nota0] : []),
      grupo([['escalas', 'Escalas'], ['acordes', 'Acordes'], ['circulo', 'Círculo']], est.tab, v => { est.tab = v === 'acordes' || v === 'circulo' ? v : 'escalas'; void dibujar(); }, 'Sección', 'teo-tabs'),
      ...(est.tab === 'circulo' ? r.controles : [el('div', { className: 'teo-sel' }, ...r.controles)]),   // tónica y tipo juntos en una tarjeta
      ...r.detalles,
      el('p', { className: 'a' }, 'Piano: Salamander Grand Piano de Alexander Holm, ', el('a', { href: 'https://creativecommons.org/licenses/by/3.0/', target: '_blank', rel: 'noopener noreferrer' }, 'CC BY 3.0'), '.')
    ];
  } catch {
    cuerpo = [el('p', { className: 'vacio' }, 'No se pudo cargar la teoría. Abre la página con internet una vez y vuelve a intentar.')];
  }
  caja.replaceChildren(...[barra, panel, el('div', { className: 'ccuerpo' }, ...cuerpo)].filter((n): n is HTMLElement => n !== null));
  if (panel) panel.style.top = barra.offsetHeight + 'px';
  // Al bajar por la lista se esconde el teclado (cuesta ~120 px fijos); al volver arriba reaparece. Dos umbrales para que no parpadee.
  const ajustarPanel = (): void => {
    const cu = caja.querySelector<HTMLElement>('.ccuerpo');
    if (!panel || !cu) return;
    if (cu.scrollTop > 80) panel.classList.add('compacto'); else if (cu.scrollTop < 12) panel.classList.remove('compacto');
  };
  const otraPestana = tabDibujada !== est.tab;
  tabDibujada = est.tab;
  vivirGrupos(caja, tabDibujada);
  caja.scrollTop = y;
  const cu1 = caja.querySelector<HTMLElement>('.ccuerpo');
  if (cu1 && !otraPestana) cu1.scrollTop = yCuerpo;      // elegir tónica o modo no te devuelve arriba
  cu1?.addEventListener('scroll', ajustarPanel, { passive: true });
  ajustarPanel();
  if (otraPestana) cascada(cu1);
  if (idxFoco >= 0) enfocables()[idxFoco]?.focus({ preventScroll: true });   // el foco no se pierde al redibujar
}

/** Si viste una canción nueva desde la última vez, Teoría abre en su tono. */
function tonoDeCancion(): void {
  const u = cancionUltima(), m = u ? /^([A-G][#b]?)(m?)$/.exec(u.tono) : null;
  if (!u || !m || !u.id || u.id === aplicadaId) return;
  aplicadaId = u.id;
  const raiz = m[1] ?? 'C', menor = m[2] === 'm';
  est.tonica = raiz; est.cual = menor ? 'menor' : 'mayor'; est.tipo = menor ? 'm' : '';
  est.modo = menor ? 'aeolian' : 'ionian'; est.otra = '';
  deCancion = { titulo: u.titulo, tono: u.tono, raiz };
}

function abrir(): void {
  tonoDeCancion();
  origenFoco = $('teoria-btn');
  history.pushState({ teoria: true }, '', '#teoria');
  caja.hidden = false;
  caja.focus({ preventScroll: true });
  document.body.classList.add('fija');
  caja.scrollTop = 0;
  precargar();   // se baja ahora para que el primer toque ya pueda sonar
  void dibujar();
}
function cerrar(): void {
  cortar();
  caja.hidden = true;
  document.body.classList.remove('fija');
  const o = origenFoco?.isConnected ? origenFoco : $('teoria-btn');
  if (o) setTimeout(() => o.focus({ preventScroll: true }), 0);   // tras quitar el "inert" del fondo
  origenFoco = null;
}

export function iniciarTeoria(): void {
  caja = el('div', { id: 'teoria', hidden: true, tabIndex: -1, 'aria-modal': 'true', 'aria-label': 'Teoría' });
  caja.setAttribute('role', 'dialog');
  document.body.append(caja);
  addEventListener('popstate', () => { if (!caja.hidden) cerrar(); });
  $('teoria-btn')?.addEventListener('click', abrir);
}
