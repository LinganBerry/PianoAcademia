/** Tema Papel / Escenario: arranca según el modo del teléfono y se recuerda. */
import { requerir } from '../core/dom.ts';

const CLAVE = 'repertorio-tema';
type Tema = 'papel' | 'escenario';
const guardado = (): string | null => { try { return localStorage.getItem(CLAVE); } catch { return null; } };

/** Muestra a dónde vas: luna (→ Escenario, oscuro) o sol (→ Papel, claro). */
function icono(trazos: readonly string[]): SVGSVGElement {
  const NS = 'http://www.w3.org/2000/svg';
  const s = document.createElementNS(NS, 'svg');
  for (const [k, v] of Object.entries({ viewBox: '0 0 24 24', width: 22, height: 22, fill: 'none', stroke: 'currentColor', 'stroke-width': 2, 'stroke-linecap': 'round', 'stroke-linejoin': 'round', 'aria-hidden': 'true' })) s.setAttribute(k, String(v));
  for (const d of trazos) {
    const circulo = d.startsWith('c');
    const p = document.createElementNS(NS, circulo ? 'circle' : 'path');
    if (circulo) { p.setAttribute('cx', '12'); p.setAttribute('cy', '12'); p.setAttribute('r', '4'); } else p.setAttribute('d', d);
    s.append(p);
  }
  return s;
}
const LUNA = ['M21 12.8A9 9 0 1 1 11.2 3a7 7 0 0 0 9.8 9.8z'];
const SOL = ['c', 'M12 2v2M12 20v2M4.9 4.9l1.4 1.4M17.7 17.7l1.4 1.4M2 12h2M20 12h2M4.9 19.1l1.4-1.4M17.7 6.3l1.4-1.4'];

function aplicarTema(t: Tema): void {
  document.documentElement.dataset['tema'] = t;
  const b = requerir('tema'), aEscenario = t === 'papel';
  const texto = aEscenario ? 'Cambiar a modo Escenario (oscuro)' : 'Cambiar a modo Papel (claro)';
  b.replaceChildren(icono(aEscenario ? LUNA : SOL));
  b.setAttribute('aria-label', texto);
  b.title = texto;
  const meta = document.querySelector<HTMLMetaElement>('meta[name=theme-color]');
  if (meta) meta.content = t === 'papel' ? '#f1eef9' : '#07051a';
}

export function iniciarTema(): void {
  const g = guardado();
  aplicarTema(g === 'papel' || g === 'escenario' ? g : (matchMedia('(prefers-color-scheme: dark)').matches ? 'escenario' : 'papel'));
  requerir('tema').addEventListener('click', () => {
    const t: Tema = document.documentElement.dataset['tema'] === 'papel' ? 'escenario' : 'papel';
    try { localStorage.setItem(CLAVE, t); } catch { /* nada */ }
    aplicarTema(t);
  });
}
