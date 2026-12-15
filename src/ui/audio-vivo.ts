/**
 * Audio que no se muere: al salir de la app y volver (o al bloquear el teléfono), el navegador deja los AudioContext
 * en "suspended" o "interrupted" y nadie los despertaba, así que no volvía a sonar nada hasta recargar.
 * Aquí se anotan todos los contextos que crea la página (también el de Tone.js) y se reanudan al volver y en el siguiente toque.
 */
type ConstructorAudio = new (opciones?: AudioContextOptions) => AudioContext;
type VentanaAudio = Window & { AudioContext?: ConstructorAudio; webkitAudioContext?: ConstructorAudio };

const vivos = new Set<AudioContext>();

function seguir(Original: ConstructorAudio): ConstructorAudio {
  return class extends Original { constructor(o?: AudioContextOptions) { super(o); vivos.add(this); } };
}

function despertar(): void {
  vivos.forEach(c => {
    if (c.state === 'closed') { vivos.delete(c); return; }
    if (c.state !== 'running') c.resume().catch(() => { /* hace falta un toque: se reintenta en el siguiente */ });
  });
}

export function mantenerAudioVivo(): void {
  const w = window as VentanaAudio;
  try {
    if (w.AudioContext) w.AudioContext = seguir(w.AudioContext);
    if (w.webkitAudioContext && !w.AudioContext) w.webkitAudioContext = seguir(w.webkitAudioContext);
  } catch { /* si el navegador no deja, queda el reintento de cada módulo */ }
  document.addEventListener('visibilitychange', () => { if (!document.hidden) despertar(); });
  window.addEventListener('pageshow', despertar);
  window.addEventListener('focus', despertar);
  for (const ev of ['pointerdown', 'touchend', 'keydown'] as const) document.addEventListener(ev, despertar, { capture: true, passive: true });
}
