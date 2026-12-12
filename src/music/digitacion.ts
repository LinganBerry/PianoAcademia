// Digitación de escalas: qué dedo va en cada nota de las 24 escalas (12 mayores y 12 menores), mano derecha, izquierda o las dos, en una o dos octavas.
// Los dedos son los estándar de conservatorio (1 = pulgar … 5 = meñique). Sin DOM ni audio: la pantalla está en ui/digitacion.
import type { Calidad, DefModo, Direccion, Mano, ModoEscala, NotaDedo, RetoEscala } from '../types';

export const MODOS: Record<ModoEscala, DefModo> = {
  mayor: { nombre: 'Mayor', grados: [0, 2, 4, 5, 7, 9, 11], familia: 'M' },
  menor: { nombre: 'Menor natural', grados: [0, 2, 3, 5, 7, 8, 10], familia: 'm' },
  armonica: { nombre: 'Menor armónica', grados: [0, 2, 3, 5, 7, 8, 11], familia: 'm' },
  melodica: { nombre: 'Menor melódica', grados: [0, 2, 3, 5, 7, 9, 11], familia: 'm' },   // subiendo; los dedos son los de la menor natural
  // Modos: mismas notas que una mayor (rot = en qué grado de ella empiezan). Cada nota lleva el dedo que tiene en esa mayor.
  dorica: { nombre: 'Dórica', grados: [0, 2, 3, 5, 7, 9, 10], familia: 'M', rot: 1 },
  frigia: { nombre: 'Frigia', grados: [0, 1, 3, 5, 7, 8, 10], familia: 'M', rot: 2 },
  lidia: { nombre: 'Lidia', grados: [0, 2, 4, 6, 7, 9, 11], familia: 'M', rot: 3 },
  mixolidia: { nombre: 'Mixolidia', grados: [0, 2, 4, 5, 7, 9, 10], familia: 'M', rot: 4 },
  locria: { nombre: 'Locria', grados: [0, 1, 3, 5, 6, 8, 10], familia: 'M', rot: 6 },
  cromatica: { nombre: 'Cromática', grados: [0, 1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11], familia: 'M', cromatica: true }
};
export const NOMBRES: Record<Calidad, readonly string[]> = {
  M: ['Do', 'Re♭', 'Re', 'Mi♭', 'Mi', 'Fa', 'Fa♯', 'Sol', 'La♭', 'La', 'Si♭', 'Si'],
  m: ['Do', 'Do♯', 'Re', 'Mi♭', 'Mi', 'Fa', 'Fa♯', 'Sol', 'Sol♯', 'La', 'Si♭', 'Si']
};
type Par = readonly [derecha: string, izquierda: string];
// Dedos de UNA octava subiendo, por nota de la tónica (0 = Do … 11 = Si): [mano derecha, mano izquierda]. Las menores natural y armónica comparten dedos.
export const DEDOS: Record<Calidad, Record<number, Par>> = {
  M: {
    0: ['12312345', '54321321'], 1: ['23123412', '32143213'], 2: ['12312345', '54321321'], 3: ['31234123', '32143213'],
    4: ['12312345', '54321321'], 5: ['12341234', '54321321'], 6: ['23412312', '43213214'], 7: ['12312345', '54321321'],
    8: ['34123123', '32143213'], 9: ['12312345', '54321321'], 10: ['41231234', '32143213'], 11: ['12312345', '43214321']
  },
  m: {
    0: ['12312345', '54321321'], 1: ['34123123', '32143213'], 2: ['12312345', '54321321'], 3: ['31234123', '21432132'],
    4: ['12312345', '54321321'], 5: ['12341234', '54321321'], 6: ['34123123', '43213214'], 7: ['12312345', '54321321'],
    8: ['34123123', '32132143'], 9: ['12312345', '54321321'], 10: ['41231234', '21321432'], 11: ['12312345', '43213214']
  }
};
// En la menor armónica la 7.ª sube medio tono y a veces cambia dónde cae el pulgar: estas tónicas llevan dedos propios.
// Melódica subiendo: en estas tónicas el La♯/Re♯ sube y el pulgar de la menor natural caería en negra, así que el dedo 4 pasa por esa nota.
const MELODICA: Record<number, readonly [string | null, string | null]> = { 1: ['34123412', null], 6: ['34123412', null], 11: [null, '43214321'] };
const ARMONICA: Record<number, Par> = { 11: ['12312345', '43214321'] };   // Si menor armónica, izquierda: el pulgar no puede caer en el La♯
const NEGRAS: readonly number[] = [1, 3, 6, 8, 10];
export const esNegra = (midi: number): boolean => NEGRAS.includes(((midi % 12) + 12) % 12);
export const nombre = (modo: ModoEscala, pc: number): string => NOMBRES[MODOS[modo].familia][pc] ?? '';
const SIN_DEDOS: Par = ['12312345', '54321321'];
const parDe = (familia: Calidad, pc: number): Par => DEDOS[familia][pc] ?? SIN_DEDOS;

