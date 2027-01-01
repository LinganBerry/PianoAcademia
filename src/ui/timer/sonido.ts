/** El piano y las campanas de TimerPiano: todo sintetizado con Web Audio, sin archivos. */
import type { AreaId } from '../../types';
import { utilizable } from '../audio-vivo.ts';

export const BPM_MIN = 30, BPM_MAX = 240;
const acotar = (n: number, a: number, b: number): number => Math.max(a, Math.min(b, n));

let ctx: AudioContext | null = null, master: GainNode | null = null, reverb: GainNode | null = null;

/** Ruido que se apaga solo: suena a salita. */
function impulso(c: AudioContext, seg = 1.8, caida = 3): AudioBuffer {
  const largo = Math.floor(c.sampleRate * seg), buf = c.createBuffer(2, largo, c.sampleRate);
  for (let ch = 0; ch < 2; ch++) { const d = buf.getChannelData(ch); for (let i = 0; i < largo; i++) d[i] = (Math.random() * 2 - 1) * Math.pow(1 - i / largo, caida); }
  return buf;
}

export function init(): AudioContext | null {
  try {
    if (!ctx) {
      const AC = window.AudioContext ?? (window as Window & { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
      if (!AC) return null;
      const c = new AC();
      const comp = c.createDynamicsCompressor(); comp.threshold.value = -18; comp.ratio.value = 4; comp.connect(c.destination);
      const m = c.createGain(); m.gain.value = 0.9; m.connect(comp);
      const conv = c.createConvolver(); conv.buffer = impulso(c);
      const r = c.createGain(); r.gain.value = 0.28; r.connect(conv); conv.connect(comp);
      ctx = c; master = m; reverb = r;
    }
    if (!utilizable(ctx)) { ctx = master = reverb = null; return init(); }
    if (ctx.state !== 'running') ctx.resume().catch(() => { /* nada */ });   // 'suspended' e 'interrupted' (iPhone)
    return ctx;
  } catch { ctx = master = reverb = null; return null; }
}

const midi = (n: number): number => 440 * Math.pow(2, (n - 69) / 12);
const PENTA = [72, 74, 76, 79, 81, 84, 86, 88];                                   // todo lo que se toque al azar suena bien junto
const MOTIVO: Record<AreaId, readonly [number, number]> = { solfeo: [72, 79], hanon: [74, 81], oido: [76, 84], thompson: [79, 86] };   // la "firma" de dos notas de cada área

function nota(freq: number, en: number, dur: number, vol: number, voz?: 'campana'): void {
  const c = init(), m = master, r = reverb;
  if (!c || !m || !r) return;
  const parciales = voz === 'campana'
    ? [{ m: 1, g: 1, d: 1 }, { m: 2.76, g: 0.35, d: 0.7 }, { m: 5.4, g: 0.15, d: 0.4 }]
    : [{ m: 1, g: 1, d: 1 }, { m: 2, g: 0.42, d: 0.6 }, { m: 3, g: 0.18, d: 0.4 }, { m: 4.01, g: 0.08, d: 0.25 }];
  for (const p of parciales) {
    const o = c.createOscillator(), g = c.createGain(), t = c.currentTime + en;
    o.type = 'sine'; o.frequency.value = freq * p.m;
    g.gain.setValueAtTime(0.0001, t); g.gain.exponentialRampToValueAtTime(vol * p.g, t + 0.006); g.gain.exponentialRampToValueAtTime(0.0001, t + dur * p.d);
    o.connect(g); g.connect(m); g.connect(r); o.start(t); o.stop(t + dur * p.d + 0.05);
  }
}

/** Clic seco y corto, como un metrónomo de madera. */
function clic(freq: number, vol: number): void {
  const c = init(), m = master;
  if (!c || !m) return;
  const t = c.currentTime, o = c.createOscillator(), g = c.createGain();
  o.type = 'triangle'; o.frequency.setValueAtTime(freq * 1.6, t); o.frequency.exponentialRampToValueAtTime(freq, t + 0.03);
  g.gain.setValueAtTime(vol, t); g.gain.exponentialRampToValueAtTime(0.0001, t + 0.07);
  o.connect(g); g.connect(m); o.start(t); o.stop(t + 0.1);
}

export function silenciar(): void {
  if (!ctx) return;
  const c = ctx; ctx = master = reverb = null;
  c.close().catch(() => { /* nada */ });
}
export function paso(step: number): void {
  const i = Number.isFinite(step) ? Math.round(step) : 0;
  nota(midi(PENTA[acotar(i % PENTA.length, 0, PENTA.length - 1)] ?? 72), 0, 0.5, 0.11);
}
export const tap = (): void => clic(1400, 0.07);
export function mezcla(): void {
  Array.from({ length: 5 }, () => Math.floor(Math.random() * PENTA.length)).forEach((n, i) => nota(midi(PENTA[n] ?? 72), i * 0.055, 0.35, 0.08));
}
export const inicio = (): void => { [60, 67, 72, 76].forEach((n, i) => nota(midi(n), i * 0.09, 1.1, 0.16)); };
export function bloque(area: AreaId): void {
  const [a, b] = MOTIVO[area];
  nota(midi(a), 0, 0.9, 0.17); nota(midi(b), 0.14, 1.3, 0.17, 'campana');
}
/** 3, 2, 1 con el tono que sube. */
export const cuenta = (n: number): void => clic(900 + (4 - n) * 220, 0.1);
export function pausa(): void { nota(midi(79), 0, 0.5, 0.12); nota(midi(72), 0.1, 0.7, 0.12); }
export function reanuda(): void { nota(midi(72), 0, 0.5, 0.12); nota(midi(79), 0.1, 0.7, 0.12); }
export function fin(): void {
  [72, 76, 79, 84, 88].forEach((n, i) => nota(midi(n), i * 0.11, 1.8, 0.15, 'campana'));
  [60, 67, 76].forEach(n => nota(midi(n), 0.6, 2.6, 0.1));
}

/** Metrónomo 4/4 programado sobre el reloj de audio (no sobre setTimeout), así no se desfasa. Devuelve la función que lo detiene. */
export function metronomo(getBpm: () => number): () => void {
  const c = init();
  if (!c) return () => { /* sin audio */ };
  let tiempo = 0, siguiente = c.currentTime + 0.08, propio = c;
  const id = setInterval(() => {
    // Tras bloquear el teléfono el contexto puede quedar muerto (el vigilante lo cierra): se crea otro y se sigue.
    if (!utilizable(ctx)) init();
    const cx = ctx, m = master;
    if (!cx || !m) return;
    if (cx !== propio) { propio = cx; siguiente = cx.currentTime + 0.08; }
    else if (siguiente < cx.currentTime - 0.1) siguiente = cx.currentTime + 0.05;   // atrasado: no se sueltan todos los clics de golpe
    while (siguiente < cx.currentTime + 0.15) {
      const acento = tiempo % 4 === 0, t = siguiente, o = cx.createOscillator(), g = cx.createGain();
      o.type = 'triangle'; o.frequency.setValueAtTime(acento ? 1500 : 1000, t);
      g.gain.setValueAtTime(acento ? 0.5 : 0.32, t); g.gain.exponentialRampToValueAtTime(0.0001, t + 0.05);
      o.connect(g); g.connect(m); o.start(t); o.stop(t + 0.08);
      siguiente += 60 / acotar(getBpm(), BPM_MIN, BPM_MAX); tiempo++;
    }
  }, 25);
  return () => clearInterval(id);
}
