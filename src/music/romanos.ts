/**
 * Números romanos, Nashville y compases. Se calculan por NOMBRE de nota (F en G es ♭VII, nunca ♯VI):
 * 1) el grado sale de la distancia de letras entre el tono y la raíz;
 * 2) la alteración sale de comparar la raíz con ese grado en la escala del tono;
 * 3) mayúscula/minúscula y sufijo salen de la calidad del acorde.
 */
export const LETRAS = 'CDEFGAB';
export const PC_LETRA = [0, 2, 4, 5, 7, 9, 11] as const;
export const ESC_MAYOR = [0, 2, 4, 5, 7, 9, 11] as const;
export const ESC_MENOR = [0, 2, 3, 5, 7, 8, 10] as const;
const ROMANOS = ['I', 'II', 'III', 'IV', 'V', 'VI', 'VII'] as const;

export interface NotaNombre { letra: number; alt: number; largo: number }
interface TonoAnalizado { nota: NotaNombre; menor: boolean }
export interface Grado { d: number; alt: string }

export function nota(s: string | null | undefined): NotaNombre | null {
  const m = /^([A-G])([#♯b♭]*)/.exec(s ?? '');
  if (!m || m[1] === undefined) return null;
  const marcas = m[2] ?? '';
  return { letra: LETRAS.indexOf(m[1]), alt: [...marcas].reduce((a, x) => a + (x === '#' || x === '♯' ? 1 : -1), 0), largo: m[0].length };
}
export const clase = (n: NotaNombre): number => ((PC_LETRA[n.letra] ?? 0) + n.alt + 120) % 12;

export function grado(n: NotaNombre, tono: TonoAnalizado): Grado {
  const d = (n.letra - tono.nota.letra + 7) % 7;
  const esperado = (clase(tono.nota) + ((tono.menor ? ESC_MENOR : ESC_MAYOR)[d] ?? 0)) % 12;
  const dif = ((clase(n) - esperado + 18) % 12) - 6;
  return { d, alt: dif > 0 ? '♯'.repeat(dif) : '♭'.repeat(-dif) };
}

function analizarTono(tonoTexto: string, menorPosible: boolean): TonoAnalizado | null {
  const n0 = nota(tonoTexto);
  return n0 && { nota: n0, menor: menorPosible && tonoTexto.slice(n0.largo).startsWith('m') };
}
function partirAcorde(acorde: string): { base: string; bajo: NotaNombre | null } {
  const barra = /^(.*?)\/([A-G][#♯b♭]*)$/.exec(acorde);
  return barra ? { base: barra[1] ?? '', bajo: nota(barra[2]) } : { base: acorde, bajo: null };
}

/** Acorde en romanos respecto a un tono: ("D/F#", "G") → "V/7". '' si no se puede. */
export function romano(acorde: string, tonoTexto: string): string {
  const tono = analizarTono(tonoTexto, true);
  const { base, bajo } = partirAcorde(acorde || '');
  const raiz = nota(base);
  if (!tono || !raiz) return '';
  const { d, alt } = grado(raiz, tono);
  const q = base.slice(raiz.largo);
  let menor = false, suf = q, m: RegExpExecArray | null;
  if ((m = /^(dim|o|°)/.exec(q))) { menor = true; suf = '°' + q.slice(m[0].length); }
  else if ((m = /^(m7b5|m7♭5|min7b5|ø)/.exec(q))) { menor = true; suf = m[0] === 'ø' ? 'ø' + q.slice(1) : 'ø7' + q.slice(m[0].length); }
  else if ((m = /^(min|m|-)(?!aj)/.exec(q))) { menor = true; suf = q.slice(m[0].length); }
  else if ((m = /^(aug|\+)/.exec(q))) suf = '+' + q.slice(m[0].length);
  const base7 = ROMANOS[d] ?? 'I';
  let r = alt + (menor ? base7.toLowerCase() : base7) + suf;
  if (bajo) { const b = grado(bajo, tono); r += '/' + b.alt + (b.d + 1); }
  return r;
}

const SUP = '⁰¹²³⁴⁵⁶⁷⁸⁹';
const alto = (s: string): string => s.replace(/^\d+/, d => [...d].map(x => SUP[Number(x)]).join(''));

/** Nashville: siempre en escala MAYOR de la tónica (en Am, C = ♭3). La 7ª dominante va en superíndice: B7 en G = 3⁷. */
export function nashville(acorde: string, tonoTexto: string): string {
  const tono = analizarTono(tonoTexto, false);
  const { base, bajo } = partirAcorde(acorde || '');
  const raiz = nota(base);
  if (!tono || !raiz) return '';
  const { d, alt } = grado(raiz, tono);
  const suf = alto(base.slice(raiz.largo).replace(/^(min(?!aj)|-)/, 'm'));
  let r = alt + (d + 1) + suf;
  if (bajo) { const b = grado(bajo, tono); r += '/' + b.alt + (b.d + 1); }
  return r;
}

/** "G | C D | Em" → [['G'], ['C','D'], ['Em']]. Un guion pegado a otro acorde separa; seguido de número (A-7) es "menor". */
export const compases = (prog: string): string[][] =>
  prog.split('|').map(g => g.trim().split(/\s+/).flatMap(t => t.split(/-(?=[A-G])/)).filter(t => t && t !== '-')).filter(g => g.length);
