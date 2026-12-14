/** Recompensa ligera: un puñado de chispas que salen de un elemento y se apagan. Sin librerías; con "reducir movimiento" o modo ligero no hace nada. */
const COLORES = ['#7aa2ff', '#2ef2e0', '#ffd166', '#ff8a78', '#a98bff'];
const sinMovimiento = (): boolean => { try { return matchMedia('(prefers-reduced-motion: reduce)').matches; } catch { return true; } };

export function chispas(origen: Element | null, n = 10): void {
  if (!origen || n <= 0 || sinMovimiento() || document.documentElement.classList.contains('ligero')) return;
  if (document.querySelectorAll('.chispa').length > 60) return;
  const r = origen.getBoundingClientRect();
  if (r.width === 0 && r.height === 0) return;
  const x = r.left + r.width / 2, y = r.top + Math.min(r.height / 2, 40);
  for (let i = 0; i < n; i++) {
    const s = document.createElement('span');
    s.className = 'chispa'; s.setAttribute('aria-hidden', 'true');
    s.style.left = x + 'px'; s.style.top = y + 'px';
    s.style.background = COLORES[i % COLORES.length] ?? '#7aa2ff';
    document.body.append(s);
    const ang = (Math.PI * 2 * i) / n + Math.random() * 0.6, d = 40 + Math.random() * 70;
    const a = s.animate([
      { transform: 'translate(0, 0) scale(1)', opacity: 1 },
      { transform: `translate(${Math.cos(ang) * d}px, ${Math.sin(ang) * d - 18}px) scale(.9)`, opacity: 1, offset: 0.6 },
      { transform: `translate(${Math.cos(ang) * d * 1.15}px, ${Math.sin(ang) * d + 14}px) scale(.2)`, opacity: 0 }
    ], { duration: 650 + Math.random() * 350, easing: 'cubic-bezier(.2, .8, .3, 1)' });
    a.onfinish = () => s.remove();
    a.oncancel = () => s.remove();
  }
}
