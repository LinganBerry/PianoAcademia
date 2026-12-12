/** Ayudas de SVG para TimerPiano: crear elementos y los iconos de la pantalla. */
const NS = 'http://www.w3.org/2000/svg';
export type Atributos = Record<string, string | number>;
export type Trazo = string | readonly [string, Atributos];

export function svgEl<K extends keyof SVGElementTagNameMap>(tag: K, attrs: Atributos = {}, ...hijos: Node[]): SVGElementTagNameMap[K] {
  const n = document.createElementNS(NS, tag);
  for (const [k, v] of Object.entries(attrs)) n.setAttribute(k, String(v));
  n.append(...hijos);
  return n;
}

export const icono = (trazos: readonly Trazo[], size = 20): SVGSVGElement => svgEl('svg',
  { width: size, height: size, viewBox: '0 0 24 24', fill: 'none', stroke: 'currentColor', 'stroke-width': 2, 'stroke-linecap': 'round', 'stroke-linejoin': 'round', 'aria-hidden': 'true' },
  ...trazos.map(t => (typeof t === 'string' ? svgEl('path', { d: t }) : svgEl(t[0] as 'circle', t[1]))));

export const IC = {
  atras: ['M15 18l-6-6 6-6'],
  sol: [['circle', { cx: 12, cy: 12, r: 4 }], 'M12 2v2M12 20v2M4.93 4.93l1.41 1.41M17.66 17.66l1.41 1.41M2 12h2M20 12h2M4.93 19.07l1.41-1.41M17.66 6.34l1.41-1.41'],
  luna: ['M21 12.8A9 9 0 1 1 11.2 3a7 7 0 0 0 9.8 9.8z'],
  sonido: ['M11 5 6 9H3v6h3l5 4V5z', 'M15.5 8.5a5 5 0 0 1 0 7M18.5 5.5a9 9 0 0 1 0 13'],
  mudo: ['M11 5 6 9H3v6h3l5 4V5z', 'm16 9 5 6m0-6-5 6'],
  lapiz: ['M12 20h9M16.5 3.5a2.1 2.1 0 0 1 3 3L7 19l-4 1 1-4z'],
  ojo: ['M2 12s3.5-7 10-7 10 7 10 7-3.5 7-10 7S2 12 2 12z', ['circle', { cx: 12, cy: 12, r: 3 }]]
} as const satisfies Record<string, readonly Trazo[]>;
