/**
 * Movimiento de los grupos de pastillas (Canciones y Teoría): un aro se desliza de la pastilla anterior a la nueva
 * y la elegida "salta" un poco, como el selector de iOS. Como las pantallas se redibujan enteras, antes de redibujar se
 * guarda dónde estaba el aro (`guardarGrupos`) y después se anima desde ahí (`vivirGrupos`).
 * También conserva el desplazamiento de las filas deslizables y deja a la vista la pastilla elegida.
 * Solo toca estilos por CSSOM (permitido por la política de seguridad); con "reducir movimiento" no anima.
 */
interface Marca { x: number; y: number; w: number; scroll: number }

const memoria = new Map<string, Marca>();
const sinMovimiento = (): boolean => { try { return matchMedia('(prefers-reduced-motion: reduce)').matches; } catch { return false; } };
const grupos = (raiz: ParentNode): HTMLElement[] => [...raiz.querySelectorAll<HTMLElement>('.tg, .pastillas')];
const elegido = (g: HTMLElement): HTMLElement | null => g.querySelector<HTMLElement>('[aria-pressed="true"]');
const desplazable = (g: HTMLElement): HTMLElement => g.closest<HTMLElement>('.teo-doble') ?? g;

/** Llamar justo antes de redibujar: recuerda dónde está lo elegido en cada grupo. `prefijo` = qué pantalla/pestaña está dibujada ahora. */
export function guardarGrupos(raiz: ParentNode, prefijo: string): void {
  memoria.clear();
  grupos(raiz).forEach((g, i) => {
    const s = elegido(g);
    if (s) memoria.set(`${prefijo}:${i}`, { x: s.offsetLeft, y: s.offsetTop, w: s.offsetWidth, scroll: desplazable(g).scrollLeft });
  });
}

/** Llamar justo después de redibujar: `prefijo` = pantalla/pestaña que se acaba de dibujar (si cambió, no hay animación). */
export function vivirGrupos(raiz: ParentNode, prefijo: string): void {
  grupos(raiz).forEach((g, i) => {
    g.querySelector(':scope > .luz')?.remove();
    const s = elegido(g);
    if (!s) return;
    g.classList.add('con-luz');
    const previa = memoria.get(`${prefijo}:${i}`), sc = desplazable(g);
    if (previa) sc.scrollLeft = previa.scroll;
    // Que la pastilla elegida quede a la vista (antes, al redibujar, la fila volvía al principio y se perdía).
    const fr = sc.getBoundingClientRect(), r = s.getBoundingClientRect();
    if (fr.width > 0 && (r.left < fr.left + 14 || r.right > fr.right - 30)) sc.scrollLeft += (r.left + r.width / 2) - (fr.left + fr.width / 2);

    const luz = document.createElement('span');
    luz.className = 'luz';
    luz.setAttribute('aria-hidden', 'true');
    const poner = (x: number, y: number, w: number, h: number): void => {
      luz.style.width = w + 'px'; luz.style.height = h + 'px';
      luz.style.transform = `translate(${x}px, ${y}px)`;
    };
    g.append(luz);
    const x = s.offsetLeft, y = s.offsetTop, w = s.offsetWidth, h = s.offsetHeight;
    if (previa && !sinMovimiento() && (previa.x !== x || previa.y !== y || previa.w !== w)) {
      poner(previa.x, previa.y, previa.w, h);
      void luz.getBoundingClientRect();           // fija el punto de partida antes de animar
      luz.classList.add('mueve');
      poner(x, y, w, h);
      s.animate([{ transform: 'scale(.9)' }, { transform: 'scale(1.07)', offset: 0.55 }, { transform: 'scale(1)' }], { duration: 430, easing: 'cubic-bezier(.22, .9, .25, 1)' });
    } else poner(x, y, w, h);
  });
}

/** Los hijos directos de `raiz` entran en cascada (clase `.sube` de estilos.css). Solo al abrir una pantalla, no al redibujar por un toque. */
export function cascada(raiz: Element | null, max = 12): void {
  if (!raiz || sinMovimiento()) return;
  [...raiz.children].slice(0, max).forEach((h, i) => { if (h instanceof HTMLElement) { h.style.setProperty('--i', String(i)); h.classList.add('sube'); } });
}
