/** Piano a pantalla completa: 88 teclas, se desliza con la barra de arriba, zoom, pedal, glissando y varios dedos. El sonido vive en ./piano. */
import { el, sv } from '../core/dom.ts';
import { cargarTone, cortar, crearPiano, despertarTone, frecuencia, instrumento, toneCargado } from './piano.ts';

const W = 24, H = 104, NEG = 64, BW = 15, MIN = 21, MAX = 108, BLANCAS = 52;   // La0 a Do8
const NOMBRES = ['Do', 'Do♯', 'Re', 'Re♯', 'Mi', 'Fa', 'Fa♯', 'Sol', 'Sol♯', 'La', 'La♯', 'Si'];
const PEDAL_MS = 2500;   // con pedal, cada nota se apaga sola pasado este rato (si no, se siente eterna)
const esNegra = (m: number): boolean => [1, 3, 6, 8, 10].includes(m % 12);

interface Opciones { marcadas: ReadonlySet<number>; raiz: number | undefined }

/** Dibuja las 88 teclas. `data-midi` identifica cada una; las clases `en` y `raiz` marcan la escala o el acorde. */
function teclas(marcadas: ReadonlySet<number>, raiz: number | undefined, conNombres: boolean): SVGElement[] {
  const blancas: SVGElement[] = [], negras: SVGElement[] = [], textos: SVGElement[] = [];
  let i = 0;
  for (let m = MIN; m <= MAX; m++) {
    const negra = esNegra(m), c = m % 12, x = negra ? i * W - BW / 2 : i++ * W;
    const clase = (negra ? 'pg-n' : 'pg-b') + (marcadas.has(c) ? ' en' : '') + (c === raiz ? ' raiz' : '');
    (negra ? negras : blancas).push(sv('rect', { x, y: 0, width: negra ? BW : W, height: negra ? NEG : H, rx: 2, class: clase, 'data-midi': m }));
    if (conNombres && !negra) textos.push(sv('text', { x: x + W / 2, y: H - 6, class: 'pg-t' }, (NOMBRES[c] ?? '') + (c === 0 ? String(m / 12 - 1) : '')));
  }
  return [...blancas, ...negras, ...textos];
}

