/**
 * Metrónomo: clic con Web Audio, sin cargar nada extra. El primer tiempo de cada compás suena más agudo.
 * Programa los clics un poco antes de que toquen (así no se desfasa aunque la página se ocupe).
 */
import type { ControlMetronomo } from '../types';

export const MIN = 30, MAX = 240;
const POR_DEFECTO = 100, TIEMPOS = 4, ADELANTO = 0.12, CADA_MS = 25;
const CLAVE = 'repertorio-metronomo-bpm', CLAVE_HUECOS = 'repertorio-metronomo-huecos';

type ConstructorAudio = new () => AudioContext;
interface VentanaAudio { AudioContext?: ConstructorAudio; webkitAudioContext?: ConstructorAudio }
const constructorAudio = (): ConstructorAudio | undefined => { const w = globalThis as VentanaAudio; return w.AudioContext ?? w.webkitAudioContext; };

export const limitar = (b: unknown): number => { const n = Math.round(Number(b)); return Number.isFinite(n) ? Math.min(MAX, Math.max(MIN, n)) : POR_DEFECTO; };
export const hayAudio = (): boolean => Boolean(constructorAudio());

const nuevoContexto = (): AudioContext => { const C = constructorAudio(); if (!C) throw new Error('Sin Web Audio'); return new C(); };
const leerBpm = (): number => { try { return limitar(localStorage.getItem(CLAVE) || POR_DEFECTO); } catch { return POR_DEFECTO; } };
const leerHuecos = (): boolean => { try { return localStorage.getItem(CLAVE_HUECOS) === '1'; } catch { return false; } };
const guardarHuecos = (v: boolean): void => { try { localStorage.setItem(CLAVE_HUECOS, v ? '1' : '0'); } catch { /* nada */ } };
const guardarBpm = (b: number): void => { try { localStorage.setItem(CLAVE, String(b)); } catch { /* nada */ } };

/** `fabrica` y `azar` son inyectables para poder probarlo sin audio ni azar. */
export function crear(fabrica?: () => AudioContext, azar: () => number = Math.random): ControlMetronomo {
  let ctx: AudioContext | null = null, reloj: ReturnType<typeof setInterval> | null = null;
  let sonando = false, sig = 0, n = 0, bpm = leerBpm(), huecos = leerHuecos(), mudos = 0, callado = false;

  function clic(c: AudioContext, t: number, acento: boolean): void {
    const o = c.createOscillator(), g = c.createGain();
    o.frequency.value = acento ? 1500 : 1000;
    g.gain.setValueAtTime(0.0001, t);
    g.gain.exponentialRampToValueAtTime(acento ? 0.5 : 0.3, t + 0.002);
    g.gain.exponentialRampToValueAtTime(0.0001, t + 0.05);
    o.connect(g); g.connect(c.destination);
    o.start(t); o.stop(t + 0.06);
  }
  // Silencios al azar: los 2 primeros compases suenan siempre; después cada compás tiene 4 de 10 de quedar mudo,
  // nunca más de 2 seguidos, y el primer tiempo del compás siguiente siempre vuelve a sonar.
  function decidir(): boolean {
    if (n < 2 * TIEMPOS || mudos >= 2) { mudos = 0; return false; }
    const mudo = azar() < 0.4; mudos = mudo ? mudos + 1 : 0; return mudo;
  }
  function paso(): void {
    if (!ctx) return;
    while (sig < ctx.currentTime + ADELANTO) {
      const primero = n % TIEMPOS === 0;
      if (primero) callado = huecos && decidir();
      if (!callado) clic(ctx, sig, primero);
      sig += 60 / bpm; n++;
    }
  }
  function iniciar(): boolean {
    if (sonando) return true;
    try { ctx = ctx ?? (fabrica ?? nuevoContexto)(); } catch { return false; }
    try { void ctx.resume(); } catch { /* nada */ }
    sig = ctx.currentTime + 0.06; n = 0; mudos = 0; callado = false; sonando = true;
    reloj = setInterval(paso, CADA_MS); paso();
    return true;
  }
  function parar(): void { if (reloj) clearInterval(reloj); reloj = null; sonando = false; }
  return {
    bpm: () => bpm,
    fijar: b => { bpm = limitar(b); guardarBpm(bpm); return bpm; },   // el nuevo tempo se aplica desde el siguiente clic
    huecos: () => huecos,
    fijarHuecos: v => { huecos = !!v; guardarHuecos(huecos); if (!huecos) callado = false; return huecos; },
    sonando: () => sonando, iniciar, parar,
    alternar: () => (sonando ? (parar(), false) : iniciar())
  };
}
