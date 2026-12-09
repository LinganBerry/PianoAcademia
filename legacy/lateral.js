// Filas que se deslizan hacia el lado (tonos, escalas, compases…): al tocar una opción la pantalla se vuelve a dibujar y la fila
// volvía al inicio. Aquí se recuerda hasta dónde la deslizaste y se deja igual; si nunca la tocaste, se centra la opción elegida.
(function (raiz) {
  'use strict';
  if (typeof document === 'undefined' || !raiz.MutationObserver) return;
  const guardado = new Map();
  const capa = e => e.closest('#cancion,#teoria,#practica,#servicios,#timer,#editor,.capa,[role=dialog]');
  function llave(e) {
    const c = capa(e) || document.body, cls = typeof e.className === 'string' ? e.className.trim().split(/\s+/).filter(Boolean).join('.') : '';
    const sel = cls ? '.' + cls : e.tagName.toLowerCase();
    let i = 0; try { i = [...c.querySelectorAll(sel)].indexOf(e); } catch (x) { i = 0; }
    return (c.id || c.className || 'raiz') + '|' + sel + '|' + i;
  }
  const desliza = e => e.nodeType === 1 && e.clientWidth > 0 && e.scrollWidth > e.clientWidth + 1;
  document.addEventListener('scroll', ev => { const t = ev.target; if (desliza(t)) guardado.set(llave(t), t.scrollLeft); }, true);
  function arreglar(e) {
    const k = llave(e);
    if (guardado.has(k)) { if (e.scrollLeft !== guardado.get(k)) e.scrollLeft = guardado.get(k); return; }
    const p = e.querySelector('[aria-pressed="true"],[aria-current="true"],[aria-selected="true"]');
    if (p) { const a = e.getBoundingClientRect(), b = p.getBoundingClientRect(); e.scrollLeft += b.left - a.left - (a.width - b.width) / 2; }
  }
  new MutationObserver(muts => {
    const vistos = new Set();
    for (const m of muts) for (const n of m.addedNodes) {
      if (n.nodeType !== 1 || vistos.has(n)) continue; vistos.add(n);
      for (const e of [n, ...n.querySelectorAll('*')]) if (desliza(e)) arreglar(e);
    }
  }).observe(document.body, { childList: true, subtree: true });
})(typeof window !== 'undefined' ? window : globalThis);
