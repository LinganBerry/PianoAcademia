/**
 * Ecos: sonidos de interfaz muy cortos (clic, cambio de sección, acierto, fallo, fin de ejercicio).
 * Todo sintetizado con Web Audio, sin archivos y sin tocar el piano. Se pueden apagar con el botón del encabezado
 * (se recuerda). El timer tiene su propio sonido y Teoría suena con su piano, así que ahí los ecos callan.
 */
import { guardar, leer } from '../core/almacenamiento.ts';
import { requerir } from '../core/dom.ts';
import { utilizable } from './audio-vivo.ts';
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
    if (!utilizable(ctx)) { ctx = sal = null; return audio(); }   // cerrado o muerto (el vigilante lo detectó): se crea otro
    if (ctx.state !== 'running') ctx.resume().catch(() => { /* nada */ });   // también 'interrupted' (iPhone al volver a la app)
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

/** Pellizco tipo kalimba: tono limpio + un armónico agudo que muere rápido. Algo de azar en la afinación fina y en la fuerza para que no suene a muestra pegada. */
function pluck(freq: number, vol: number): void {
  const c = audio(), m = sal;
  if (!activo || !c || !m) return;
  const t = c.currentTime, cents = (Math.random() - 0.5) * 12, f = freq * 2 ** (cents / 1200);
  for (const [mult, v, dur] of [[1, 1, 0.34], [4, 0.28, 0.09]] as const) {
    const o = c.createOscillator(), g = c.createGain();
    o.type = 'sine'; o.frequency.value = f * mult;
    g.gain.setValueAtTime(0.0001, t); g.gain.exponentialRampToValueAtTime(vol * v, t + 0.004); g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    o.connect(g); g.connect(m); o.start(t); o.stop(t + dur + 0.03);
  }
}

// Cada clic es la siguiente nota de un paseo al azar por la pentatónica de Do (sube o baja 1–2 pasos, nunca repite): son mini melodías, nunca el mismo "pip".
const PENTA = [523.25, 587.33, 659.25, 783.99, 880, 1046.5, 1174.66, 1318.51, 1568];
let ultima = 3;
function siguienteNota(): number {
  const paso = (Math.random() < 0.5 ? -1 : 1) * (Math.random() < 0.3 ? 2 : 1);
  let n = ultima + paso;
  if (n < 0 || n >= PENTA.length) n = ultima - paso;
  n = Math.min(PENTA.length - 1, Math.max(0, n));
  if (n === ultima) n = ultima > 0 ? ultima - 1 : 1;
  ultima = n;
  return PENTA[n] ?? 784;
}

export const eco = {
  tap: (): void => pluck(siguienteNota(), 0.05 * (0.85 + Math.random() * 0.3)),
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
    // composedPath y no closest: Teoría redibuja al tocar un acorde y el botón ya no está en el documento al llegar aquí.
    if (!t || e.composedPath().some(n => n instanceof Element && n.matches('#timer, #teoria, #ecos, .rr-oir, .sin-eco'))) return;   // el timer y Teoría tienen su propio sonido; "▶ Oír", Reproducir y el dictado suenan solo con el piano (`sin-eco`)
    ES_NAV.has(t.id) ? eco.pagina() : eco.tap();
  });
}
