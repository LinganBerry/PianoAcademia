/**
 * Modo editor (solo para el dueño). Se abre tocando 5 veces el título, o con /?editar.
 * Cada cambio se guarda en este dispositivo, canción por canción: agregar, editar, mandar a la papelera, restaurar o importar.
 * Este archivo no puede borrar nada de forma definitiva salvo "Vaciar papelera", que pide doble confirmación.
 * Se conecta a la lista por `ganchos.acciones` (botón «Editar» de cada fila) y `fijarDatos` (repintar tras cada cambio).
 */
import { guardar, idNuevo, leer } from '../core/almacenamiento.ts';
import { norm } from '../core/busqueda.ts';
import { $, el, requerir, type Hijo, type Props } from '../core/dom.ts';
import { corregirCancion, revisarGrafias, sugerirTono, sugerirTonosPartes } from '../music/analisis.ts';
import { esAcorde } from '../music/hoja.ts';
import { aplicar, BPM_MAX, BPM_MIN, COMPASES_CANCION, esTono, LIM, publico } from '../state/canciones/almacen.ts';
import type { AccionAlmacen, CancionPublica, CompasId, Parte, RepertorioPublico, ResultadoAlmacen, Tono, TonoOpcional } from '../types';
import { confirmar } from './dialogo.ts';
import { datos, fijarDatos, ganchos, modoEditor, renderLista } from './lista.ts';

// Mayores y menores con las dos grafías que se usan (G#m y Abm, D#m y Ebm...).
const TONOS: readonly string[] = ['C', 'C#', 'Db', 'D', 'Eb', 'E', 'F', 'F#', 'Gb', 'G', 'Ab', 'A', 'Bb', 'B']
  .concat(['Cm', 'C#m', 'Dbm', 'Dm', 'D#m', 'Ebm', 'Em', 'Fm', 'F#m', 'Gm', 'G#m', 'Abm', 'Am', 'A#m', 'Bbm', 'Bm']);

type Fallo = Extract<ResultadoAlmacen, { ok: false }>;
type Borrador = Omit<CancionPublica, 'id' | 'tono'> & { id?: string; tono: TonoOpcional };
type Msg = HTMLElement;

const llamar = (b: AccionAlmacen): ResultadoAlmacen => aplicar(b);
const porque = (r: Fallo): string => r.j.error || 'error';
const valor = (id: string): string => $<HTMLInputElement | HTMLTextAreaElement | HTMLSelectElement>(id)?.value ?? '';
const esMapa = (v: unknown): v is Record<string, unknown> => typeof v === 'object' && v !== null && !Array.isArray(v);
const esCancion = (v: unknown): v is CancionPublica => esMapa(v) && typeof v['id'] === 'string' && typeof v['titulo'] === 'string';
const numero = (v: unknown): number => (typeof v === 'number' ? v : 0);
const tituloDe = (c: unknown): string => (esMapa(c) && typeof c['titulo'] === 'string' && c['titulo'] ? c['titulo'] : 'Sin título');

// ---------- partes: una por línea, "Nombre (tono): acordes // pista". Tono y pista son opcionales; | marca el compás. ----------
// La letra de una parte va debajo, una línea por renglón empezando con ">".
const partesATexto = (ps: readonly Parte[]): string => ps.map(p => (p.nombre ? p.nombre + (p.tono ? ' (' + p.tono + ')' : '') + ': ' : '') + p.prog + (p.pista ? ' // ' + p.pista : '')
  + (p.letra ? '\n' + p.letra.split('\n').map(x => ('> ' + x).trimEnd()).join('\n') : '')).join('\n');

