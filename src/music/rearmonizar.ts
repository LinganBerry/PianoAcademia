/**
 * Rearmonizar (motor, sin DOM): dado un acorde y el siguiente, sugiere cómo adornarlo o prepararlo, con la razón y las notas para el piano.
 * Va por niveles (1 adornos → 5 ciclos y bajo caminando). Solo muestra ideas: NUNCA cambia tus canciones.
 * Las reglas vienen de Jangle (https://github.com/sanhuaaan/jangle, licencia MIT, © 2026 Javier San Juan), adaptadas: usan la librería
 * Tonal que ya tiene la página (sin dependencias nuevas), los textos hablan de piano y cada regla pertenece a un nivel.
 * Este archivo no importa nada de runtime: Tonal llega por parámetro (`motor(T)`), así los tests lo importan directo con Node.
 */
import { esAcorde } from './transponer.ts';
import type { TonalLib } from '../types';

export interface NivelRearm { n: number; nombre: string; texto: string; reglas: readonly string[] }
/** Un acorde ya leído por Tonal (solo los que tienen raíz). */
export interface AcordeLeido { tonic: string; symbol: string; intervals: string[]; notes: string[] }
interface Resultado { chords: string[]; why: string }
interface Regla { id: string; name: string; apply: (c: AcordeLeido, next: AcordeLeido | null, key: number) => Resultado | null }
export interface Idea { id: string; nivel: number; regla: string; acordes: string[]; porque: string; notas: string[][]; puntaje: number; motivos: string[]; orden: number }
export interface MotorRearm {
  opciones(simbolos: readonly string[], nivel: number, tono?: string, acumular?: boolean): Idea[][];
  midis(simbolo: string, octava?: number): number[];
  llaveDe(tono: string | undefined, progresion: ReadonlyArray<AcordeLeido | null>): number;
  detectKey(progresion: ReadonlyArray<AcordeLeido | null>): number;
  RULES: readonly Regla[];
}

const NOTES = ['C', 'C#', 'D', 'Eb', 'E', 'F', 'F#', 'G', 'Ab', 'A', 'Bb', 'B'];   // cómo se escribe cada sonido en los acordes que se sugieren
const KEYS = ['C', 'Db', 'D', 'Eb', 'E', 'F', 'F#', 'G', 'Ab', 'A', 'Bb', 'B'];    // nombre de la tonalidad mayor
const MAJOR_STEPS = [0, 2, 4, 5, 7, 9, 11];
type CalidadGrado = 'maj' | 'min' | 'dim';
const DEGREE_QUALITY: readonly CalidadGrado[] = ['maj', 'min', 'min', 'maj', 'maj', 'min', 'dim'];
const DEGREE_SUFFIX: Record<CalidadGrado, string> = { maj: '', min: 'm', dim: 'dim' };
const ROMAN = ['I', 'ii', 'iii', 'IV', 'V', 'vi', 'vii°'];
const noteName = (chroma: number): string => NOTES[((chroma % 12) + 12) % 12] ?? 'C';

