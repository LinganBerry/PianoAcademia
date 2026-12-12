/**
 * Filas que se deslizan hacia el lado (tonos, escalas, compases…): al tocar una opción la pantalla se vuelve a dibujar
 * y la fila volvía al inicio. Aquí se recuerda hasta dónde la deslizaste; si nunca la tocaste, se centra la opción elegida.
 */
const CAPAS = '#cancion,#teoria,#practica,#timer,#editor,.capa,[role=dialog]';

export function activarFilasLaterales(): void {
  if (typeof MutationObserver === 'undefined') return;
  const guardado = new Map<string, number>();
  const llave = (e: Element): string => {
    const c = e.closest(CAPAS) ?? document.body;
    const cls = typeof e.className === 'string' ? e.className.trim().split(/\s+/).filter(Boolean).join('.') : '';
    const sel = cls ? '.' + cls : e.tagName.toLowerCase();
    let i = 0;
    try { i = [...c.querySelectorAll(sel)].indexOf(e); } catch { i = 0; }
    return (c.id || c.className || 'raiz') + '|' + sel + '|' + i;
  };
  const desliza = (e: Node): e is HTMLElement => e instanceof HTMLElement && e.clientWidth > 0 && e.scrollWidth > e.clientWidth + 1;
  document.addEventListener('scroll', ev => { const t = ev.target; if (t instanceof Node && desliza(t)) guardado.set(llave(t), t.scrollLeft); }, true);

  function arreglar(e: HTMLElement): void {
    const k = llave(e), previo = guardado.get(k);
    if (previo !== undefined) { if (e.scrollLeft !== previo) e.scrollLeft = previo; return; }
    const p = e.querySelector('[aria-pressed="true"],[aria-current="true"],[aria-selected="true"]');
    if (p) { const a = e.getBoundingClientRect(), b = p.getBoundingClientRect(); e.scrollLeft += b.left - a.left - (a.width - b.width) / 2; }
  }
  new MutationObserver(muts => {
    const vistos = new Set<Node>();
    for (const m of muts) for (const n of m.addedNodes) {
      if (!(n instanceof HTMLElement) || vistos.has(n)) continue;
      vistos.add(n);
      for (const e of [n, ...n.querySelectorAll<HTMLElement>('*')]) if (desliza(e)) arreglar(e);
    }
  }).observe(document.body, { childList: true, subtree: true });
}
