/**
 * Ecos: sonidos de interfaz muy cortos (clic, cambio de sección, acierto, fallo, fin de ejercicio).
 * Todo sintetizado con Web Audio, sin archivos y sin tocar el piano. Se pueden apagar con el botón del encabezado
 * (se recuerda). El timer tiene su propio sonido y Teoría suena con su piano, así que ahí los ecos callan.
 */
import { guardar, leer } from '../core/almacenamiento.ts';
import { requerir } from '../core/dom.ts';
import { icono, IC } from './timer/svg.ts';

const CLAVE = 'repertorio-ecos-v1';
let activo = leer<unknown>(CLAVE, true) !== false;
let ctx: AudioContext | null = null, sal: GainNode | null = null;

function audio(): AudioContext | null {
  try {
    if (!ctx) {
      const AC = window.AudioContext ?? (window as Window & { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
      if (!AC) return null;
      const c = new AC(), g = c.createGain(), comp = c.createDynamicsCompressor();
      g.gain.value = 0.5; g.connect(comp); comp.connect(c.destination);
      ctx = c; sal = g;
    }
    if (ctx.state === 'suspended') ctx.resume().catch(() => { /* nada */ });
    return ctx;
  } catch { ctx = sal = null; return null; }
}

/** Una nota corta; `hasta` desliza la altura (un "pop" en vez de un pitido). */
function tono(freq: number, en: number, dur: number, vol: number, tipo: OscillatorType = 'sine', hasta?: number): void {
  const c = audio(), m = sal;
  if (!activo || !c || !m) return;
  const t = c.currentTime + en, o = c.createOscillator(), g = c.createGain();
  o.type = tipo; o.frequency.setValueAtTime(freq, t);
  if (hasta) o.frequency.exponentialRampToValueAtTime(hasta, t + dur * 0.8);
  g.gain.setValueAtTime(0.0001, t); g.gain.exponentialRampToValueAtTime(vol, t + 0.008); g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
  o.connect(g); g.connect(m); o.start(t); o.stop(t + dur + 0.03);
}

export const eco = {
  tap: (): void => tono(560, 0, 0.07, 0.05, 'sine', 820),
  pagina: (): void => { tono(659, 0, 0.1, 0.05); tono(880, 0.06, 0.14, 0.045); },
  ok: (): void => { tono(784, 0, 0.18, 0.07); tono(1047, 0.07, 0.26, 0.06); },
  mal: (): void => tono(210, 0, 0.2, 0.08, 'triangle', 160),
  /** Varias seguidas bien: arpegio que sube un poco más cuanto más larga la racha. */
  racha: (n: number): void => { [523, 659, 784, 1047, 1319].slice(0, Math.min(5, 2 + Math.floor(n / 3))).forEach((f, i) => tono(f, i * 0.07, 0.3, 0.06)); },
  /** Fin de un ejercicio: celebra si fue bien (≥ 80 %), cierra suave si no. */
  fin: (frac: number): void => {
    if (frac >= 0.8) [523, 659, 784, 1047].forEach((f, i) => tono(f, i * 0.09, 0.5, 0.07));
    else [440, 523].forEach((f, i) => tono(f, i * 0.1, 0.35, 0.05));
  }
};

const ES_NAV = new Set(['nav-canciones', 'teoria-btn', 'timer-btn', 'practica-btn']);
const OBJETIVO = 'button:not(:disabled), .fila, .abrir, [role=button], summary';

function pintarBoton(b: HTMLButtonElement): void {
  b.replaceChildren(icono(activo ? IC.sonido : IC.mudo, 22));
  const txt = activo ? 'Sonidos de la interfaz: activados' : 'Sonidos de la interfaz: desactivados';
  b.setAttribute('aria-label', txt); b.setAttribute('aria-pressed', String(activo)); b.title = txt;
}

export function iniciarEcos(): void {
  const b = document.createElement('button');
  b.id = 'ecos'; b.type = 'button';
  pintarBoton(b);
  b.addEventListener('click', () => { activo = !activo; guardar(CLAVE, activo); pintarBoton(b); if (activo) eco.tap(); });
  const tema = requerir('tema');
  tema.parentElement?.insertBefore(b, tema);

  document.addEventListener('click', e => {                    // al hacer clic (soltar), no al presionar: sostener un botón no suena
    if (!activo || !(e.target instanceof Element)) return;
    audio();                                                   // se crea en un gesto: así el navegador lo deja sonar
    const t = e.target.closest(OBJETIVO);
    if (!t || t.closest('#timer, .teclado, #ecos')) return;
    ES_NAV.has(t.id) ? eco.pagina() : eco.tap();
  });
}
