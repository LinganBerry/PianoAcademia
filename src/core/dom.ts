/** Ayudas mínimas de DOM, tipadas. */
export type Hijo = Node | string | number | false | null | undefined;

export function $<T extends HTMLElement = HTMLElement>(id: string): T | null {
  return document.getElementById(id) as T | null;
}
/** Como $, pero falla con un mensaje claro si el elemento no existe en index.html. */
export function requerir<T extends HTMLElement = HTMLElement>(id: string): T {
  const n = $<T>(id);
  if (!n) throw new Error(`Falta #${id} en index.html`);
  return n;
}

export type Props<K extends keyof HTMLElementTagNameMap> =
  Partial<Omit<HTMLElementTagNameMap[K], 'style' | 'children'>> & { style?: string; rol?: string; [atributo: `${string}-${string}`]: string | number | boolean };

export function el<K extends keyof HTMLElementTagNameMap>(tag: K, props: Props<K> = {}, ...hijos: Array<Hijo | Hijo[]>): HTMLElementTagNameMap[K] {
  const n = document.createElement(tag);
  for (const [k, v] of Object.entries(props)) {
    if (k === 'rol') n.setAttribute('role', String(v));
    else if (k.includes('-')) n.setAttribute(k, String(v));
    else (n as unknown as Record<string, unknown>)[k] = v;
  }
  n.append(...hijos.flat().filter((h): h is Node | string | number => h != null && h !== false).map(h => (typeof h === 'number' ? String(h) : h)));
  return n;
}

/** Igual que `el`, pero para SVG. */
export const sv = (tag: string, attrs: Record<string, string | number> = {}, ...hijos: Array<Node | string>): SVGElement => {
  const n = document.createElementNS('http://www.w3.org/2000/svg', tag);
  for (const [k, v] of Object.entries(attrs)) n.setAttribute(k, String(v));
  n.append(...hijos);
  return n;
};