function textoAPartes(t: string): Parte[] {
  const ps: Parte[] = [];
  for (const l of t.split('\n').map(x => x.trim()).filter(Boolean)) {
    if (l[0] === '>') {
      const p = ps[ps.length - 1];
      if (p) p.letra = (p.letra ? p.letra + '\n' : '') + l.slice(1).trim();
      continue;
    }
    const [cuerpo = '', ...resto] = l.split('//');
    const i = cuerpo.indexOf(':');
    let nombre = i < 0 ? '' : cuerpo.slice(0, i).trim();
    const prog = (i < 0 ? cuerpo : cuerpo.slice(i + 1)).trim();
    const m = /\s*\(([A-G][#b]?m?)\)$/.exec(nombre), t1 = m?.[1];
    if (m) nombre = nombre.slice(0, m.index).trim();
    ps.push({ nombre, tono: t1 !== undefined && esTono(t1) ? t1 : '', prog, pista: resto.join('//').trim(), letra: '' });
  }
  return ps;
}

// ---------- revisión en vivo de las partes. Los errores bloquean el guardado; los avisos solo informan. ----------
interface Revision { errores: string[]; avisos: string[] }

function revisar(texto: string): Revision {
  const errores: string[] = [], avisos: string[] = [];
  if (texto.split('\n').filter(l => l.trim() && l.trim()[0] !== '>').length > LIM.partes) errores.push('Máximo ' + LIM.partes + ' partes por canción.');
  let actual: { donde: string; n: number; dicho: boolean } | null = null;
  for (const [n, linea] of texto.split('\n').entries()) {
    const l = linea.trim();
    if (!l) continue;
    const donde = 'Línea ' + (n + 1) + ': ';
    if (l[0] === '>') {
      if (!actual) { avisos.push(donde + 'esta letra no tiene una parte arriba; se ignorará.'); continue; }
      actual.n += l.slice(1).trim().length + 1;
      if (actual.n > LIM.letra && !actual.dicho) { actual.dicho = true; avisos.push(actual.donde + 'la letra pasa de ' + LIM.letra + ' caracteres; se recortará al guardar.'); }
      continue;
    }
    actual = { donde, n: 0, dicho: false };
    const [cuerpo = '', ...resto] = l.split('//');
    const i = cuerpo.indexOf(':');
    if (i < 0) avisos.push(donde + 'falta ":" después del nombre; la parte quedará sin nombre. Si es letra, empieza el renglón con >.');
    const m = /\(([^)]*)\)\s*$/.exec(i < 0 ? '' : cuerpo.slice(0, i)), tonoParte = m?.[1];
    if (tonoParte !== undefined && /^\s*(?:[a-g]|do|re|mi|fa|sol|la|si)\s*[#b♯♭]?\s*(?:m|min|maj|mayor|menor)?\s*$/i.test(tonoParte) && !TONOS.includes(tonoParte.trim())) errores.push(donde + 'el tono "' + tonoParte + '" no es válido (ej: C, F#m, Bb).');
    const prog = (i < 0 ? cuerpo : cuerpo.slice(i + 1)).trim();
    if (!prog) { errores.push(donde + 'no hay acordes.'); continue; }
    if (prog.length > LIM.prog) errores.push(donde + 'los acordes pasan de ' + LIM.prog + ' caracteres (' + prog.length + '); divídelos en dos partes.');
    if (i >= 0 && cuerpo.slice(0, i).trim().length > LIM.nombre) avisos.push(donde + 'el nombre de la parte pasa de ' + LIM.nombre + ' caracteres; se recortará.');
    if (prog.split('|').some(g => !g.trim())) avisos.push(donde + 'hay un compás vacío (un | de más, al inicio, al final o repetido).');
    const raros = prog.split(/[\s|]+/).flatMap(t => t.split(/-(?=[A-G])/)).filter(t => t && t !== '-' && !esAcorde(t));
    if (raros.length) avisos.push(donde + 'acorde no reconocido: ' + [...new Set(raros)].join(', ') + '.');
    if (resto.join('//').trim().length > LIM.pista) avisos.push(donde + 'la pista pasa de ' + LIM.pista + ' caracteres; se recortará al guardar.');
  }
  return { errores, avisos };
}

const estado = (texto: string, tipo = ''): void => {
  const e = requerir('estado');
  e.textContent = texto;
  e.className = 'estado ' + tipo;
};
const exito = (): void => {
  estado('Guardado ✓');
  try { navigator.vibrate?.([10, 25, 15]); } catch { /* nada */ }
};
/** Vuelve a leer el repertorio guardado en este dispositivo y repinta la lista. */
const recargar = (): void => fijarDatos(JSON.parse(JSON.stringify(publico())) as RepertorioPublico);

// ---------- pantallas completas (formulario, ajustes, papelera) ----------
let abierta: { capa: HTMLElement; previo: HTMLElement | null; inicial?: string } | null = null;
const escrito = (capa: HTMLElement): string => JSON.stringify([...capa.querySelectorAll<HTMLInputElement>('input, textarea, select')].map(c => c.value));
/** Hay un formulario de canción abierto con algo escrito que aún no se guardó. */
const sinGuardar = (): boolean => !!abierta && abierta.inicial !== undefined && escrito(abierta.capa) !== abierta.inicial;
let preguntando = false;
/** Cerrar a mano (botón o Escape): si hay cambios, primero se pregunta. */
async function pedirCierre(): Promise<void> {
  if (preguntando) return;
  if (sinGuardar()) {
    preguntando = true;
    const salirSinGuardar = await confirmar({ titulo: '¿Salir sin guardar?', texto: 'Se pierde lo que escribiste.', ok: 'Salir sin guardar', cancelar: 'Seguir editando', peligro: true });
    preguntando = false;
    if (!salirSinGuardar) return;
  }
  cerrarCapa();
}
let ultimoBoton: HTMLButtonElement | null = null;

function abrirCapa(titulo: string, cuerpo: Hijo[], pie: Hijo[] | null): void {
  cerrarCapa();
  const previo = ultimoBoton?.isConnected ? ultimoBoton : (document.activeElement instanceof HTMLElement ? document.activeElement : null);
  const capa = el('div', {
    className: 'capa', tabIndex: -1, 'aria-modal': 'true', 'aria-label': titulo, rol: 'dialog',
    onkeydown: ev => { if (ev.key === 'Escape') { ev.stopPropagation(); void pedirCierre(); } }
  },
  el('div', { className: 'capa-t' }, el('span', {}, titulo), el('button', { type: 'button', onclick: () => void pedirCierre() }, 'Cerrar')),
  el('div', { className: 'capa-c' }, ...cuerpo),
  pie && el('div', { className: 'capa-p' }, ...pie));
  document.body.append(capa);
  document.body.classList.add('fija');
  abierta = { capa, previo };
  capa.focus({ preventScroll: true });
}
function cerrarCapa(): void {
  if (!abierta) return;
  const { capa, previo } = abierta;
  capa.remove();
  abierta = null;
  if (requerir('cancion').hidden) document.body.classList.remove('fija');
  const destino = previo && previo.isConnected && previo !== document.body ? previo : requerir('editor').querySelector('button');
  destino?.focus({ preventScroll: true });
}
const salir = (): void => { location.href = location.pathname; };
const separador = (): HTMLSpanElement => el('span', { className: 'sp' });

function mostrarRevision(): string[] {
  const { errores, avisos } = revisar(valor('f-partes'));
  const tono = valor('f-tono');
  const gr = tono ? revisarGrafias({ tono, partesTexto: valor('f-partes'), letra: valor('f-letra') }).cambios : [];
  if (gr.length) avisos.push('en ' + tono + ' se escribe ' + gr.map(c => c.a + ' (no ' + c.de + ')').join(', ') + '. Al guardar te lo corrijo.');
  requerir('avisos').replaceChildren(
    ...errores.map(t => el('li', { className: 'aviso-e' }, 'Error: ' + t)),
    ...avisos.map(t => el('li', { className: 'aviso-a' }, 'Aviso: ' + t)));
  return errores;
}

const NUEVA: Borrador = { titulo: '', artista: '', tono: '', nota: '', enlace: '', letra: '', partes: [] };

function abrirForm(existente: CancionPublica | null): void {
  const c: Borrador = existente ?? NUEVA;
  const id = c.id || idNuevo();   // un id fijo por canción: si reintentas guardar, nunca se duplica
  const campo = (etiqueta: string, ctl: HTMLElement): HTMLLabelElement => el('label', { className: 'campo' }, el('span', {}, etiqueta), ctl);
  const f = (k: 'titulo' | 'artista' | 'nota' | 'enlace', props: Props<'input'> = {}): HTMLInputElement =>
    el('input', { id: 'f-' + k, value: c[k] || '', maxLength: LIM[k], ...props });
  const selCompas = el('select', { id: 'f-compas' }, el('option', { value: '' }, 'Sin compás'), ...COMPASES_CANCION.map(t => el('option', { value: t }, t)));
  selCompas.value = c.compas || '';
  const selTono = el('select', { id: 'f-tono', onchange: () => { mostrarRevision(); } }, el('option', { value: '' }, 'Elige el tono'), ...TONOS.map(t => el('option', { value: t }, t)));
  selTono.value = c.tono || '';
  const partes = el('textarea', {
    id: 'f-partes', rows: 8, value: partesATexto(c.partes), oninput: () => { mostrarRevision(); }, 'aria-describedby': 'avisos',
    placeholder: 'Intro: G D | Em C\nVerso: G D | Em C // una línea que te ubique\n> letra del verso, una línea por renglón\nCoro (D): D G | Bm A'
  });
  const contarLetra = (): void => { requerir('f-letra-n').textContent = valor('f-letra').length + ' / ' + LIM.letraCancion + ' caracteres'; };
  const letra = el('textarea', { id: 'f-letra', rows: 10, value: c.letra || '', maxLength: LIM.letraCancion, oninput: () => { contarLetra(); mostrarRevision(); }, placeholder: '[Coro]\n[Am]Cuando salga el [F]sol\n[C]y la noche [G]cante' });
  const botonGuardar = el('button', { type: 'button', className: 'primario' }, 'Guardar');

  const fallar = (idCampo: string, msg: string): void => {
    requerir('f-msg').textContent = msg;
    const destino = $(idCampo), d = destino?.closest('details');
    if (d) d.open = true;
    destino?.focus();
  };

  const guardarForm = async (): Promise<void> => {
    const v = (k: string): string => valor('f-' + k).trim();
    const titulo = v('titulo'), tonoElegido = v('tono'), enlace = v('enlace');
    if (!titulo) return fallar('f-titulo', 'Escribe el nombre de la canción.');
    if (!esTono(tonoElegido)) return fallar('f-tono', 'Elige el tono.');
    if (enlace && !/^https?:\/\/\S+$/i.test(enlace)) return fallar('f-enlace', 'El link debe empezar con http:// o https://');
    if (mostrarRevision().length) return fallar('f-partes', 'Corrige los errores marcados en las partes.');
    const bpmTxt = v('bpm'), bpm = Number(bpmTxt), compas = v('compas');
    if (bpmTxt && !(Number.isInteger(bpm) && bpm >= BPM_MIN && bpm <= BPM_MAX)) return fallar('f-bpm', `El tempo (bpm) es un número entero entre ${BPM_MIN} y ${BPM_MAX}.`);
    const n: { titulo: string; artista: string; tono: Tono; nota: string; enlace: string; letra: string; partes: Parte[]; bpm?: number; compas?: CompasId } = {
      titulo, artista: v('artista'), tono: tonoElegido, nota: v('nota'), enlace, letra: valor('f-letra').trim(), partes: textoAPartes(valor('f-partes')),
      ...(bpmTxt ? { bpm } : {}), ...(compas ? { compas: compas as CompasId } : {})
    };
    const sug = sugerirTono(n);
    let tonoRechazado = false;   // si no aceptas el tono sugerido, la grafía no se revisa (dependería de un tono que tú dices que es otro)
    if (sug && sug.tono !== n.tono) {
      const razon = sug.motivo === 'grafia' ? `Los acordes están escritos con ${sug.tono.includes('#') ? 'sostenidos' : 'bemoles'}, así que el tono se escribe ${sug.tono}.`
        : `${sug.encajan} de ${sug.total} acordes encajan en ${sug.tono}.`;
      if (await confirmar({ titulo: `¿El tono es ${sug.tono} y no ${n.tono}?`, texto: razon, ok: `Usar ${sug.tono}`, cancelar: `Dejar ${n.tono}` })) { n.tono = sug.tono; selTono.value = sug.tono; } else tonoRechazado = true;
    }
    // Partes con tono propio, p. ej. "Coro (D)": cada una contra sus acordes. Aceptar cambia el (tono) de esa línea.
    const cambiosPartes = tonoRechazado ? [] : sugerirTonosPartes(n);
    if (cambiosPartes.length && await confirmar({ titulo: 'Tono de las partes', texto: `Estas partes tienen su propio tono y los acordes no encajan:\n\n${cambiosPartes.map(x => `${x.nombre}: (${x.de}) → (${x.a})`).join('\n')}`, ok: 'Cambiarlos', cancelar: 'Dejarlos así' })) {
      let texto = valor('f-partes');
      for (const x of cambiosPartes) texto = texto.split('\n').map(l => { const i = l.indexOf(':'); return i > 0 && l.slice(0, i).replace(/\([^)]*\)\s*$/, '').trim() === x.nombre ? l.slice(0, i).replace(`(${x.de})`, `(${x.a})`) + l.slice(i) : l; }).join('\n');
      partes.value = texto; n.partes = textoAPartes(texto); mostrarRevision();
    }
    // Grafía: A# y Bb suenan igual, pero en cada tono solo una está bien escrita. Se avisa antes de guardar y se corrige si aceptas.
    const gr = tonoRechazado ? null : revisarGrafias({ tono: n.tono, partesTexto: valor('f-partes'), letra: valor('f-letra') });
    if (gr && gr.cambios.length && await confirmar({ titulo: `En ${n.tono} se escriben distinto`, texto: gr.cambios.map(x => x.de + '  →  ' + x.a).join('\n'), ok: 'Corregirlos', cancelar: 'Dejarlos así' })) {
      partes.value = gr.partesTexto; letra.value = gr.letra;
      n.partes = textoAPartes(gr.partesTexto); n.letra = gr.letra.trim(); mostrarRevision();
    }
    const repetida = datos().canciones.some(x => x.id !== c.id && norm(x.titulo) === norm(n.titulo) && norm(x.artista) === norm(n.artista));
    if (repetida && !(await confirmar({ titulo: 'Ya existe una canción igual', texto: '¿Guardarla de todos modos?', ok: 'Guardar', cancelar: 'Cancelar' }))) return;
    botonGuardar.disabled = true;
    requerir('f-msg').textContent = 'Guardando…';
    estado('Guardando…');
    const r = llamar({ accion: 'guardar', cancion: { id, ...n } });
    if (!r.ok) {
      botonGuardar.disabled = false;
      requerir('f-msg').textContent = 'No se guardó: ' + porque(r) + ' Tu texto sigue aquí; intenta de nuevo.';
      estado('No se guardó', 'mal');
      return;
    }
    cerrarCapa();
    recargar();
    exito();
  };
  botonGuardar.onclick = () => { void guardarForm(); };

  const borrar = async (): Promise<void> => {
    if (!(await confirmar({ titulo: `¿Mandar «${c.titulo}» a la papelera?`, texto: 'La puedes restaurar desde Ajustes.', ok: 'A la papelera', cancelar: 'Cancelar', peligro: true }))) return;
    const r = llamar({ accion: 'borrar', id });
    if (!r.ok) { requerir('f-msg').textContent = 'No se pudo: ' + porque(r); return; }
    cerrarCapa();
    recargar();
    exito();
  };
  const insertarParte = (txt: string, enCursor = false): void => {
    const t = partes; t.focus();
    if (enCursor) { const a = t.selectionStart, b = t.selectionEnd; t.value = t.value.slice(0, a) + txt + t.value.slice(b); t.selectionStart = t.selectionEnd = a + txt.length; }
    else { t.value += (t.value && !t.value.endsWith('\n') ? '\n' : '') + txt; t.selectionStart = t.selectionEnd = t.value.length; }
    mostrarRevision();
  };
  abrirCapa(existente ? 'Editar canción' : 'Nueva canción', [
    el('div', { className: 'ed-sec' }, el('h3', {}, '1 · La canción'),
      campo('Canción', f('titulo')), campo('Artista', f('artista')), campo('Tono', selTono)),
    el('div', { className: 'ed-sec' }, el('h3', {}, '2 · Partes y acordes'),
      el('div', { className: 'ed-chips', rol: 'group', 'aria-label': 'Agregar una parte' },
        ...['Intro', 'Verso', 'Pre-coro', 'Coro', 'Puente', 'Final'].map(nombre => el('button', { type: 'button', className: 'ed-chip', onclick: () => insertarParte(nombre + ': ') }, '+ ' + nombre)),
        el('button', { type: 'button', className: 'ed-chip', 'aria-label': 'Marcar compás', onclick: () => insertarParte(' | ', true) }, '|')),
      campo('Una parte por línea', partes), el('ul', { id: 'avisos' }),
      el('details', { className: 'ed-ayuda' }, el('summary', {}, '¿Cómo escribo las partes?'), el('p', { className: 'pista-ayuda' }, 'Una parte por línea: el nombre, dos puntos y los acordes. Separa los compases con |.  Ejemplo: Verso: C | G | Am | F.  Si la parte cambia de tono, pónselo entre paréntesis: Puente (D): D | A | Bm | G.  Si quieres, al final añade // y una pista corta: Coro: F | C // entra con fuerza.'))),
    el('details', { className: 'ed-sec ed-op', open: !!c.letra }, el('summary', {}, '3 · Letra con acordes (opcional)'),
      campo('Letra', letra), el('p', { className: 'pista-ayuda' }, 'Escribe cada acorde entre corchetes justo antes de la sílaba donde cambia: [Am]Cuando salga el [F]sol. Una línea que solo tiene [Coro] o [Verso 1] es un título de sección. Deja una línea en blanco entre bloques. ', el('span', { id: 'f-letra-n' }))),
    el('details', { className: 'ed-sec ed-op', open: !!(c.nota || c.enlace || c.bpm || c.compas) }, el('summary', {}, '4 · Nota, tempo y link (opcional)'),
      campo('Tempo (bpm)', el('input', { id: 'f-bpm', type: 'number', inputMode: 'numeric', min: String(BPM_MIN), max: String(BPM_MAX), step: '1', value: c.bpm ? String(c.bpm) : '', placeholder: 'Ej: 90' })), campo('Compás', selCompas),
      campo('Nota', f('nota', { placeholder: 'Ej: empieza suave, mano izquierda en octavas' })), campo('Link de referencia', f('enlace', { type: 'url', placeholder: 'https://…' }))),
    el('p', { id: 'f-msg', className: 'aviso-e' })
  ], [existente && c.id && el('button', { type: 'button', className: 'peligro', onclick: () => { void borrar(); } }, 'Papelera'), separador(), botonGuardar]);
  mostrarRevision();
  contarLetra();
  if (!existente) requerir('f-titulo').focus();
  if (abierta) abierta.inicial = escrito(abierta.capa);
}

// ---------- copia de seguridad: el archivo lleva la fecha en el nombre y este dispositivo recuerda cuándo fue la última, para avisarte si pasa el tiempo ----------
const ULTIMA_COPIA = 'repertorio-ultima-copia';
const fechaHoy = (): string => new Date().toLocaleDateString('en-CA');   // AAAA-MM-DD en tu zona horaria

function textoUltimaCopia(): string {
  const f = leer<unknown>(ULTIMA_COPIA, '');
  if (typeof f !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(f)) return 'Aún no has descargado una copia en este dispositivo.';
  const dias = Math.max(0, Math.round((new Date(fechaHoy() + 'T12:00:00').getTime() - new Date(f + 'T12:00:00').getTime()) / 86400000));
  return 'Última copia descargada en este dispositivo: ' + (dias === 0 ? 'hoy' : dias === 1 ? 'ayer' : 'hace ' + dias + ' días') + ' (' + f + ').' + (dias > 30 ? ' Ya pasó más de un mes: descarga una nueva.' : '');
}

function descargarCopia(aviso: Msg): void {
  const d = datos();
  const copia = {
    version: 2, nombre: d.nombre || '', intro: d.intro || '',
    canciones: d.canciones.map(c => ({ id: c.id, titulo: c.titulo || '', artista: c.artista || '', tono: c.tono || '', nota: c.nota || '', enlace: c.enlace || '', letra: c.letra || '', partes: c.partes || [], ...(c.bpm ? { bpm: c.bpm } : {}), ...(c.compas ? { compas: c.compas } : {}) }))
  };
  const url = URL.createObjectURL(new Blob([JSON.stringify(copia, null, 2)], { type: 'application/json' }));
  const enlace = el('a', { href: url, download: 'repertorio-copia-' + fechaHoy() + '.json' });
  document.body.append(enlace); enlace.click(); enlace.remove();
  setTimeout(() => URL.revokeObjectURL(url), 30000);   // si se libera al instante, algunos navegadores cancelan la descarga y el archivo llega vacío
  guardar(ULTIMA_COPIA, fechaHoy());
  aviso.textContent = textoUltimaCopia();
}

/** Importar una copia (.json de "Descargar copia", de la versión nueva o de la vieja). Solo SUMA y ACTUALIZA: nunca quita canciones. */
async function leerCopia(entrada: HTMLInputElement, msg: Msg): Promise<void> {
  const archivo = entrada.files?.[0];
  entrada.value = '';
  if (!archivo) return;
  let d: unknown;
  try { d = JSON.parse(await archivo.text()); } catch { msg.textContent = 'El archivo no es una copia válida.'; return; }
  if (!esMapa(d) || !Array.isArray(d['canciones']) || !d['canciones'].length) { msg.textContent = 'El archivo no trae canciones. No se importó nada.'; return; }
  const canciones: unknown[] = d['canciones'];
  // Antes de importar: se revisan tono y grafía de cada canción, igual que al guardar una a mano.
  const arreglos = canciones.map((c, i) => ({ i, ...corregirCancion(c) })).filter(x => x.cambios.length);
  if (arreglos.length && await confirmar({
    titulo: 'Corregir tono y sostenidos',
    texto: `${arreglos.length} de ${canciones.length} canciones parecen tener el tono o los sostenidos y bemoles mal escritos:\n\n${arreglos.slice(0, 8).map(x => `• ${tituloDe(canciones[x.i])}: ${x.cambios.join('; ')}`).join('\n')}${arreglos.length > 8 ? `\n… y ${arreglos.length - 8} más` : ''}`,
    ok: 'Corregir al importar', cancelar: 'Importar tal cual'
  })) for (const x of arreglos) canciones[x.i] = x.cancion;
  msg.textContent = 'Revisando la copia…';
  const base = {
    accion: 'importar' as const, canciones,
    ...(typeof d['nombre'] === 'string' ? { nombre: d['nombre'] } : {}), ...(typeof d['intro'] === 'string' ? { intro: d['intro'] } : {})
  };
  const sim = llamar({ ...base, simular: true });
  if (!sim.ok) { msg.textContent = 'No se pudo revisar: ' + porque(sim); return; }
  const nuevas = numero(sim.j['nuevas']), actualizadas = numero(sim.j['actualizadas']), iguales = numero(sim.j['iguales']), omitidas = numero(sim.j['omitidas']);
  if (!nuevas && !actualizadas) { msg.textContent = `No hay nada que importar: ${iguales} ya estaban iguales` + (omitidas ? `, ${omitidas} sin título o tono válido.` : '.'); return; }
  if (!(await confirmar({
    titulo: 'Importar copia',
    texto: `La copia trae ${canciones.length} canciones.\n\nSe agregarán ${nuevas} nuevas y se actualizarán ${actualizadas}. ${iguales} ya están iguales.` + (omitidas ? ` ${omitidas} se omiten (sin título o tono válido).` : '') + '\n\nNo se borra ninguna canción.',
    ok: 'Importar', cancelar: 'Cancelar'
  }))) { msg.textContent = ''; return; }
  msg.textContent = 'Importando…';
  const real = llamar(base);
  if (!real.ok) { msg.textContent = 'No se importó: ' + porque(real); return; }
  recargar();
  cerrarCapa();
  exito();
}

function abrirPapelera(): void {
  const r = llamar({ accion: 'papelera' });
  const msg = el('p', { className: 'aviso-e' });
  const filas = el('div', {}), acciones = el('p', {});
  const vaciar = async (canciones: readonly CancionPublica[]): Promise<void> => {
    const titulos = canciones.slice(0, 8).map(c => '• ' + c.titulo).join('\n') + (canciones.length > 8 ? '\n… y ' + (canciones.length - 8) + ' más' : '');
    if (!(await confirmar({ titulo: '¿Vaciar la papelera?', texto: 'Se quitan ' + canciones.length + ' canciones y ya no se podrán restaurar desde la app:\n' + titulos, ok: 'Vaciar', cancelar: 'Cancelar', peligro: true }))) return;
    if (!(await confirmar({ titulo: 'Última confirmación', texto: 'Esto no se puede deshacer desde la app.', ok: 'Vaciar ahora', cancelar: 'Cancelar', peligro: true }))) return;
    const v = llamar({ accion: 'vaciarPapelera', confirmar: 'VACIAR-PAPELERA' });
    if (!v.ok) { msg.textContent = 'No se pudo vaciar: ' + porque(v); return; }
    msg.textContent = '';
    pintar([]);
    exito();
  };
  const pintar = (canciones: readonly CancionPublica[]): void => {
    acciones.replaceChildren(...(canciones.length ? [el('button', { type: 'button', id: 'e-vaciar', onclick: () => { void vaciar(canciones); } }, 'Vaciar papelera (' + canciones.length + ')')] : []));
    filas.replaceChildren(...(canciones.length ? canciones.map(c => el('p', {},
      el('b', {}, c.titulo), c.artista ? ' · ' + c.artista + ' ' : ' ',
      el('button', {
        type: 'button', onclick: () => {
          const rr = llamar({ accion: 'restaurar', id: c.id });
          if (!rr.ok) { msg.textContent = 'No se pudo restaurar: ' + porque(rr); return; }
          recargar();
          pintar(canciones.filter(x => x.id !== c.id));
          exito();
        }
      }, 'Restaurar'))) : [el('p', { className: 'pista-ayuda' }, 'La papelera está vacía.')]));
  };
  const enPapelera = r.ok && Array.isArray(r.j['canciones']) ? r.j['canciones'].filter(esCancion) : [];
  pintar(enPapelera);
  if (!r.ok) msg.textContent = 'No se pudo leer la papelera: ' + porque(r);
  abrirCapa('Papelera', [el('p', { className: 'pista-ayuda' }, 'Las canciones que mandas a la papelera siguen guardadas en este dispositivo. Aquí las restauras o la vacías.'), filas, acciones, msg], null);
}

function abrirAjustes(): void {
  const msg = el('p', { className: 'aviso-e' });
  const archivo = el('input', { type: 'file', accept: 'application/json,.json', hidden: true, onchange: () => { void leerCopia(archivo, msg); } });
  const dato = (k: 'nombre' | 'intro', etiqueta: string): HTMLLabelElement => {
    const entrada = el('input', {
      value: datos()[k] || '', onchange: () => {
        const antes = datos()[k] || '', nuevo = entrada.value.trim();
        const r = llamar({ accion: 'ajustes', nombre: k === 'nombre' ? nuevo : datos().nombre || '', intro: k === 'intro' ? nuevo : datos().intro || '' });
        if (!r.ok) { entrada.value = antes; msg.textContent = 'No se guardó: ' + porque(r); return; }
        msg.textContent = '';
        recargar();
        exito();
      }
    });
    return el('label', { className: 'campo' }, el('span', {}, etiqueta), entrada);
  };
  const ultima = el('p', { className: 'pista-ayuda', id: 'copia-ultima' }, textoUltimaCopia());
  abrirCapa('Ajustes', [
    el('div', { className: 'grupo' }, el('h3', {}, 'Página'), dato('nombre', 'Nombre'), dato('intro', 'Texto de presentación')),
    el('div', { className: 'grupo' }, el('h3', {}, 'Copia de seguridad'),
      el('p', {}, el('button', { type: 'button', onclick: () => descargarCopia(ultima) }, 'Descargar copia'), ' ',
        el('button', { type: 'button', onclick: () => archivo.click() }, 'Importar copia'), archivo),
      ultima,
      el('p', { className: 'pista-ayuda' }, 'Importar suma y actualiza canciones; nunca quita ninguna.')),
    el('div', { className: 'grupo' }, el('h3', {}, 'Papelera'),
      el('p', {}, el('button', { type: 'button', onclick: abrirPapelera }, 'Ver papelera'))),
    el('div', { className: 'grupo' }, el('h3', {}, 'Salir'),
      el('p', {}, el('button', { type: 'button', onclick: salir }, 'Volver a la página'))),
    msg
  ], null);
}

/** Arranca el editor si la URL trae ?editar y este dispositivo es del dueño. Si no, no hace nada. */
export function iniciarEditor(): void {
  addEventListener('beforeunload', e => { if (sinGuardar()) e.preventDefault(); });   // «atrás», recargar o cerrar la pestaña
  if (!modoEditor) return;
  document.documentElement.dataset['modo'] = 'editor';       // el CSS lo usa para darle al editor su propio aspecto (taller, no repertorio)
  document.addEventListener('click', e => { const b = e.target instanceof Element ? e.target.closest('button') : null; if (b) ultimoBoton = b; }, true);
  requerir('editor').replaceChildren(el('div', { className: 'ebarra' },
    el('button', { type: 'button', id: 'e-salir', title: 'Volver a la página (sigues con tu sesión)', onclick: salir }, '← Salir'),
    el('b', { id: 'e-titulo' }, 'Editor'),
    el('span', { id: 'estado', className: 'estado', 'aria-live': 'polite' }, 'Listo'),
    el('button', { type: 'button', onclick: abrirAjustes }, 'Ajustes'),
    el('button', { type: 'button', className: 'primario', onclick: () => abrirForm(null) }, '+ Nueva')));
  ganchos.acciones = i => el('div', { className: 'fila-acciones' }, el('button', { type: 'button', onclick: () => { const c = datos().canciones[i]; if (c) abrirForm(c); } }, 'Editar'));
  renderLista();
  // Numera por posición en la lista que ves (si filtras o buscas, vuelve a contar desde 1)
  const lista = requerir('lista'), numerar = (): void => lista.querySelectorAll<HTMLElement>('.fila').forEach((f, k) => { f.dataset['n'] = String(k + 1); });
  new MutationObserver(numerar).observe(lista, { childList: true });
  numerar();
}