// Las notas propias del tono se escriben con su letra (en Mi: G# y D#, no Ab y Eb; en Re♭: Gb, no F#), y también la 4.ª aumentada,
// la de los dominantes de paso. El resto queda como en NOTES. Se evitan B#, E#, Cb, Fb y las dobles alteraciones.
const LETRAS = 'CDEFGAB', PC_LETRA = [0, 2, 4, 5, 7, 9, 11];
function nombresDelTono(tono: string): Map<number, string> {
  const m = /^([A-G])([#♯b♭]?)(m?)/.exec(tono), out = new Map<number, string>();
  if (!m) return out;
  const l0 = LETRAS.indexOf(m[1] ?? 'C'), base = (PC_LETRA[l0] ?? 0) + (/[#♯]/.test(m[2] ?? '') ? 1 : m[2] ? -1 : 0);
  const pasos: ReadonlyArray<readonly [number, number]> = m[3]
    ? [[0, 0], [1, 2], [2, 3], [3, 5], [4, 7], [5, 8], [6, 10], [3, 6]]
    : [[0, 0], [1, 2], [2, 4], [3, 5], [4, 7], [5, 9], [6, 11], [3, 6]];
  for (const [grado, semis] of pasos) {
    const l = (l0 + grado) % 7, pc = (base + semis + 12) % 12, alt = ((pc - (PC_LETRA[l] ?? 0) + 18) % 12) - 6;
    const nombre = (LETRAS[l] ?? 'C') + (alt === 1 ? '#' : alt === -1 ? 'b' : '');
    if (Math.abs(alt) <= 1 && !/^(B#|E#|Cb|Fb)$/.test(nombre)) out.set(pc, nombre);
  }
  return out;
}
const segunTono = (texto: string, nombres: Map<number, string>): string =>
  texto.replace(/(^|[^A-Za-zÀ-ÿ])([A-G][#b][^\s,.;:()«»]*)/g, (_todo, previo: string, t: string) => previo + (esAcorde(t)   // sin «lookbehind»: Safari anterior a 16.4 no lo entiende
    ? t.replace(/(^|\/)([A-G])([#b])/g, (_m, antes: string, l: string, a: string) => antes + (nombres.get(((PC_LETRA[LETRAS.indexOf(l)] ?? 0) + (a === '#' ? 1 : 11)) % 12) ?? l + a))
    : t));

// Cada regla pertenece a un nivel; en cada nivel solo salen las suyas, para aprender de a poco.
export const NIVELES: readonly NivelRearm[] = [
  { n: 1, nombre: 'Adornos', texto: 'El mismo acorde con una nota más: add9, sus2, sus4 y sexta.', reglas: ['ninth', 'sus2', 'sus4', 'sixth'] },
  { n: 2, nombre: 'Más color y notas de paso', texto: 'Séptimas, un disminuido entre dos acordes, el relativo y el mediante.', reglas: ['seventh', 'dimPassing', 'diatonicPassing', 'relative', 'mediant'] },
  { n: 3, nombre: 'Dominantes y ii-V', texto: 'Acordes que preparan al siguiente: dominante secundario, ii-V y líneas.', reglas: ['secondaryDominant', 'iiV', 'secondaryIIV', 'dominantNine', 'dominantColor', 'alteredDominant', 'minorLine', 'majorLine'] },
  { n: 4, nombre: 'Prestados y sustitutos', texto: 'Menor prestado, puerta trasera, tritono y otros sustitutos.', reglas: ['modalInterchange', 'plagalMinor', 'backdoor', 'tritone', 'tritoneIIV', 'chromaticApproach', 'rootlessDominant', 'dimDominant', 'lydianDominant'] },
  { n: 5, nombre: 'Ciclos y bajo caminando', texto: 'Cadenas de dominantes que caen por quintas y bajos que caminan hacia el siguiente acorde con inversiones (C/E, G/B, C/G), muy usados en gospel y alabanza.', reglas: ['backCycle', 'bassWalk', 'bassDown', 'bassFifth', 'bassPedal'] },
  { n: 6, nombre: 'Groove: blues, boogie y merengue', texto: 'Para tocar con ritmo: el I7 del blues, la mano izquierda del boogie-woogie, el turnaround, y los vaivenes y bajos del merengue. Úsalo solo o sumado a los demás.', reglas: ['bluesDominant', 'boogieShuffle', 'bluesTurnaround', 'bluesSlide', 'mixolydianVamp', 'tonicDominantVamp', 'rootFifthBass'] }
];
export const nivelDe = (id: string): number => NIVELES.find(x => x.reglas.includes(id))?.n ?? 0;

export function motor(T: TonalLib): MotorRearm {
  const { Chord, Note } = T;
  const chroma = (n: string): number => Note.chroma(n) ?? 0;
  const up = (note: string, semis: number): string => noteName(chroma(note) + semis);
  const isDominant = (c: AcordeLeido): boolean => c.intervals.includes('3M') && c.intervals.includes('7m');
  const isMajorish = (c: AcordeLeido): boolean => c.intervals.includes('3M') && !c.intervals.includes('7m');
  const isMinorish = (c: AcordeLeido): boolean => c.intervals.includes('3m') && !c.intervals.includes('5d');
  const isDim = (c: AcordeLeido): boolean => c.intervals.includes('5d');
  const isTriad = (c: AcordeLeido): boolean => c.intervals.length === 3;       // las reglas de adorno solo entran donde hay sitio libre
  const isSeventh = (c: AcordeLeido): boolean => c.intervals.length === 4;
  const qualityOf = (c: AcordeLeido): 'dom' | 'dim' | 'min' | 'maj' => (isDominant(c) ? 'dom' : isDim(c) ? 'dim' : c.intervals.includes('3m') ? 'min' : 'maj');
  const degreeIn = (key: number, tonic: string): number => MAJOR_STEPS.indexOf((chroma(tonic) - key + 12) % 12);
  const diatonicChord = (key: number, deg: number): string => noteName(key + (MAJOR_STEPS[deg] ?? 0)) + DEGREE_SUFFIX[DEGREE_QUALITY[deg] ?? 'maj'];
  const leer = (s: string): AcordeLeido | null => { const c = Chord.get(s); return c.empty || !c.tonic ? null : { tonic: c.tonic, symbol: c.symbol, intervals: c.intervals, notes: c.notes }; };

  // Tonalidad mayor que mejor encaja con la progresión (croma de la tónica). En empate gana el tono del primer acorde.
  function detectKey(progression: ReadonlyArray<AcordeLeido | null>): number {
    const ps = progression.filter((c): c is AcordeLeido => c !== null);
    let best = 0, bestScore = -1;
    const p0 = ps[0], first = !p0 ? -1 : (chroma(p0.tonic) + (qualityOf(p0) === 'min' ? 3 : 0)) % 12;
    for (let k = 0; k < 12; k++) {
      let score = 0;
      for (const c of ps) {
        const deg = degreeIn(k, c.tonic);
        if (deg === -1) continue;
        const q = qualityOf(c), esperada = DEGREE_QUALITY[deg];
        score += q === esperada || (q === 'dom' && deg === 4) ? 2 : 1;
      }
      if (score > bestScore || (score === bestScore && k === first)) { bestScore = score; best = k; }
    }
    return best;
  }
  // Si la canción dice su tono, manda ese (un tono menor se lee en su relativo mayor, como hace la página).
  function llaveDe(tono: string | undefined, progression: ReadonlyArray<AcordeLeido | null>): number {
    const raiz = tono ? String(tono).replace(/m.*$/, '') : '';
    const t = raiz ? Note.get(raiz) : null;
    if (t && !t.empty && /^[A-G]/.test(String(tono))) return ((t.chroma ?? 0) + (/^[A-G][#b]?m(?!aj)/.test(String(tono)) ? 3 : 0)) % 12;
    return detectKey(progression);
  }

  const RULES: Regla[] = [
    { id: 'tritone', name: 'Sustitución de tritono', apply: c => {
      if (!isDominant(c)) return null;
      const sub = up(c.tonic, 6) + '7';
      return { chords: [sub], why: `${sub} comparte con ${c.symbol} el tritono ${up(c.tonic, 4)}–${up(c.tonic, 10)} (3ª y 7ª), que es lo que pide resolver: ambos dominantes resuelven en el mismo sitio.` };
    } },
    { id: 'relative', name: 'Relativo', apply: c => {
      if (isMajorish(c)) {
        const sub = up(c.tonic, 9) + 'm';
        return { chords: [sub], why: `${sub} es el relativo menor de ${c.symbol}: comparten ${c.tonic} y ${up(c.tonic, 4)}, así que cumple la misma función con color menor.` };
      }
      if (isMinorish(c)) {
        const sub = up(c.tonic, 3);
        return { chords: [sub], why: `${sub} es el relativo mayor de ${c.symbol}: comparten ${up(c.tonic, 3)} y ${up(c.tonic, 7)}, así que cumple la misma función con color mayor.` };
      }
      return null;
    } },
    { id: 'secondaryDominant', name: 'Dominante secundario', apply: c => {
      const v7 = up(c.tonic, 7) + '7';
      return { chords: [v7, c.symbol], why: `${v7} es el V7 de ${c.symbol}: un dominante prestado que crea tensión y resuelve directamente sobre él.` };
    } },
    { id: 'iiV', name: 'Inserción ii-V', apply: c => {
      if (!isDominant(c)) return null;
      const ii = up(c.tonic, 7) + 'm7';
      return { chords: [ii, c.symbol], why: `${ii} es el ii asociado a ${c.symbol}: convierte el dominante suelto en una cadencia ii–V completa, el giro más común del jazz.` };
    } },
    { id: 'dimPassing', name: 'Disminuido de paso', apply: (c, next) => {
      if (!next) return null;
      const gap = (chroma(next.tonic) - chroma(c.tonic) + 12) % 12;
      if (gap !== 2 && gap !== 10) return null;     // solo el tono entero (arriba o abajo)
      const dim = up(c.tonic, gap === 2 ? 1 : 11) + 'dim7';
      return { chords: [c.symbol, dim], why: `${dim} rellena cromáticamente el paso entre ${c.symbol} y ${next.symbol}: el bajo ${gap === 2 ? 'sube' : 'baja'} por semitonos y la sonoridad disminuida empuja hacia ${next.symbol}.` };
    } },
    { id: 'diatonicPassing', name: 'Paso diatónico', apply: (c, next, key) => {
      if (!next) return null;
      const degC = degreeIn(key, c.tonic), degN = degreeIn(key, next.tonic);
      if (degC === -1 || degN === -1) return null;
      const diff = (degN - degC + 7) % 7;
      if (diff !== 2 && diff !== 5) return null;     // solo saltos de tercera
      const mid = (degC + (diff === 2 ? 1 : -1) + 7) % 7;
      const midChord = diatonicChord(key, mid);
      return { chords: [c.symbol, midChord], why: `${midChord} es el ${ROMAN[mid]} de ${KEYS[key]} mayor: une ${c.symbol} y ${next.symbol} ${diff === 2 ? 'subiendo' : 'bajando'} grado a grado por la escala, sin salir de la tonalidad.` };
    } },
    { id: 'modalInterchange', name: 'Intercambio modal', apply: c => {
      if (!isMajorish(c)) return null;
      return { chords: [c.tonic + 'm'], why: `${c.tonic}m está prestado del modo menor paralelo: mismo centro tonal (${c.tonic}) con la tercera menor, que oscurece el color sin romper la progresión.` };
    } },
    { id: 'mediant', name: 'Mediante', apply: c => {
      if (!isMajorish(c) || !isTriad(c)) return null;
      const sub = up(c.tonic, 4) + 'm';
      return { chords: [sub], why: `${sub} comparte dos de las tres notas de ${c.symbol} (${up(c.tonic, 4)} y ${up(c.tonic, 7)}) y deja fuera la fundamental: hace el mismo papel con el suelo quitado, así que suena a lo mismo pero sin cerrar.` };
    } },
    { id: 'rootlessDominant', name: 'Dominante sin fundamental', apply: c => {
      if (!isDominant(c)) return null;
      const sub = up(c.tonic, 4) + 'm7b5';
      return { chords: [sub], why: `${sub} (${up(c.tonic, 4)} ${up(c.tonic, 7)} ${up(c.tonic, 10)} ${up(c.tonic, 2)}) es ${c.tonic}9 quitándole el ${c.tonic}: mismo tritono, misma resolución, pero el bajo queda libre para hacer otra cosa.` };
    } },
    { id: 'dimDominant', name: 'Disminuido dominante', apply: c => {
      if (!isDominant(c)) return null;
      const sub = up(c.tonic, 4) + 'dim7';
      return { chords: [sub], why: `${sub} es ${c.tonic}7b9 sin la fundamental: conserva el tritono ${up(c.tonic, 4)}–${up(c.tonic, 10)} y le añade la novena menor (${up(c.tonic, 8)}), que aprieta la resolución. Tira más que ${c.symbol}, sobre todo hacia un menor.` };
    } },
    { id: 'seventh', name: 'Séptima diatónica', apply: (c, _next, key) => {
      if (!isTriad(c)) return null;
      if (isMinorish(c)) return { chords: [c.tonic + 'm7'], why: `${c.tonic}m7 le añade la 7ª menor (${up(c.tonic, 10)}): mismo sitio y misma función, con una nota más que rellena el acorde sin ensuciarlo.` };
      if (!isMajorish(c)) return null;
      const dom = degreeIn(key, c.tonic) === 4;     // el V pide séptima menor, no mayor
      const sub = c.tonic + (dom ? '7' : 'maj7');
      return { chords: [sub], why: dom
        ? `${sub} le añade la 7ª menor (${up(c.tonic, 10)}): como V de ${KEYS[key]} mayor, esa nota forma con la tercera el tritono que pide resolver a la tónica.`
        : `${sub} le añade la 7ª mayor (${up(c.tonic, 11)}): el acorde se queda flotando en vez de cerrar, que es de donde sale el color de balada.` };
    } },
    { id: 'sixth', name: 'Sexta', apply: c => {
      if (!isTriad(c) && !isSeventh(c)) return null;
      if (isMajorish(c)) return { chords: [c.tonic + '6'], why: `${c.tonic}6 pone la 6ª (${up(c.tonic, 9)}) donde iría la séptima: rellena igual que un maj7 pero sin sonar a jazz, y cierra bien porque no deja tensión pendiente.` };
      if (isMinorish(c)) return { chords: [c.tonic + 'm6'], why: `${c.tonic}m6 sube la 6ª mayor (${up(c.tonic, 9)}) sobre el menor: es un menor más abierto, sin la caída del m7. Ojo, esa nota puede salirse de la tonalidad.` };
      return null;
    } },
    { id: 'ninth', name: 'Novena', apply: c => {
      const nine = up(c.tonic, 2);
      const add = (suffix: string, texto: string): Resultado => ({ chords: [c.tonic + suffix], why: texto });
      if (isTriad(c) && isMajorish(c)) return add('add9', `${c.tonic}add9 añade la 9ª (${nine}) sin tocar la séptima: es la nota que hace que un acorde suene a canción de verdad y no a manual de acordes.`);
      if (isTriad(c) && isMinorish(c)) return add('madd9', `${c.tonic}madd9 añade la 9ª (${nine}) al menor sin séptima: queda transparente, con menos peso que un ${c.tonic}m9 pero con el mismo aire.`);
      if (!isSeventh(c)) return null;
      if (isMinorish(c)) return add('m9', `${c.tonic}m9 apila la 9ª (${nine}) sobre ${c.symbol}: el menor con séptima gana altura sin cambiar de función.`);
      if (isMajorish(c) && c.intervals.includes('7M')) return add('maj9', `${c.tonic}maj9 apila la 9ª (${nine}) sobre ${c.symbol}: la extensión más suave que admite un maj7.`);
      return null;
    } },
    { id: 'dominantColor', name: 'Tensión del dominante', apply: c => {
      if (!isDominant(c) || !isSeventh(c)) return null;
      return { chords: [c.tonic + '13'], why: `${c.tonic}13 le pone la 13ª (${up(c.tonic, 9)}) a ${c.symbol}: la tensión más dulce del dominante, la que se usa cuando se quiere color pero no que suene alterado.` };
    } },
    { id: 'alteredDominant', name: 'Dominante alterado', apply: (c, next) => {
      if (!isDominant(c) || !isSeventh(c)) return null;
      if (next && isMinorish(next)) return { chords: [c.tonic + '7b9'], why: `${c.tonic}7b9 añade la 9ª menor (${up(c.tonic, 1)}): pertenece a la escala del menor al que resuelve, así que aprieta la caída hacia ${next.symbol} en vez de suavizarla.` };
      return { chords: [c.tonic + '7#9'], why: `${c.tonic}7#9 hace sonar a la vez la tercera mayor (${up(c.tonic, 4)}) y la menor (${up(c.tonic, 3)}): el acorde de Hendrix, tensión de blues sin salirse del dominante.` };
    } },
    { id: 'sus4', name: 'Retardo sus4', apply: c => {
      const suspended = isDominant(c) && isSeventh(c) ? c.tonic + '7sus4'
        : (isTriad(c) || isSeventh(c)) && (isMajorish(c) || isMinorish(c)) ? c.tonic + 'sus4' : null;
      if (!suspended) return null;
      return { chords: [suspended, c.symbol], why: `${suspended} retrasa la tercera: en su lugar suena la 4ª (${up(c.tonic, 5)}), que cae a ella al llegar ${c.symbol}. El acorde llega dos veces, primero pendiente y luego resuelto.` };
    } },
    { id: 'sus2', name: 'Suspensión sus2', apply: c => {
      if (!isTriad(c) || !(isMajorish(c) || isMinorish(c))) return null;
      return { chords: [c.tonic + 'sus2'], why: `${c.tonic}sus2 quita la tercera y pone la 2ª (${up(c.tonic, 2)}): el acorde se queda sin género, ni mayor ni menor, y deja que sea la melodía la que diga cuál de los dos es.` };
    } },
    { id: 'backdoor', name: 'Dominante de puerta trasera', apply: c => {
      if (!isMajorish(c)) return null;
      const sub = up(c.tonic, 10) + '7';
      return { chords: [sub, c.symbol], why: `${sub} es el bVII7 prestado del modo menor: no es el V de ${c.symbol}, pero resuelve igual porque su ${up(c.tonic, 8)} baja al ${up(c.tonic, 7)} y su ${up(c.tonic, 5)} al ${up(c.tonic, 4)}. Es la puerta de atrás del soul.` };
    } },
    { id: 'chromaticApproach', name: 'Aproximación cromática', apply: c => {
      const sub = up(c.tonic, 1) + '7';
      return { chords: [sub, c.symbol], why: `${sub} es el dominante que está justo un semitono por encima de ${c.symbol}, o sea el sustituto de tritono de su V: entra deslizándose desde arriba en vez de saltar desde la quinta.` };
    } },
    { id: 'plagalMinor', name: 'Subdominante menor', apply: c => {
      if (!isMajorish(c)) return null;
      const sub = up(c.tonic, 5) + 'm';
      return { chords: [sub, c.symbol], why: `${sub} es el IV menor prestado del modo menor: su ${up(c.tonic, 8)} baja medio tono al ${up(c.tonic, 7)} de ${c.symbol}. Ese medio tono es el giro agridulce que cierra media discografía de los sesenta.` };
    } },
    { id: 'secondaryIIV', name: 'ii-V secundario', apply: c => {
      const ii = up(c.tonic, 2) + (isMinorish(c) ? 'm7b5' : 'm7'), v = up(c.tonic, 7) + '7';
      return { chords: [ii, v, c.symbol], why: `${ii} y ${v} son el ii–V propio de ${c.symbol}: en vez de llegar de golpe, el acorde se prepara con su cadencia prestada. Sirve para convertir un compás quieto en tres acordes.` };
    } },
    { id: 'backCycle', name: 'Ciclo de dominantes', apply: c => {
      const v2 = up(c.tonic, 2) + '7', v1 = up(c.tonic, 7) + '7';
      return { chords: [v2, v1, c.symbol], why: `${v2} es el V de ${v1}, y ${v1} es el V de ${c.symbol}: dos dominantes seguidos que caen de quinta en quinta hasta llegar a ${c.symbol}. Cada acorde empuja al siguiente, y el que llega se siente como la meta.` };
    } },
    { id: 'bassWalk', name: 'Bajo caminando', apply: (c, next) => {
      if (!next || !isMajorish(c) || !isTriad(c)) return null;
      if ((chroma(next.tonic) - chroma(c.tonic) + 12) % 12 !== 5) return null;   // solo hacia el acorde de una cuarta arriba (I → IV)
      const tercera = up(c.tonic, 4), sub = c.tonic + '/' + tercera;
      return { chords: [c.symbol, sub], why: `${sub} es el mismo ${c.symbol} con su 3ª (${tercera}) en el bajo: el bajo camina ${c.tonic} → ${tercera} → ${next.tonic} por grados y llega a ${next.symbol} sin dar un salto. El acorde casi no cambia; cambia el movimiento de abajo.` };
    } },
    { id: 'bassDown', name: 'Bajo que baja (I → V/3 → vi)', apply: (c, next) => {
      if (!next || !isMajorish(c) || !isTriad(c) || !isMinorish(next) || !isTriad(next)) return null;
      if ((chroma(next.tonic) - chroma(c.tonic) + 12) % 12 !== 9) return null;   // solo hacia el relativo menor (vi)
      const v = up(c.tonic, 7), sensible = up(c.tonic, 11), sub = v + '/' + sensible;
      return { chords: [c.symbol, sub], why: `${sub} es el ${v} con su 3ª (${sensible}) en el bajo: el bajo baja ${c.tonic} → ${sensible} → ${next.tonic} por grados y llega a ${next.symbol} sin saltos. Es la inversión que más se oye en alabanza para bajar al vi.` };
    } },
    { id: 'bassFifth', name: 'Quinta en el bajo (IV → I/5 → V)', apply: (c, next) => {
      if (!next || !isMajorish(c) || !isTriad(c) || !isMajorish(next) || !isTriad(next)) return null;
      if ((chroma(next.tonic) - chroma(c.tonic) + 12) % 12 !== 2) return null;   // IV → V
      const tonica = up(c.tonic, 7), sub = tonica + '/' + next.tonic;
      return { chords: [c.symbol, sub], why: `${sub} es el ${tonica} con su 5ª (${next.tonic}) en el bajo: el bajo sube ${c.tonic} → ${next.tonic} y se queda en la nota del siguiente acorde. Suena a "ya casi llegamos" antes de ${next.symbol}.` };
    } },
    { id: 'bassPedal', name: 'Pedal en el bajo (I → IV/I)', apply: (c, next) => {
      if (!next || !isMajorish(c) || !isTriad(c) || !isMajorish(next) || !isTriad(next)) return null;
      if ((chroma(next.tonic) - chroma(c.tonic) + 12) % 12 !== 5) return null;   // solo hacia el acorde de una cuarta arriba (I → IV)
      const sub = next.tonic + '/' + c.tonic;
      return { chords: [c.symbol, sub], why: `${sub} es el ${next.symbol} con ${c.tonic} en el bajo: el bajo no se mueve y solo cambian los acordes de arriba. Es un pedal: da calma y mantiene la tonalidad firme.` };
    } },
    { id: 'minorLine', name: 'Línea cromática interna', apply: c => {
      if (!isMinorish(c) || !(isTriad(c) || isSeventh(c))) return null;
      return { chords: [c.tonic + 'm', c.tonic + 'mMaj7', c.tonic + 'm7', c.tonic + 'm6'], why: `El acorde no cambia: baja una voz por dentro, ${c.tonic} → ${up(c.tonic, 11)} → ${up(c.tonic, 10)} → ${up(c.tonic, 9)}. El paso raro es ${c.tonic}mMaj7, y es justo el que hace la gracia.` };
    } },
    { id: 'majorLine', name: 'Línea hacia el IV', apply: (c, next) => {
      if (!next || !isMajorish(c) || !isTriad(c)) return null;
      if ((chroma(next.tonic) - chroma(c.tonic) + 12) % 12 !== 5) return null;
      return { chords: [c.symbol, c.tonic + 'maj7', c.tonic + '7'], why: `Camino a ${next.symbol}: mientras el acorde se queda quieto, una voz baja ${c.tonic} → ${up(c.tonic, 11)} → ${up(c.tonic, 10)}, y al llegar a ${c.tonic}7 ya es el V de ${next.symbol}, así que la resolución cae sola.` };
    } },
    // --- jazz: más color y más sustitutos (niveles 3 y 4) ---
    { id: 'dominantNine', name: 'Dominante con novena', apply: c => {
      if (!isDominant(c) || !isSeventh(c)) return null;
      return { chords: [c.tonic + '9'], why: `${c.tonic}9 suma la 9ª (${up(c.tonic, 2)}) a ${c.symbol}: el dominante más lleno y más de piano, el que suena en el jazz, el funk y el boogie cuando el 7 solo se queda corto.` };
    } },
    { id: 'tritoneIIV', name: 'ii–V de tritono', apply: c => {
      if (!(isMajorish(c) || isMinorish(c) || isDominant(c))) return null;
      const ii = up(c.tonic, 2) + (isMinorish(c) ? 'm7b5' : 'm7'), sub = up(c.tonic, 1) + '7';
      return { chords: [ii, sub, c.symbol], why: `${ii} – ${sub} – ${c.symbol} es el ii–V de ${c.symbol} con el V cambiado por su sustituto de tritono: el bajo baja por semitonos (${up(c.tonic, 2)} → ${up(c.tonic, 1)} → ${c.tonic}), una de las líneas más jazz que hay.` };
    } },
    { id: 'lydianDominant', name: 'Dominante lidio', apply: c => {
      if (!isDominant(c) || !isSeventh(c)) return null;
      return { chords: [c.tonic + '7#11'], why: `${c.tonic}7#11 pone la 11ª aumentada (${up(c.tonic, 6)}) en ${c.symbol}: es el dominante que no pide resolver de quinta, el color de los sustitutos de tritono y del IV7 del blues. Brilla sin la tensión de un 7b9.` };
    } },
    // --- groove: blues, boogie-woogie y merengue (nivel 6) ---
    { id: 'bluesDominant', name: 'Acorde de blues (I7 / IV7)', apply: (c, _next, key) => {
      const deg = degreeIn(key, c.tonic);
      if (!isTriad(c) || !isMajorish(c) || (deg !== 0 && deg !== 3)) return null;
      const grado = deg === 0 ? 'I' : 'IV';
      return { chords: [c.tonic + '7'], why: `${c.tonic}7 pone la 7ª menor (${up(c.tonic, 10)}) en el ${grado}: en el blues y el boogie todos los acordes son dominantes, y el ${grado}7 no cierra: deja el groove girando.` };
    } },
    { id: 'boogieShuffle', name: 'Mano izquierda de boogie', apply: (c, _next, key) => {
      const deg = degreeIn(key, c.tonic);
      if ((deg !== 0 && deg !== 3 && deg !== 4) || !((isTriad(c) && isMajorish(c)) || (isDominant(c) && isSeventh(c)))) return null;
      const t = c.tonic;
      return { chords: [t, t + '6', t + '7', t + '6'], why: `Es el motor del boogie-woogie: la mano izquierda se mueve sobre ${t} con la quinta (${up(t, 7)}), la 6ª (${up(t, 9)}), la 7ª menor (${up(t, 10)}) y otra vez la 6ª. Se oye ${t} → ${t}6 → ${t}7 → ${t}6; tócalo en corcheas con swing.` };
    } },
    { id: 'bluesTurnaround', name: 'Turnaround de blues', apply: (c, _next, key) => {
      if (degreeIn(key, c.tonic) !== 0 || !((isTriad(c) && isMajorish(c)) || (isDominant(c) && isSeventh(c)))) return null;
      const t = c.tonic, vi = up(t, 9) + '7', ii = up(t, 2) + '7', v = up(t, 7) + '7';
      return { chords: [t + '7', vi, ii, v], why: `${t}7 → ${vi} → ${ii} → ${v} es el giro de los últimos compases del blues y del boogie: cada dominante cae una quinta sobre el siguiente (${vi} → ${ii} → ${v}) y ${v} te devuelve al ${t} del principio, así la vuelta nunca se acaba.` };
    } },
    { id: 'bluesSlide', name: 'Deslizamiento IV → #IV° → I/5', apply: (c, next, key) => {
      if (!next || degreeIn(key, c.tonic) !== 3 || !(isMajorish(c) || isDominant(c)) || !isMajorish(next)) return null;
      if ((chroma(next.tonic) - chroma(c.tonic) + 12) % 12 !== 7) return null;   // solo IV → I
      const iv = c.tonic + '7', paso = up(c.tonic, 1) + 'dim7', quinta = up(next.tonic, 7), fin = next.tonic + '/' + quinta;
      return { chords: [iv, paso, fin], why: `${iv} → ${paso} → ${fin}: el bajo sube por semitonos ${c.tonic} → ${up(c.tonic, 1)} → ${quinta} y cae en ${next.symbol} con su quinta abajo. Es el deslizamiento clásico del blues y el gospel para ir del IV al I.` };
    } },
    { id: 'mixolydianVamp', name: 'Vaivén mixolidio (I–bVII)', apply: (c, _next, key) => {
      if (degreeIn(key, c.tonic) !== 0 || !((isTriad(c) && isMajorish(c)) || (isDominant(c) && isSeventh(c)))) return null;
      const b7 = up(c.tonic, 10);
      return { chords: [c.symbol, b7], why: `${c.symbol} y ${b7} (el bVII) se alternan sobre el mismo suelo y dan el sonido mixolidio, el del funk, el gospel y el rock de groove. No hay cadencia: el acorde da vueltas y manda el ritmo.` };
    } },
    { id: 'tonicDominantVamp', name: 'Vaivén tónica–dominante', apply: (c, _next, key) => {
      if (degreeIn(key, c.tonic) !== 0 || !((isTriad(c) && isMajorish(c)) || (isDominant(c) && isSeventh(c)))) return null;
      const v = up(c.tonic, 7) + '7';
      return { chords: [c.symbol, v], why: `${c.symbol} → ${v}: la tónica y su dominante yendo y viniendo, un motor armónico muy típico del merengue. ${c.tonic} es la casa y ${v} la tensión; al cambiar de uno a otro en cada compás, el baile no se detiene.` };
    } },
    { id: 'rootFifthBass', name: 'Bajo de merengue (fundamental–quinta)', apply: c => {
      const dom = isDominant(c) && isSeventh(c);
      if (!dom && !(isTriad(c) && (isMajorish(c) || isMinorish(c)))) return null;
      const quinta = up(c.tonic, 7), sub = c.tonic + (dom ? '7' : isMinorish(c) ? 'm' : '') + '/' + quinta;
      return { chords: [c.symbol, sub], why: `${sub} es ${c.symbol} con la quinta (${quinta}) en el bajo: la mano izquierda alterna ${c.tonic} y ${quinta}, el paso de bajo del merengue, la bachata y mucha música de baile. El acorde casi no cambia; cambia el balanceo de abajo.` };
    } }
  ];

  // Para cada acorde (los que no se pueden leer, como N.C., no llevan sugerencias): las opciones de ese nivel, sin repetir y sin lo que no cambie nada.
  // acumular = true: también salen las ideas de los niveles anteriores (para ver todo hasta ese nivel, por ejemplo jazz = niveles 1 a 4).
  function opciones(simbolos: readonly string[], nivel: number, tono?: string, acumular = false): Idea[][] {
    const cs = simbolos.map(leer);
    const key = llaveDe(tono, cs);
    const nombres = nombresDelTono(tono || NOTES[key] || 'C');
    const actual = NIVELES.find(x => x.n === nivel) ?? NIVELES[0];
    if (!actual) return [];
    const ids = acumular ? NIVELES.filter(x => x.n <= actual.n).flatMap(x => x.reglas) : actual.reglas;
    const delNivel = ids.map(id => RULES.find(r => r.id === id)).filter((r): r is Regla => r !== undefined);   // en el orden de los niveles: lo más simple primero
    const escalaDe = new Set(MAJOR_STEPS.map(s => (key + s) % 12));
    const croma = (s: string): number[] => Chord.get(s).notes.map(n => chroma(n));
    const raiz = (s: string): number => chroma(Chord.get(s).tonic ?? '');
    const dist = (a: number, b: number): number => { const d = Math.abs(a - b) % 12; return Math.min(d, 12 - d); };
    // Qué tan bien le queda una idea a este acorde en esta canción (0 a 7) y por qué: tonalidad, notas que conserva y hacia dónde empuja.
    function ajuste(c: AcordeLeido, previo: AcordeLeido | null, siguiente: AcordeLeido | null, acordes: readonly string[]): { puntaje: number; motivos: string[] } {
      const motivos: string[] = []; let p = 0;
      const cr = acordes.flatMap(croma), fuera = cr.filter(x => !escalaDe.has(x)).length;
      if (fuera === 0) { p += 2; motivos.push('Se queda dentro del tono'); } else if (fuera === 1) { p += 1; motivos.push('Una sola nota fuera del tono'); } else motivos.push('Sale del tono (color)');
      const comunes = croma(c.symbol).filter(x => cr.includes(x)).length;
      if (comunes >= 2) { p += 2; motivos.push('Conserva ' + comunes + ' notas del acorde'); } else if (comunes === 1) p += 1;
      if (siguiente) {
        const d = dist(raiz(acordes[acordes.length - 1] ?? ''), chroma(siguiente.tonic));
        if (d === 5) { p += 2; motivos.push('Resuelve hacia ' + siguiente.symbol); } else if (d <= 2) { p += 1; motivos.push('Se mueve poco hacia ' + siguiente.symbol); }
      }
      if (previo && dist(raiz(acordes[0] ?? ''), chroma(previo.tonic)) <= 2) p += 1;
      return { puntaje: p, motivos };
    }
    return cs.map((c, i) => {
      if (!c) return [];
      const vistas = new Set([c.symbol]), out: Idea[] = [];
      for (const rule of delNivel) {
        const r = rule.apply(c, cs[i + 1] ?? null, key);
        if (!r) continue;
        const clave = r.chords.join(' ');
        if (vistas.has(clave)) continue;
        vistas.add(clave);
        const { puntaje, motivos } = ajuste(c, cs[i - 1] ?? null, cs[i + 1] ?? null, r.chords);
        const acordes = r.chords.map(a => segunTono(a, nombres)), porque = segunTono(r.why, nombres);
        out.push({ id: rule.id, nivel: nivelDe(rule.id), regla: rule.name, acordes, porque, notas: acordes.map(s => Chord.get(s).notes), puntaje, motivos, orden: 0 });
      }
      // Las que mejor le quedan primero (a igual puntaje se conserva el orden de los niveles, lo más simple antes).
      out.forEach((o, k) => { o.orden = k; });
      out.sort((a, b) => b.puntaje - a.puntaje || a.orden - b.orden);
      return out;
    });
  }
  // Notas de un acorde como números MIDI subiendo desde la octava 3 (para oírlo en el piano).
  function midis(simbolo: string, octava = 3): number[] {
    const notas = Chord.get(simbolo).notes;
    let oct = octava, previo = -1;
    return notas.map(n => { const ch = chroma(n); if (previo >= 0 && ch <= previo) oct++; previo = ch; return Note.midi(n + oct) ?? 0; });
  }
  return { opciones, midis, llaveDe, detectKey, RULES };
}
