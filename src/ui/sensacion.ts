/**
 * Sensación de app nativa: un toque háptico muy corto al tocar botones y filas.
 * Android: navigator.vibrate. iPhone (Safari 17.4+): el interruptor "switch" oculto da el mismo golpecito.
 * Sin soporte o con "reducir movimiento": no hace nada.
 */
interface NavegadorExtendido extends Navigator { deviceMemory?: number }

export function activarSensacion(): void {
  if (typeof matchMedia !== 'function') return;
  // Aparato modesto (poca memoria o pocos núcleos): modo ligero, con menos sombras y animaciones más cortas.
  try {
    const n = navigator as NavegadorExtendido;
    if ((n.deviceMemory && n.deviceMemory <= 4) || (n.hardwareConcurrency && n.hardwareConcurrency <= 4)) document.documentElement.classList.add('ligero');
  } catch { /* nada */ }
  if (matchMedia('(prefers-reduced-motion: reduce)').matches) return;

  let ultimo = 0, etiqueta: { click(): void } | null = null;
  const ios = (): { click(): void } => {
    if (etiqueta) return etiqueta;
    try {
      const l = document.createElement('label'), i = document.createElement('input');
      i.type = 'checkbox'; i.setAttribute('switch', ''); i.tabIndex = -1; i.setAttribute('aria-hidden', 'true');
      l.setAttribute('aria-hidden', 'true'); l.style.cssText = 'position:fixed;left:-9999px;top:0;width:1px;height:1px;opacity:0;pointer-events:none;';
      l.append(i); document.body.append(l); etiqueta = l;
    } catch { etiqueta = { click() { /* sin háptico */ } }; }
    return etiqueta;
  };
  const objetivo = (e: Event): Element | null => (e.target instanceof Element ? e.target.closest('button:not(:disabled), .fila, .abrir, [role=button], summary') : null);
  document.addEventListener('pointerdown', e => {
    if (e.pointerType === 'mouse' || !objetivo(e)) return;
    const t = Date.now();
    if (t - ultimo < 70) return;
    ultimo = t;
    try {
      if (navigator.vibrate) navigator.vibrate(8);
      else if (/iP(hone|ad|od)/.test(navigator.userAgent) || (navigator.maxTouchPoints > 1 && /Mac/.test(navigator.platform))) ios().click();
    } catch { /* sin háptico: no pasa nada */ }
  }, { passive: true });
}
