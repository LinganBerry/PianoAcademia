/** Teoría: nombres, grados y alturas. Funciones puras; la librería Tonal se la pasa quien llama. */
import type { IntervaloPartido, ParModo, ParOpcion, TonalNote } from '../types';

/** Una tónica por tono, con el nombre que se usa en la práctica (Db, Eb, F#, Ab, Bb), igual que en los retos. */
export const TONICAS: readonly string[] = ['C', 'Db', 'D', 'Eb', 'E', 'F', 'F#', 'G', 'Ab', 'A', 'Bb', 'B'];
/** Las otras escalas que de verdad se usan al piano: pentatónicas y blues (pop, gospel), menor armónica y melódica (clásico y jazz). */
export const OTRAS: readonly ParOpcion[] = [['major pentatonic', 'Pentatónica mayor'], ['minor pentatonic', 'Pentatónica menor'], ['blues', 'Blues'], ['harmonic minor', 'Menor armónica'], ['melodic minor', 'Menor melódica']];
export const MODOS: readonly ParModo[] = [['ionian', 'Jónico', 'mayor'], ['mixolydian', 'Mixolidio'], ['aeolian', 'Eólico', 'menor natural']];
export const TIPOS: readonly ParOpcion[] = [['', 'Mayor'], ['m', 'Menor'], ['dim', 'Disminuido'], ['aug', 'Aumentado'], ['sus2', 'Sus2'], ['sus4', 'Sus4'],
  ['maj7', 'Mayor 7'], ['7', 'Dominante 7'], ['m7', 'Menor 7'], ['m7b5', 'Semidisminuido'], ['dim7', 'Disminuido 7'], ['mMaj7', 'Menor con 7ª mayor'],
  ['6', 'Sexta'], ['m6', 'Menor 6'], ['add9', 'Add9'], ['9', 'Novena'], ['maj9', 'Mayor 9'], ['m9', 'Menor 9']];
/** Los pocos acordes extra que se usan de verdad (gospel, pop, jazz). */
export const MAS_ACORDES: readonly string[] = ['7sus4', '69', '11', 'm11', '13', 'maj13', '7b9', '7#9', '7#11', '7#5'];
export const ROM: readonly string[] = ['I', 'II', 'III', 'IV', 'V', 'VI', 'VII'];
const CALIDAD: Readonly<Record<string, string>> = { P: 'justa', M: 'mayor', m: 'menor', d: 'disminuida', A: 'aumentada', dd: 'doble disminuida', AA: 'doble aumentada' };