/** Cromática: pulgar (1) en las teclas blancas y dedo 3 en las negras; entre dos blancas seguidas (Mi–Fa, Si–Do) van dos pulgares.
 *  Se termina en el dedo 3 si la nota anterior fue pulgar. Sirve igual para las dos manos y desde cualquier nota. */
function cromatica(pc: number, mano: Mano, octavas: 1 | 2): NotaDedo[] {
  const n = octavas === 2 ? 2 : 1, base = (mano === 'd' ? 60 : 48) + pc;
  const notas: NotaDedo[] = Array.from({ length: 12 * n + 1 }, (_, i) => ({ midi: base + i, dedo: esNegra(base + i) ? 3 : 1 }));
  const ult = notas[notas.length - 1], pen = notas[notas.length - 2];
  if (ult && pen && ult.dedo === 1 && pen.dedo === 1) ult.dedo = 3;
  return notas;
}
/** Notas de la escala subiendo, con su dedo. La derecha empieza en la octava 4 y la izquierda en la 3. */
export function escala(modo: ModoEscala, pc: number, mano: Mano, octavas: 1 | 2): NotaDedo[] {
  const M = MODOS[modo] as DefModo | undefined; if (!M) return [];
  if (M.cromatica) return cromatica(pc, mano, octavas);
  const MAYOR = [0, 2, 4, 5, 7, 9, 11];
  const padre = M.rot ? (pc - (MAYOR[M.rot] ?? 0) + 12) % 12 : pc;
  const par = (modo === 'armonica' && ARMONICA[pc]) || (M.rot ? parDe('M', padre) : parDe(M.familia, pc));
  const sobre = modo === 'melodica' ? MELODICA[pc]?.[mano === 'd' ? 0 : 1] : null;
  const patron = (sobre || par[mano === 'd' ? 0 : 1]).split('').map(Number);
  const n = octavas === 2 ? 2 : 1;
  const base = (mano === 'd' ? 60 : 48) + pc;
  const semis: number[] = [];
  for (let o = 0; o < n; o++) for (const g of M.grados) semis.push(g + 12 * o);
  semis.push(12 * n);
  const p = (i: number): number => patron[i] ?? 1;
  let dedos: number[] = patron;
  if (n === 2) dedos = [...patron.slice(0, 7), mano === 'd' ? p(0) : p(7), ...patron.slice(1)];
  if (n === 2 && modo === 'melodica' && sobre && mano === 'd') dedos = [3, 4, 1, 2, 3, 4, 1, 2, 3, 1, 2, 3, 4, 1, 2];
  const rot = M.rot;
  if (rot) {   // el ciclo de la mayor, empezando en el grado `rot`
    const dedoDe = (d: number): number => { const r = d % 7; return d < 7 ? p(d) : r === 0 ? (mano === 'd' ? p(0) : p(7)) : p(r); };
    dedos = semis.map((_, i) => dedoDe(rot + i));
  }
  return semis.map((s, i) => ({ midi: base + s, dedo: dedos[i] ?? 1 }));
}
/** Aviso cuando hay cruce entre dos notas seguidas (según el orden en que se tocan): pulgar por debajo, o dedo por encima del pulgar. */
export function aviso(antes: number | null | undefined, ahora: number | null | undefined): string {
  if (!antes || !ahora) return '';
  if (ahora === 1 && antes >= 3) return 'El pulgar pasa por debajo del dedo ' + antes + '.';
  if (antes === 1 && ahora >= 3) return 'El dedo ' + ahora + ' pasa por encima del pulgar.';
  return '';
}
/** Orden en que se tocan los pasos: 'sube' 0..n-1, 'baja' n-1..0, 'ida' sube y baja sin repetir la nota de arriba. */
export function camino(n: number, dir: Direccion): number[] {
  const sube = Array.from({ length: n }, (_, i) => i);
  if (dir === 'baja') return sube.reverse();
  if (dir === 'ida') return [...sube, ...sube.slice(0, -1).reverse()];
  return sube;
}
/** Reto: una escala al azar (tipo, tónica y mano). Sale el nombre y los dedos quedan tapados hasta que los pidas. `rnd` se puede inyectar para probarlo. */
export function retoAzar(rnd: () => number = Math.random): RetoEscala {
  const modos = Object.keys(MODOS) as ModoEscala[];
  return { modo: modos[Math.floor(rnd() * modos.length)] ?? 'mayor', pc: Math.floor(rnd() * 12), mano: rnd() < 0.5 ? 'd' : 'i' };
}
