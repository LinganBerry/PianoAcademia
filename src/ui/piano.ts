/**
 * Librerías de teoría y sonido (Tonal y Tone.js, de /vendor, se bajan al usarlas) y el piano compartido.
 * Tone.js (https://github.com/Tonejs/Tone.js, MIT) + piano de cola Salamander Grand de Alexander Holm (CC BY 3.0),
 * muestras en vendor/piano/ (de https://github.com/Tonejs/audio). Si el piano no carga, suena un sintetizador simple.
 * Lo usan Teoría y (más adelante) Practicar: aquí no hay nada de pantalla salvo avisar el estado del piano.
 */
import type { PasoAudio, ToneInstrumento, ToneLib, ToneSala, TonalLib } from '../types';

interface Ventana { Tonal?: TonalLib; Tone?: ToneLib }
const ventana = (): Ventana => window as unknown as Ventana;

const VOLUMEN_PIANO = -2; // dB; medido: un acorde de 6 notas llega a 0.82 de 1.0 sin esto, así que queda margen
const PIANO: Record<string, string> = { A0: 'A0.mp3', C8: 'C8.mp3' };
for (let o = 1; o <= 7; o++) Object.assign(PIANO, { ['C' + o]: `C${o}.mp3`, ['D#' + o]: `Ds${o}.mp3`, ['F#' + o]: `Fs${o}.mp3`, ['A' + o]: `A${o}.mp3` });

function cargarScript(src: string, alCargar: () => void): Promise<void> {
  return new Promise((ok, no) => {
    const s = document.createElement('script');
    s.src = src;
    s.onload = () => { alCargar(); ok(); };
    s.onerror = () => no(new Error('sin librería'));
    document.head.append(s);
  });
}

// --- Tonal ---
let cargandoTonal: Promise<TonalLib> | null = null;
export function cargarTonal(): Promise<TonalLib> {
  const ya = ventana().Tonal;
  if (ya) return Promise.resolve(ya);
  if (!cargandoTonal) {
    cargandoTonal = cargarScript('/vendor/tonal.min.js', () => { /* queda en window.Tonal */ })
      .then(() => { const T = ventana().Tonal; if (!T) throw new Error('sin librería'); return T; })
      .catch((e: unknown) => { cargandoTonal = null; throw e; });
  }
  return cargandoTonal;
}

// --- Tone ---
let cargandoTone: Promise<void> | null = null;
export function cargarTone(): Promise<void> {
  if (ventana().Tone) return Promise.resolve();
  if (!cargandoTone) {
    // Tone usaría un worker interno por blob:, que la política de seguridad bloquea; se le pide el reloj normal.
    cargandoTone = cargarScript('/vendor/Tone.js', () => { try { const t = ventana().Tone; if (t) t.getContext().clockSource = 'timeout'; } catch { /* sigue igual */ } })
      .catch((e: unknown) => { cargandoTone = null; throw e; });
  }
  return cargandoTone;
}
export const toneCargado = (): ToneLib | null => ventana().Tone ?? null;

// --- piano ---
let piano: ToneInstrumento | null = null, pianoListo = false, pianoFallo = false, respaldo: ToneInstrumento | null = null;
let enCola: ReturnType<typeof setTimeout>[] = [];
let sala: ToneSala | null = null, ultimoSonido = 0, sonidos = 0;   // `ultimoSonido`: cuándo se pidió el instrumento por última vez (para no rehacer la reverb si no sonó nada)

export const estadoPiano = (): string => (pianoListo ? 'Toca las teclas para oírlas.' : pianoFallo ? 'No se pudo cargar el piano: suena un sintetizador simple.' : 'Cargando piano…');
const avisar = (): void => document.querySelectorAll('.estado-piano').forEach(n => { n.textContent = estadoPiano(); });

export function crearPiano(): void {
  const Tone = ventana().Tone;
  if (piano || !Tone) return;
  const p = new Tone.Sampler({ urls: PIANO, baseUrl: '/vendor/piano/', release: 0.5, onload: () => { pianoListo = true; avisar(); }, onerror: () => { pianoFallo = true; avisar(); } });
  piano = p;
  p.volume.value = VOLUMEN_PIANO;
  conectarSala(p);
}
/** Un poco de sala para que no suene seco; si falla, el piano suena directo. */
function conectarSala(p: ToneInstrumento): void {
  const Tone = ventana().Tone; if (!Tone) return;
  try { const s = new Tone.Reverb({ decay: 1.6, wet: 0.15 }); s.toDestination(); sala = s; p.connect(s); } catch { sala = null; p.toDestination(); }
}
export function instrumento(): ToneInstrumento {
  ultimoSonido = Date.now(); sonidos++;
  if (pianoListo && piano) return piano;
  if (!respaldo) {
    const Tone = ventana().Tone;
    if (!Tone) throw new Error('Tone no está cargado');
    respaldo = new Tone.PolySynth(Tone.Synth, { oscillator: { type: 'triangle' }, envelope: { attack: 0.01, decay: 0.25, sustain: 0.25, release: 0.9 } });
    respaldo.toDestination();
    respaldo.volume.value = -14;
  }
  return respaldo;
}
export const frecuencia = (m: number): number => {
  const Tone = ventana().Tone;
  if (!Tone) throw new Error('Tone no está cargado');
  return Tone.Frequency(m, 'midi').toFrequency();
};
/** Programa algo para dentro de `ms`; `parar` lo cancela. */
export function encolar(ms: number, hacer: () => void): void {
  const t = setTimeout(() => { enCola = enCola.filter(x => x !== t); hacer(); }, ms);
  enCola.push(t);
}
/**
 * Toca notas y las suelta pasados `dur` segundos. NO usa `triggerAttackRelease` de Tone a propósito: ese método saca las notas de la lista
 * de sonando al instante (con su parada ya programada para dentro de `dur`), y entonces `releaseAll`, `parar` y `cortar` no encuentran
 * nada que cortar y el acorde suena hasta el final. Con la suelta propia (en `enCola`) las notas quedan en la lista hasta soltarse.
 */
