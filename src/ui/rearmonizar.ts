// Rearmonizar (pantalla dentro de la capa de Practicar): eliges una canción y una parte, tocas un acorde y te sugiere cómo adornarlo
// o prepararlo, con la razón y las notas para el piano. Solo muestra ideas: NUNCA cambia tus canciones. El motor está en music/rearmonizar.
import { guardar, leer, marcarAjuste } from '../core/almacenamiento.ts';
import { el } from '../core/dom.ts';
import { motor, NIVELES, type Idea, type MotorRearm } from '../music/rearmonizar.ts';
import { compases } from '../music/romanos.ts';
import type { CancionPublica, ModuloPantalla } from '../types';
import { datos } from './lista.ts';
import { cargarTonal, tocarPasos } from './piano.ts';
import { pastilla } from './tono.ts';

const NIVEL = 'repertorio-rearm-nivel', SUMA = 'repertorio-rearm-suma';
type Vista = 'menu' | 'cancion' | 'fuera';

let caja: HTMLElement, volverFn: () => void = () => {}, vista: Vista = 'menu', nivel = 1, suma = false, M: MotorRearm | null = null, cargando = false;
let cancion: CancionPublica | null = null, parteIx = 0, grupos: string[][] = [], flat: string[] = [], sel = -1, cambios: Record<number, Idea> = {}, ops: Idea[][] = [];

const leerSuma = (): boolean => { try { return localStorage.getItem(SUMA) === '1'; } catch { return false; } };
const guardarSuma = (v: boolean): void => { try { localStorage.setItem(SUMA, v ? '1' : '0'); marcarAjuste(SUMA); } catch { /* sin espacio: no pasa nada grave */ } };
const barra = (izq: HTMLElement, centro: string): HTMLElement => el('div', { className: 'cbarra' }, izq, el('span', { className: 'ctitulo' }, centro));
const atrasBtn = (texto: string, titulo: string): HTMLElement => el('button', { type: 'button', title: titulo, onclick: () => history.back() }, texto);
const poner = (...hijos: HTMLElement[]): void => { caja.replaceChildren(...hijos); caja.scrollTop = 0; };
const enfocar = (sel: string): void => caja.querySelector<HTMLElement>(sel)?.focus({ preventScroll: true });
const conAcordes = (c: CancionPublica): boolean => Array.isArray(c.partes) && c.partes.some(p => p.prog);
const lista = (): CancionPublica[] => datos().canciones.filter(conAcordes);

function selectorNivel(alCambiar: () => void): HTMLElement {
  const actual = NIVELES[nivel - 1];
  return el('div', { className: 'parte rr-nivel' },
    el('div', { className: 'rr-nivel-fila' }, el('h3', {}, 'Nivel'),
      el('div', { className: 'tg rr-seg', rol: 'group', 'aria-label': 'Nivel' }, ...NIVELES.map(x => el('button', {
        type: 'button', 'data-nivel': String(x.n), 'aria-pressed': String(nivel === x.n), title: 'Nivel ' + x.n + ': ' + x.nombre,
        onclick: () => { nivel = x.n; guardar(NIVEL, nivel); alCambiar(); enfocar(`[data-nivel="${x.n}"]`); }
      }, el('span', { className: 'rr-punto rr-n' + x.n, 'aria-hidden': 'true' }), String(x.n))))),
    el('p', { className: 'a', id: 'rr-nivel-texto' }, actual ? `${actual.nombre}: ${actual.texto}` : ''),
    el('div', { className: 'rr-suma-fila' },
      el('button', { type: 'button', id: 'rr-suma', 'aria-pressed': String(suma), onclick: () => { suma = !suma; guardarSuma(suma); alCambiar(); enfocar('#rr-suma'); } }, 'Incluir niveles anteriores'),
      el('span', { className: 'a', id: 'rr-suma-texto' }, suma ? (nivel === 1 ? 'Activado, pero el nivel 1 no tiene anteriores.' : `Ideas de los niveles 1 a ${nivel} juntas (jazz: nivel 4; groove: nivel 6).`) : 'Apagado: solo este nivel.')));
}

