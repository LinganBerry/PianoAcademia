/** Hoja de acordes: letra con acordes entre corchetes → líneas listas para dibujar. Lógica pura. */
import type { LineaHoja, SegmentoHoja } from '../types';

const ACORDE = /^(?:[A-G][#b\u266F\u266D]?(?:m|min|maj|M|dim|aug|sus|add|\d|[+\u00B0\u00F8\u0394\-()#b\u266F\u266D,])*(?:\/[A-G][#b\u266F\u266D]?)?|N\.?C\.?)$/;
export const esAcorde = (t: unknown): t is string => typeof t === 'string' && t.length > 0 && t.length <= 24 && ACORDE.test(t.trim());

/** Una línea → segmentos { ac, tx }: el acorde va justo encima del texto que sigue. */
function segmentos(linea: string): { segs: SegmentoHoja[]; conAc: boolean } {
  const corchete = /\[([^[\]\n]{1,24})\]/g;
  const segs: SegmentoHoja[] = [];
  let ult = 0, hay = false, m: RegExpExecArray | null;
  let actual: SegmentoHoja = { ac: '', tx: '' };
  while ((m = corchete.exec(linea)) !== null) {
    const dentro = (m[1] ?? '').trim();
    if (!dentro) continue;                        // "[]" o "[ ]" se muestra tal cual, como texto
    actual.tx += linea.slice(ult, m.index);
    if (actual.ac || actual.tx) segs.push(actual);
    actual = { ac: dentro, tx: '' };
    ult = m.index + m[0].length; hay = true;
  }
  actual.tx += linea.slice(ult);
  if (actual.ac || actual.tx || !segs.length) segs.push(actual);
  return { segs, conAc: hay };
}

/** texto → [{ t:'v' } | { t:'s', x } | { t:'l', segs, conAc }]  (v = línea vacía, s = título de sección, l = línea) */
export function interpretar(texto: string): LineaHoja[] {
  const salida: LineaHoja[] = [];
  for (let linea of String(texto || '').replace(/\r\n?/g, '\n').split('\n')) {
    linea = linea.replace(/\s+$/, '');
    if (!linea.trim()) { if (salida.length && salida[salida.length - 1]?.t !== 'v') salida.push({ t: 'v' }); continue; }
    const sec = /^\s*\[([^[\]\n]{1,40})\]\s*:?\s*$/.exec(linea);
    const titulo = sec?.[1]?.trim();
    if (titulo !== undefined && !esAcorde(titulo)) { salida.push({ t: 's', x: titulo }); continue; }
    const { segs, conAc } = segmentos(linea);
    salida.push({ t: 'l', segs, conAc });
  }
  while (salida.length && salida[salida.length - 1]?.t === 'v') salida.pop();
  return salida;
}

/** Acordes distintos, en orden de aparición. */
export function acordes(texto: string): string[] {
  const vistos: string[] = [];
  for (const l of interpretar(texto)) if (l.t === 'l') for (const s of l.segs) if (s.ac && esAcorde(s.ac) && !vistos.includes(s.ac)) vistos.push(s.ac);
  return vistos;
}