export function tocarNotas(f: number | number[], dur: number, vel = 0.8): void {
  const inst = instrumento();
  inst.triggerAttack(f, undefined, vel);
  encolar(dur * 1000, () => { try { inst.triggerRelease(f); } catch { /* el instrumento ya no existe */ } });
}
export function parar(): void {
  enCola.forEach(clearTimeout);
  enCola = [];
  if (piano && pianoListo) piano.releaseAll();
  respaldo?.releaseAll();
}
/** Corte seco (botón ■). `parar` suelta las notas, pero el piano las desvanece durante su `release` (1 s) y se oye como si no parara: aquí se acorta ese desvanecimiento antes de soltar. */
const CORTE = 0.06;
export function cortar(): void {
  if (Date.now() - ultimoSonido > 5000) { parar(); return; }   // no sonó nada hace rato: no hay nada que cortar ni cola de reverb
  try {   // Tone no expone esto: si cambia por dentro, queda el `parar` normal
    const fuentes = (piano as unknown as { _activeSources?: Map<number, Array<{ fadeOut: number }>> } | null)?._activeSources;
    fuentes?.forEach(lista => lista.forEach(f => { f.fadeOut = CORTE; }));
    respaldo?.set?.({ envelope: { release: CORTE } });
  } catch { /* sigue con parar */ }
  parar();
  const sonidosAlCortar = sonidos;
  try { respaldo?.set?.({ envelope: { release: 0.9 } }); } catch { /* idem */ }   // el siguiente acorde vuelve a sonar con su cola natural
  // La reverb sigue sonando sola unos 2 s aunque ya no haya notas (eso es lo que se oía "en el fondo"): se cambia por otra en blanco cuando el desvanecimiento corto ya terminó.
  setTimeout(() => {
    if (!piano || !pianoListo || !sala || sonidos !== sonidosAlCortar) return;   // si ya volvió a sonar algo, esa reverb es la que se oye
    try { const vieja = sala; piano.disconnect?.(); conectarSala(piano); vieja.dispose(); } catch { /* queda la reverb anterior */ }
  }, 90);
}
export const esPiano = (): boolean => pianoListo;
/** Reanuda Tone; si su contexto murió (iPhone tras bloquear o interrumpir), le crea uno nuevo y rehace el piano. */
export async function despertarTone(): Promise<void> {
  const Tone = ventana().Tone; if (!Tone) return;
  try {
    if (Tone.getContext().rawContext?.state === 'closed') {
      parar(); piano = null; respaldo = null; pianoListo = pianoFallo = false;
      Tone.setContext(new Tone.Context({ clockSource: 'timeout' }));
      crearPiano();
    }
  } catch { /* si no se puede rehacer, sigue con lo que haya */ }
  await Tone.start();
}
/** Archivos que hacen falta para tocar sin internet (los usará "Preparar sin internet"): así la lista no se copia a mano. */
export const archivosAudio = (): string[] => ['/vendor/Tone.js', '/vendor/tonal.min.js', ...Object.values(PIANO).map(f => '/vendor/piano/' + f)];

/** Deja el piano real cargado al abrir la app, sin esperar a entrar a Teoría. Con «ahorro de datos» activado no se adelanta nada. */
export function prepararPiano(): void {
  if ((navigator as { connection?: { saveData?: boolean } }).connection?.saveData) return;
  setTimeout(() => { void cargarTone().then(crearPiano).catch(() => { /* se reintentará al usarlo */ }); }, 1500);
}

/** Piano compartido con Practicar (oído). Rechaza si no hay sonido. */
export async function tocarPasos(pasos: readonly PasoAudio[]): Promise<void> {
  await cargarTone(); crearPiano();
  const Tone = ventana().Tone;
  if (!Tone) throw new Error('Tone no está cargado');
  await despertarTone();
  for (let i = 0; i < 50 && !pianoListo && !pianoFallo; i++) await new Promise<void>(ok => setTimeout(ok, 100));   // espera hasta 5 s al piano real
  parar();
  for (const p of pasos) encolar(p.en ?? 0, () => tocarNotas(p.midis.map(frecuencia), p.dur ?? 1.2, p.vel));
}