function menu(conservar = false): void {
  vista = 'menu';
  const y = conservar ? caja.scrollTop : 0, canciones = lista(), listo = M !== null;
  poner(
    barra(el('button', { type: 'button', title: 'Volver a Practicar', onclick: () => { vista = 'fuera'; volverFn(); } }, '← Practicar'), 'Rearmonizar'),
    el('div', { className: 'ccuerpo', 'data-rr': '1' },
      el('p', { className: 'rr-intro' }, 'Elige una canción y toca un acorde: te sugiere cómo adornarlo, con las notas y la razón. Solo son ideas, no cambia tus canciones.'),
      !listo ? el('p', { id: 'rr-cargando' }, cargando ? 'Cargando la teoría…' : 'No se pudo cargar la teoría. Abre Teoría una vez con internet y vuelve aquí.') : null,
      el('div', { className: 'parte' }, el('h3', {}, 'Tus canciones'),
        canciones.length ? el('div', { className: 'rr-lista', id: 'rr-canciones' }, ...canciones.map(c => el('button', { type: 'button', className: 'rr-cancion', disabled: !listo, onclick: () => abrirCancion(c) },
          el('span', { className: 'rr-tit' }, el('b', {}, c.titulo || 'Sin título'), c.artista ? el('small', {}, c.artista) : null), c.tono ? pastilla(c.tono) : null)))
          : el('p', { id: 'rr-vacio' }, 'Aún no tienes canciones con acordes. Guarda una (con internet) y vuelve aquí.'))));
  caja.scrollTop = y;
}

function abrirCancion(c: CancionPublica): void {
  cancion = c; parteIx = Math.max(0, c.partes.findIndex(p => p.prog)); cambios = {}; sel = -1; vistaCancion();
}
function prepararParte(): void {
  const p = cancion?.partes[parteIx];
  if (!cancion || !p || !M) return;
  grupos = compases(p.prog); flat = grupos.flat();
  ops = M.opciones(flat, nivel, p.tono || cancion.tono, suma);
}
const versionTexto = (): string => { let i = 0; return grupos.map(g => g.map(a => { const k = i++; return cambios[k]?.acordes.join(' ') ?? a; }).join(' ')).join(' | '); };

function vistaCancion(conservar = false): void {
  const c = cancion; if (!c) return;
  vista = 'cancion';
  const y = conservar ? caja.scrollTop : 0;
  prepararParte();
  let i = 0;
  const acordes = grupos.map(g => el('span', { className: 'rr-comp' }, ...g.map(a => {
    const k = i++;
    return el('button', { type: 'button', className: 'rr-acorde', 'data-ix': String(k), 'aria-pressed': String(sel === k),
      onclick: () => { sel = sel === k ? -1 : k; vistaCancion(true); enfocar(`[data-ix="${k}"]`); } }, cambios[k]?.acordes.join(' ') ?? a);
  })));
  const delAcorde = sel >= 0 ? ops[sel] ?? [] : [];
  const sugerencias: HTMLElement[] = sel < 0 ? [el('p', { className: 'a', id: 'rr-pista' }, 'Toca un acorde para ver ideas.')]
    : delAcorde.length ? delAcorde.map(o => tarjeta(o)) : [el('p', { className: 'a', id: 'rr-sinideas' }, 'Este acorde no tiene ideas en este nivel. Prueba otro acorde u otro nivel.')];
  const hayCambios = Object.keys(cambios).length > 0;
  poner(
    barra(atrasBtn('← Canciones', 'Volver a tus canciones'), c.titulo || 'Canción'),
    el('div', { className: 'ccuerpo', 'data-rr': '1' },
      c.partes.filter(p => p.prog).length > 1 ? el('div', { className: 'tg', rol: 'group', 'aria-label': 'Parte' }, ...c.partes.map((p, k) => p.prog ? el('button', {
        type: 'button', 'aria-pressed': String(k === parteIx), onclick: () => { parteIx = k; cambios = {}; sel = -1; vistaCancion(); } }, p.nombre || 'Parte ' + (k + 1)) : null)) : null,
      el('div', { className: 'parte' }, el('h3', {}, 'Acordes'), el('div', { className: 'rr-acordes', id: 'rr-acordes' }, ...acordes)),
      selectorNivel(() => { cambios = {}; vistaCancion(true); }),
      el('div', { className: 'parte', id: 'rr-ideas' }, el('h3', {}, sel >= 0 ? 'Ideas para ' + (flat[sel] ?? '') : 'Ideas'), ...sugerencias),
      hayCambios ? el('div', { className: 'parte', id: 'rr-version' }, el('h3', {}, 'Tu versión'), el('p', { className: 'rt-prog', id: 'rr-version-texto' }, versionTexto()),
        el('div', { className: 'rr-acciones' }, el('button', { type: 'button', id: 'rr-copiar', className: 'primario', onclick: copiar }, 'Copiar'), el('button', { type: 'button', id: 'rr-limpiar', onclick: () => { cambios = {}; vistaCancion(true); } }, 'Quitar cambios'))) : null));
  caja.scrollTop = y;
}

