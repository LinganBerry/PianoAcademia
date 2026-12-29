/**
 * Un solo vigilante para todo el sonido de la app (ecos, TimerPiano, metrónomo y Tone.js).
 * En iPhone, al bloquear la pantalla, cambiar de app o recibir una llamada, el navegador deja los AudioContext en
 * "suspended" o "interrupted"; a veces el resume() no responde o el contexto dice "running" sin avanzar (queda mudo hasta recargar).
 * Aquí se anotan todos los contextos que crea la página (también el de Tone.js), y al volver y en el siguiente toque:
 *  1. se reanudan (con un buffer silencioso dentro del gesto, que es lo que destraba iOS);
 *  2. si no reanudan o no avanzan, se cierran como "muertos": cada módulo pregunta `utilizable()` y crea uno nuevo.
 * Además se pide la sesión de audio "playback" (iOS 16.4+): el sonido deja de depender del interruptor de silencio.
 */
type ConstructorAudio = new (opciones?: AudioContextOptions) => AudioContext;
type VentanaAudio = Window & { AudioContext?: ConstructorAudio; webkitAudioContext?: ConstructorAudio };

const vivos = new Set<AudioContext>();
const muertos = new WeakSet<AudioContext>();    // dijeron "running" (o no reanudaron) sin avanzar: no se vuelven a usar
const dudosos = new WeakSet<AudioContext>();    // pudieron quedar mal al salir de la app o al interrumpirse: se comprueban al volver
const revisando = new WeakSet<AudioContext>();
const estado = (c: AudioContext): AudioContextState => c.state;   // se vuelve a leer: puede haber cambiado durante las esperas
const espera = (ms: number): Promise<void> => new Promise(ok => setTimeout(ok, ms));

/** ¿Se puede seguir usando este contexto? Si no, hay que crear otro. */
export const utilizable = (c: AudioContext | null | undefined): c is AudioContext => !!c && c.state !== 'closed' && !muertos.has(c);

function seguir(Original: ConstructorAudio): ConstructorAudio {
  return class extends Original {
    constructor(o?: AudioContextOptions) {
      super(o); vivos.add(this);
      this.addEventListener('statechange', () => { if (this.state === 'closed') vivos.delete(this); else if (this.state !== 'running') dudosos.add(this); });
    }
  };
}

/** Un buffer de una muestra en silencio, dentro de un toque: es lo que desbloquea el audio en iOS. */
function silencio(c: AudioContext): void {
  try { const s = c.createBufferSource(); s.buffer = c.createBuffer(1, 1, 22050); s.connect(c.destination); s.start(0); } catch { /* nada */ }
}

/**
 * iPhone (WebKit): tras un rato en segundo plano un contexto puede decir "running" y avanzar el reloj sin que salga nada.
 * Eso no se puede detectar desde la página, así que pasado este tiempo fuera se desechan todos y se crean nuevos al usarlos.
 */
export const FUERA_MAX_MS = 15000;
let ocultoDesde = 0;
type ConSesion = Navigator & { audioSession?: { type: string } };
function sesion(tipo: 'auto' | 'playback'): void {
  try { const a = (navigator as ConSesion).audioSession; if (a) a.type = tipo; } catch { /* sin API */ }
}
// WebKit puede seguir creyendo que la sesión de audio está activa y no pedirla otra vez: cambiar el tipo y volver lo obliga.
function renovarSesion(): void { sesion('auto'); setTimeout(() => sesion('playback'), 1000); }
function volver(): void {
  if (ocultoDesde && Date.now() - ocultoDesde >= FUERA_MAX_MS) { renovarSesion(); [...vivos].forEach(matar); }
  ocultoDesde = 0;
  despertar(false);
}

async function revisar(c: AudioContext, gesto: boolean): Promise<void> {
  if (!utilizable(c)) return;
  // Ya hay una revisión sin toque esperando: el toque no se puede perder, iOS solo reanuda dentro de él.
  if (revisando.has(c)) { if (gesto && c.state !== 'running') { silencio(c); void c.resume().catch(() => { /* se reintenta */ }); } return; }
  if (c.state === 'running' && !dudosos.has(c)) return;     // sano y sin sospecha: no se toca
  revisando.add(c);
  try {
    if (gesto) silencio(c);
    if (c.state !== 'running') {
      const bien = await Promise.race([c.resume().then(() => true, () => false), espera(1500).then(() => false)]);
      if (!bien && gesto && estado(c) !== 'running') { matar(c); return; }   // con un toque de por medio y sin responder: está muerto
      if (!bien) return;                                                 // sin toque aún: se reintenta en el siguiente evento
    }
    const t = c.currentTime; await espera(300);
    if (estado(c) === 'running' && c.currentTime === t) { matar(c); return; }   // "running" pero el reloj no avanza: mudo
    dudosos.delete(c);
  } finally { revisando.delete(c); }
}
function matar(c: AudioContext): void { muertos.add(c); vivos.delete(c); void c.close().catch(() => { /* ya estaba cerrado */ }); }

const despertar = (gesto: boolean): void => { vivos.forEach(c => { if (c.state === 'closed') vivos.delete(c); else void revisar(c, gesto); }); };

export function mantenerAudioVivo(): void {
  const w = window as VentanaAudio;
  try {
    if (w.AudioContext) w.AudioContext = seguir(w.AudioContext);
    if (w.webkitAudioContext && !w.AudioContext) w.webkitAudioContext = seguir(w.webkitAudioContext);
  } catch { /* si el navegador no deja, queda el reintento de cada módulo */ }
  sesion('playback');
  document.addEventListener('visibilitychange', () => { if (document.hidden) { ocultoDesde = Date.now(); vivos.forEach(c => dudosos.add(c)); } else volver(); });
  window.addEventListener('pagehide', () => { ocultoDesde ||= Date.now(); });
  window.addEventListener('pageshow', volver);
  window.addEventListener('focus', () => despertar(false));
  for (const ev of ['pointerdown', 'touchend', 'keydown'] as const) document.addEventListener(ev, () => despertar(true), { capture: true, passive: true });
}