export function pianoGrande({ marcadas, raiz }: Opciones): void {
  const vertical = matchMedia('(orientation: portrait)');   // en vertical el piano se gira 90°: el eje de las teclas es el Y de la pantalla
  let visibles = 12, desde = 23, pedal = false, nombres = true, marcas = false;   // `desde`: primera tecla blanca visible (23 = Do4)
  const dedos = new Map<number, number | null>();   // dedo -> nota bajo él
  // nota que suena -> con qué instrumento sonó: hay que soltarla en ESE (el sintetizador de espera y el piano no son el mismo)
  const sonando = new Map<number, ReturnType<typeof instrumento>>(), colas = new Map<number, number>();   // notas que el pedal está sosteniendo
  const olvidar = (m: number): void => { clearTimeout(colas.get(m)); colas.delete(m); };
  const soltar = (m: number): void => { olvidar(m); const inst = sonando.get(m); if (!conDedo(m) && inst && sonando.delete(m)) inst.triggerRelease(frecuencia(m)); };

  const svg = sv('svg', { class: 'pgt', preserveAspectRatio: 'none', role: 'img', 'aria-label': 'Piano de 88 teclas' });
  const mapa = sv('svg', { class: 'pg-mapa', viewBox: `0 0 ${BLANCAS * W} ${H}`, preserveAspectRatio: 'none', role: 'slider', tabindex: 0, 'aria-label': 'Deslizar el teclado' });
  const marco = sv('rect', { y: 0, height: H, class: 'pg-marco' });
  mapa.append(...teclas(new Set(), undefined, false), marco);

  const tecla = (m: number): Element | null => svg.querySelector(`[data-midi="${m}"]`);
  const pintarVista = (): void => {
    desde = Math.max(0, Math.min(BLANCAS - visibles, desde));
    svg.setAttribute('viewBox', `${desde * W} 0 ${visibles * W} ${H}`);
    marco.setAttribute('x', String(desde * W)); marco.setAttribute('width', String(visibles * W));
    mapa.setAttribute('aria-valuenow', String(Math.round(desde)));
  };
  const dibujar = (): void => {
    svg.replaceChildren(...teclas(marcas ? marcadas : new Set(), marcas ? raiz : undefined, nombres));
    dedos.forEach(m => { if (m !== null) tecla(m)?.classList.add('abajo'); });
  };

  const conDedo = (m: number): boolean => [...dedos.values()].includes(m);
  const apagar = (m: number): void => {
    if (!conDedo(m)) tecla(m)?.classList.remove('abajo');
    if (conDedo(m) || !sonando.has(m)) return;
    if (!pedal) soltar(m);
    else { olvidar(m); colas.set(m, window.setTimeout(() => soltar(m), PEDAL_MS)); }
  };
  const encender = (m: number): void => {
    tecla(m)?.classList.add('abajo');
    olvidar(m);
    void despertarTone().then(() => {
      if (!capa.isConnected) return;
      const f = frecuencia(m);
      sonando.get(m)?.triggerRelease(f);
      const inst = instrumento();
      inst.triggerAttack(f, undefined, 0.8);
      sonando.set(m, inst);
      if (!conDedo(m)) apagar(m);   // toque muy corto
    });
  };
  const notaEn = (e: PointerEvent): number | null => {
    const n = document.elementFromPoint(e.clientX, e.clientY), v = n && svg.contains(n) ? n.getAttribute('data-midi') : null;
    return v ? Number(v) : null;
  };
  const poner = (id: number, m: number | null): void => {
    const antes = dedos.get(id) ?? null;
    if (antes === m) return;
    dedos.set(id, m);
    if (antes !== null) apagar(antes);
    if (m !== null) encender(m);
  };
  svg.addEventListener('pointerdown', e => {
    e.preventDefault();
    if (!toneCargado()) { void cargarTone().then(crearPiano).catch(() => { /* sin sonido */ }); return; }
    svg.setPointerCapture(e.pointerId);
    dedos.set(e.pointerId, null); poner(e.pointerId, notaEn(e));
  });
  svg.addEventListener('pointermove', e => { if (dedos.has(e.pointerId)) poner(e.pointerId, notaEn(e)); });   // glissando
  const levantar = (e: PointerEvent): void => { if (dedos.has(e.pointerId)) { poner(e.pointerId, null); dedos.delete(e.pointerId); } };
  for (const ev of ['pointerup', 'pointercancel', 'lostpointercapture'] as const) svg.addEventListener(ev, levantar);
  svg.addEventListener('contextmenu', e => e.preventDefault());

  // barra para deslizar
  const irA = (e: PointerEvent): void => {
    const r = mapa.getBoundingClientRect(), p = vertical.matches ? (e.clientY - r.top) / r.height : (e.clientX - r.left) / r.width;
    desde = p * BLANCAS - visibles / 2; pintarVista();
  };
  let arrastrando: number | null = null;
  mapa.addEventListener('pointerdown', e => { e.preventDefault(); arrastrando = e.pointerId; mapa.setPointerCapture(e.pointerId); irA(e); });
  mapa.addEventListener('pointermove', e => { if (e.pointerId === arrastrando) irA(e); });
  for (const ev of ['pointerup', 'pointercancel'] as const) mapa.addEventListener(ev, () => { arrastrando = null; });
  mapa.addEventListener('keydown', e => {
    const k = (e as KeyboardEvent).key;
    if (k === 'ArrowLeft' || k === 'ArrowRight') { e.preventDefault(); desde = Math.round(desde) + (k === 'ArrowLeft' ? -1 : 1); pintarVista(); }
  });

  const boton = (texto: string, etiqueta: string, al: () => void): HTMLButtonElement => el('button', { type: 'button', 'aria-label': etiqueta, onclick: al }, texto);
  const interruptor = (texto: string, puesto: boolean, al: (v: boolean) => void): HTMLButtonElement => {
    const b = el('button', { type: 'button', 'aria-pressed': String(puesto), onclick: () => { const v = b.getAttribute('aria-pressed') !== 'true'; b.setAttribute('aria-pressed', String(v)); al(v); } }, texto);
    return b;
  };
  const zoom = (d: number): void => { const centro = desde + visibles / 2; visibles = Math.max(8, Math.min(29, visibles + d)); desde = Math.round(centro - visibles / 2); pintarVista(); };
  const cerrar = (): void => { if (!capa.isConnected) return; capa.remove(); colas.forEach(t => clearTimeout(t)); colas.clear(); sonando.clear(); dedos.clear(); cortar(); removeEventListener('popstate', cerrar); };

  const capa: HTMLElement = el('div', { className: 'piano-grande' },
    el('div', { className: 'pg-barra' },
      boton('✕', 'Cerrar el piano', () => history.back()),
      boton('‹', 'Octava anterior', () => { desde = Math.round(desde) - 7; pintarVista(); }),
      boton('›', 'Octava siguiente', () => { desde = Math.round(desde) + 7; pintarVista(); }),
      boton('−', 'Más teclas a la vista', () => zoom(3)),
      boton('+', 'Teclas más grandes', () => zoom(-3)),
      interruptor('Pedal', false, v => { pedal = v; if (!v) [...sonando.keys()].forEach(soltar); }),
      interruptor('Nombres', true, v => { nombres = v; dibujar(); }),
      interruptor('Escala', false, v => { marcas = v; dibujar(); })),
    mapa, svg);
  history.pushState({ teoria: true, piano: true }, '', '#teoria');   // así el «atrás» del teléfono cierra solo el piano
  addEventListener('popstate', cerrar);
  document.getElementById('teoria')?.append(capa);
  dibujar(); pintarVista();
}
