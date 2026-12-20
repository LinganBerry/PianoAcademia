// Pruebas del piano compartido (src/ui/piano.ts) con un Tone falso que imita lo que de verdad hace el Sampler de Tone:
// `triggerAttackRelease` saca las notas de la lista de «sonando» al instante, así que `releaseAll` ya no las encuentra.
import test from 'node:test';
import assert from 'node:assert/strict';

const fuentes = [];
const midiDe = f => Math.round(69 + 12 * Math.log2(f / 440));
class Sampler {
  constructor(o) { this.volume = { value: 0 }; this.release = o.release; this._activeSources = new Map(); setTimeout(o.onload, 0); this.sala = null; }
  connect(s) { this.sala = s; } disconnect() { this.sala = null; } toDestination() {}
  triggerAttack(f) {
    for (const n of [].concat(f)) {
      const m = midiDe(n), fuente = { fadeOut: this.release, parada: false, fadeAlParar: null, stop() { this.parada = true; this.fadeAlParar = this.fadeOut; } };
      fuentes.push(fuente); if (!this._activeSources.has(m)) this._activeSources.set(m, []); this._activeSources.get(m).push(fuente);
    }
  }
  triggerRelease(f) { for (const n of [].concat(f)) { const m = midiDe(n); (this._activeSources.get(m) ?? []).forEach(x => x.stop()); this._activeSources.set(m, []); } }
  triggerAttackRelease(f) { this.triggerAttack(f); /* en Tone la parada queda programada, no inmediata: */ for (const n of [].concat(f)) this._activeSources.set(midiDe(n), []); }
  releaseAll() { this._activeSources.forEach(l => { while (l.length) l.shift().stop(); }); }
}
let salas = 0, salasCerradas = 0;
class Reverb { constructor() { salas++; } toDestination() { return this; } dispose() { salasCerradas++; } }
globalThis.window = globalThis;
globalThis.Tone = { Sampler, Reverb, PolySynth: Sampler, Synth: {}, Frequency: m => ({ toFrequency: () => 440 * 2 ** ((m - 69) / 12) }), start: async () => {}, getContext: () => ({ rawContext: { state: 'running' } }) };
globalThis.document = { querySelectorAll: () => [] };
const P = await import('../src/ui/piano.ts');
P.crearPiano();
await new Promise(r => setTimeout(r, 10));   // el piano falso «carga»
const pausa = ms => new Promise(r => setTimeout(r, ms));
const sinParar = () => fuentes.filter(f => !f.parada).length;

test('el modelo reproduce el fallo: con triggerAttackRelease, releaseAll no corta nada', () => {
  fuentes.length = 0;
  const inst = P.instrumento();
  inst.triggerAttackRelease([261.63, 329.63], 2.2); inst.releaseAll();
  assert.equal(sinParar(), 2, 'las notas siguen sonando: es el bug que había');
  fuentes.forEach(f => f.stop());
});

test('tocarNotas + parar: todo lo que sonaba se corta', () => {
  fuentes.length = 0;
  P.tocarNotas([261.63, 329.63, 392], 2.2);
  assert.equal(sinParar(), 3);
  P.parar();
  assert.equal(sinParar(), 0);
});

test('tocarNotas: sin parar, las notas se sueltan solas al cumplirse la duración', async () => {
  fuentes.length = 0;
  P.tocarNotas(261.63, 0.05);
  assert.equal(sinParar(), 1);
  await pausa(90);
  assert.equal(sinParar(), 0);
});

test('parar cancela las notas que aún no habían empezado (arpegio, progresión)', async () => {
  fuentes.length = 0;
  await P.tocarPasos([{ midis: [60], en: 0, dur: 2 }, { midis: [64], en: 60, dur: 2 }, { midis: [67], en: 120, dur: 2 }]);
  await pausa(10);
  P.parar();
  await pausa(200);
  assert.equal(fuentes.length, 1, 'solo llegó a sonar la primera');
  assert.equal(sinParar(), 0);
});

test('cortar: desvanecimiento corto (no el segundo de release) y reverb nueva', async () => {
  fuentes.length = 0;
  P.tocarNotas([261.63, 392], 2.2);
  const antes = salas, cerradas = salasCerradas;
  P.cortar();
  assert.equal(sinParar(), 0);
  assert.ok(fuentes.every(f => f.fadeAlParar <= 0.1), 'el corte desvanece en menos de 0,1 s');
  await pausa(150);
  assert.equal(salas, antes + 1, 'se hizo una reverb en blanco');
  assert.equal(salasCerradas, cerradas + 1, 'y se cerró la vieja (su cola ya no suena)');
});

test('cortar sin haber sonado nada no toca la reverb', async () => {
  await pausa(5100);
  const antes = salas;
  P.cortar(); await pausa(150);
  assert.equal(salas, antes);
});

test('cortar y volver a tocar enseguida: no se cambia la reverb debajo del sonido nuevo', async () => {
  fuentes.length = 0;
  P.tocarNotas(261.63, 2);
  const antes = salas;
  P.cortar();
  P.tocarNotas(329.63, 2);   // otro acorde antes de los 90 ms
  await pausa(150);
  assert.equal(salas, antes, 'no hubo cambio de reverb');
  assert.equal(sinParar(), 1, 'el acorde nuevo sigue sonando');
  P.parar();
});