function tarjeta(o: Idea): HTMLElement {
  const puesto = cambios[sel]?.id === o.id;
  return el('div', { className: 'rr-idea rr-n' + o.nivel + (puesto ? ' en-uso' : ''), 'data-regla': o.id },
    el('div', { className: 'rr-cab' },
      el('p', { className: 'rt-prog' }, o.acordes.join(' → ')),
      el('span', { className: 'rr-regla', title: 'Nivel ' + o.nivel + ': ' + (NIVELES[o.nivel - 1]?.nombre ?? '') }, el('span', { className: 'rr-punto rr-n' + o.nivel, 'aria-hidden': 'true' }), o.regla + (suma ? ' · nivel ' + o.nivel : ''))),
    el('p', { className: 'rr-porque' }, o.porque),
    o.motivos.length ? el('p', { className: 'rr-motivos' }, o.motivos.join(' · ')) : null,
    el('p', { className: 'rr-notas' }, o.acordes.map((s, k) => s + ' · ' + (o.notas[k] ?? []).join(' ')).join('   →   ')),
    el('div', { className: 'rr-acciones' },
      el('button', { type: 'button', className: 'rr-oir', onclick: () => oir(o) }, '▶ Oír'),
      el('button', { type: 'button', className: puesto ? '' : 'primario', onclick: () => { if (puesto) delete cambios[sel]; else cambios[sel] = o; vistaCancion(true); } }, puesto ? 'Quitar' : 'Usar')));
}
function oir(o: Idea): void {
  const m = M; if (!m) return;
  tocarPasos(o.acordes.map((s, i) => ({ midis: m.midis(s), en: i * 1100, dur: 1.4 }))).catch(() => { /* sin sonido: no pasa nada */ });
}
function copiar(): void {
  const t = versionTexto(), b = document.getElementById('rr-copiar');
  const listo = (ok: boolean): void => { if (b) b.textContent = ok ? 'Copiado' : 'No se pudo copiar'; };
  try { navigator.clipboard.writeText(t).then(() => listo(true), () => listo(false)); } catch { listo(false); }
}

// Practicar llama a abrir() al entrar y a atras() con Atrás: desde una canción vuelve a la lista (devuelve true); desde la lista, false.
export const rearmonizar: ModuloPantalla = {
  abrir(cajaPracticar, volver) {
    caja = cajaPracticar; volverFn = volver; cancion = null; cambios = {}; sel = -1;
    const g = Number(leer<unknown>(NIVEL, 1));
    nivel = Number.isInteger(g) && g >= 1 && g <= NIVELES.length ? g : 1;
    suma = leerSuma();
    menu(); caja.focus({ preventScroll: true });
    if (M) return;
    cargando = true;
    cargarTonal().then(T => { M = motor(T); cargando = false; if (vista === 'menu') menu(true); }).catch(() => { cargando = false; if (vista === 'menu') menu(true); });
  },
  atras() {
    if (vista === 'cancion') { menu(); return true; }
    return false;
  }
};
