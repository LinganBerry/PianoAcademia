// Sensación de app nativa: un toque háptico muy corto al tocar botones y filas.
// Android: navigator.vibrate. iPhone (Safari 17.4+): el interruptor "switch" oculto da el mismo golpecito. Sin soporte o con "reducir movimiento": no hace nada.
(function () {
  'use strict';
  if (typeof document === 'undefined' || typeof matchMedia !== 'function') return;
  // Aparato modesto (poca memoria o pocos núcleos): modo ligero, con menos sombras y animaciones más cortas.
  try { if ((navigator.deviceMemory && navigator.deviceMemory <= 4) || (navigator.hardwareConcurrency && navigator.hardwareConcurrency <= 4)) document.documentElement.classList.add('ligero'); } catch (e) { /* nada */ }
  if (matchMedia('(prefers-reduced-motion: reduce)').matches) return;
  let ultimo = 0, etiqueta = null;
  const ios = () => {
    if (etiqueta) return etiqueta;
    try {
      const l = document.createElement('label'), i = document.createElement('input');
      i.type = 'checkbox'; i.setAttribute('switch', ''); i.tabIndex = -1; i.setAttribute('aria-hidden', 'true');
      l.setAttribute('aria-hidden', 'true'); l.style.cssText = 'position:fixed;left:-9999px;top:0;width:1px;height:1px;opacity:0;pointer-events:none;';
      l.append(i); document.body.append(l); etiqueta = l;
    } catch (e) { etiqueta = { click() {} }; }
    return etiqueta;
  };
  const objetivo = e => e.target && e.target.closest && e.target.closest('button:not(:disabled), .fila, .abrir, [role=button], summary');
  document.addEventListener('pointerdown', e => {
    if (e.pointerType === 'mouse' || !objetivo(e)) return;
    const t = Date.now(); if (t - ultimo < 70) return; ultimo = t;
    try {
      if (navigator.vibrate) navigator.vibrate(8);
      else if (/iP(hone|ad|od)/.test(navigator.userAgent) || (navigator.maxTouchPoints > 1 && /Mac/.test(navigator.platform))) ios().click();
    } catch (err) { /* sin háptico: no pasa nada */ }
  }, { passive: true });
})();