/** Suma de alteraciones: un doble sostenido o doble bemol pesa mucho más, así que se evita. */
export const pesoAlt = (notas: readonly string[]): number =>
  notas.reduce((s, n) => { const a = /^[A-G]([#b]*)/.exec(n)?.[1]?.length ?? 0; return s + (a > 1 ? 100 : a); }, 0);
export const bonitoNombre = (n: string): string => n.replace('b', '♭').replace('#', '♯');
export const limpiarSimbolo = (s: string): string => s.replace('Maj7', 'maj7');

/** Intervalo de Tonal partido: "3M" → { n: 3, q: 'M' }. */
export function partir(code: string): IntervaloPartido | null {
  const m = /^(\d+)([PMmdA]+)$/.exec(code);
  return m ? { n: Number(m[1]), q: m[2] ?? '' } : null;
}
/** Cuántos semitonos se aleja el grado de la escala mayor (♭3 = -1, ♯4 = +1). */
export function alteracion({ n, q }: IntervaloPartido): number {
  const s = ((n - 1) % 7) + 1, justo = s === 1 || s === 4 || s === 5;
  if (justo) return q === 'P' ? 0 : q[0] === 'd' ? -q.length : q.length;
  return q === 'M' ? 0 : q === 'm' ? -1 : q[0] === 'd' ? -(q.length + 1) : q.length;
}
export const signo = (a: number): string => (a < 0 ? '♭'.repeat(-a) : '♯'.repeat(a));
export const grado = (code: string): string => { const p = partir(code); return p ? signo(alteracion(p)) + p.n : code; };
export function nombreIntervalo(code: string): string {
  const p = partir(code);
  if (!p) return code;
  if (p.n === 1 && p.q === 'P') return 'fundamental';
  if (p.n === 8 && p.q === 'P') return 'octava';
  return p.n + 'ª ' + (CALIDAD[p.q] ?? p.q);
}
/** Notas con octava, siempre hacia arriba desde la tónica (octava 4). Una escala termina en la octava de la tónica. */
export function alturas(Note: Pick<TonalNote, 'midi'>, notas: readonly string[], cerrar: boolean): number[] {
  const out: number[] = [];
  for (const n of notas) {
    let m = Note.midi(n + '4');
    if (m == null) continue;
    const ult = out[out.length - 1];
    while (ult !== undefined && m <= (out[out.length - 1] as number)) m += 12;
    out.push(m);
  }
  const primera = out[0];
  if (cerrar && primera !== undefined) out.push(primera + 12);
  return out;
}

// --- tonalidades ---
const SOSTENIDOS = ['F', 'C', 'G', 'D', 'A', 'E', 'B'], BEMOLES = ['B', 'E', 'A', 'D', 'G', 'C', 'F'];
export function armadura(alt: number): string {
  if (!alt) return 'Sin alteraciones: todas las notas son naturales (teclas blancas).';
  const n = Math.abs(alt), sost = alt > 0, nombre = sost ? (n === 1 ? 'sostenido' : 'sostenidos') : (n === 1 ? 'bemol' : 'bemoles');
  if (n > 7) return n + ' ' + nombre + ': es una tonalidad teórica (más de 7 alteraciones). En la práctica se escribe con su enarmónica.';
  return n + ' ' + nombre + ': ' + (sost ? SOSTENIDOS : BEMOLES).slice(0, n).map(x => x + (sost ? '♯' : '♭')).join(' ');
}
/** Número romano de un grado: minúscula si el acorde es menor o disminuido (° = disminuido). */
export function romano(gradoTonal: string, calidadAcorde: string): string {
  const m = /^([b#]*)([IV]+)$/.exec(gradoTonal);
  if (!m) return gradoTonal;
  const base = (calidadAcorde === 'Minor' || calidadAcorde === 'Diminished') ? (m[2] ?? '').toLowerCase() : (m[2] ?? '');
  return (m[1] ?? '').replace(/b/g, '♭').replace(/#/g, '♯') + base + (calidadAcorde === 'Diminished' ? '°' : calidadAcorde === 'Augmented' ? '+' : '');
}
export const gradoBonito = (g: string): string => g.replace(/b/g, '♭').replace(/#/g, '♯');

// --- círculo de quintas ---
/** CQ_ROM[tonalidad elegida][anillo] = números romanos de [vecina izquierda, centro, vecina derecha]. */
export const CQ_ROM = { M: { M: ['IV', 'I', 'V'], m: ['ii', 'vi', 'iii'] }, m: { M: ['VI', 'III', 'VII'], m: ['iv', 'i', 'v'] } } as const;
export const CQ_MAYOR: readonly ParOpcion[] = [['C', 'C'], ['G', 'G'], ['D', 'D'], ['A', 'A'], ['E', 'E'], ['B', 'B'], ['F#', 'F♯'], ['Db', 'D♭'], ['Ab', 'A♭'], ['Eb', 'E♭'], ['Bb', 'B♭'], ['F', 'F']];
export const CQ_MENOR: readonly ParOpcion[] = [['A', 'Am'], ['E', 'Em'], ['B', 'Bm'], ['F#', 'F♯m'], ['C#', 'C♯m'], ['G#', 'G♯m'], ['D#', 'D♯m'], ['Bb', 'B♭m'], ['F', 'Fm'], ['C', 'Cm'], ['G', 'Gm'], ['D', 'Dm']];
export const CQ_C = 160;
export const CQ_R = [152, 104, 64] as const;   // borde de afuera, entre anillos, centro
export const cqArmadura = (n: number): string => (n > 0 ? n + '♯' : n < 0 ? Math.abs(n) + '♭' : '0');
export function cqPunto(r: number, grados: number): [string, string] {
  const a = grados * Math.PI / 180;
  return [(CQ_C + r * Math.cos(a)).toFixed(1), (CQ_C + r * Math.sin(a)).toFixed(1)];
}
export function cqSector(i: number, rFuera: number, rDentro: number): string {
  const [x1, y1] = cqPunto(rFuera, i * 30 - 105), [x2, y2] = cqPunto(rFuera, i * 30 - 75);
  const [x3, y3] = cqPunto(rDentro, i * 30 - 75), [x4, y4] = cqPunto(rDentro, i * 30 - 105);
  return `M${x1} ${y1}A${rFuera} ${rFuera} 0 0 1 ${x2} ${y2}L${x3} ${y3}A${rDentro} ${rDentro} 0 0 0 ${x4} ${y4}Z`;
}
/** Posición (0 a 11) de la tonalidad elegida en el círculo: se cuenta por la mayor (la relativa mayor si es menor). */
export const cqPosicion = (chroma: number, menor: boolean): number => (((menor ? chroma + 3 : chroma) % 12) * 7) % 12;
