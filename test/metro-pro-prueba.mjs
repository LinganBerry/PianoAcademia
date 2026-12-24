// Pruebas de src/music/metro-pro.ts: plan de cada pulso, entrenador de tempo, swing, tap tempo y limpieza de la configuración. Ejecutar: npm test
import test from 'node:test';
import assert from 'node:assert/strict';
import * as M from '../src/music/metro-pro.ts';
const base = (c = {}) => M.limpiar(c);

test('plan: tiempo, compás y fuerza; el uno es fuerte y los demás suaves por defecto', () => {
  const c = base({ compas: '3/4', bpm: 120 });
  const p = Array.from({ length: 7 }, (_, i) => M.plan(c, i));
  assert.deepEqual(p.map(x => x.tiempo), [0, 1, 2, 0, 1, 2, 0]); assert.deepEqual(p.map(x => x.compas), [0, 0, 0, 1, 1, 1, 2]);
  assert.deepEqual(p.slice(0, 3).map(x => x.fuerza), [3, 1, 1]); assert.ok(p.every(x => Math.abs(x.dur - 0.5) < 1e-9));
});
test('subdivisión: las partes de un tiempo suman el tiempo y llevan fuerza menor', () => {
  for (const sub of [1, 2, 3, 4]) {
    const c = base({ sub, bpm: 60 }); const t = Array.from({ length: sub }, (_, i) => M.plan(c, i));
    assert.ok(Math.abs(t.reduce((s, x) => s + x.dur, 0) - 1) < 1e-9, 'sub ' + sub);
    t.slice(1).forEach(x => assert.equal(x.fuerza, 0.5));
  }
});
test('swing: la primera corchea dura más; al 50 % son iguales', () => {
  const a = base({ sub: 2, swing: 67, bpm: 60 }), s = [M.plan(a, 0), M.plan(a, 1)];
  assert.ok(s[0].dur > s[1].dur); assert.ok(Math.abs(s[0].dur + s[1].dur - 1) < 1e-9);
  const b = base({ sub: 2, swing: 50, bpm: 60 }); assert.equal(M.plan(b, 0).dur, M.plan(b, 1).dur);
});
test('swing en semicorcheas: actúa por pares y el pulso no cambia', () => {
  const c = base({ sub: 4, swing: 75, bpm: 60 }), d = [0, 1, 2, 3].map(i => M.plan(c, i).dur);
  assert.deepEqual(d, [0.375, 0.125, 0.375, 0.125]);
});
test('tiempo en mudo no suena, ni su subdivisión', () => {
  const c = base({ sub: 2, acentos: [3, 0, 1, 1] });
  assert.equal(M.plan(c, 2).fuerza, 0); assert.equal(M.plan(c, 3).fuerza, 0); assert.equal(M.plan(c, 0).fuerza, 3);
});
test('entrenador: sube cada N compases y se detiene en el tope', () => {
  const c = base({ entrena: true, bpm: 100, cada: 2, suma: 10, tope: 125 });
  const bpmEn = compas => M.plan(c, compas * 4).bpm;
  assert.deepEqual([0, 1, 2, 3, 4, 5, 9].map(bpmEn), [100, 100, 110, 110, 120, 120, 125]);
  assert.equal(M.plan(base({ bpm: 100 }), 400).bpm, 100, 'sin entrenador el tempo no cambia');
});
test('tap tempo: el promedio de los toques; un parón largo empieza de nuevo', () => {
  const m = []; assert.equal(M.tap(m, 0), null); assert.equal(M.tap(m, 500), 120); assert.equal(M.tap(m, 1000), 120);
  assert.equal(M.tap(m, 10000), null); assert.equal(M.tap(m, 10600), 100);
  assert.equal(M.tap([], 0) , null); const r = []; M.tap(r, 0); assert.equal(M.tap(r, 10), M.MAX, 'nunca pasa del máximo');
});
test('limpiar: valores raros vuelven a algo válido y el compás ajusta los acentos', () => {
  const c = base({ bpm: 9999, compas: '13/8', sub: 7, swing: 'x', acentos: 'no', sonido: 'tuba', vol: 5, cada: 0 });
  assert.equal(c.bpm, M.MAX); assert.equal(c.compas, '4/4'); assert.equal(c.sub, 1); assert.equal(c.swing, 50); assert.deepEqual(c.acentos, [3, 1, 1, 1]);
  assert.equal(c.sonido, 'clic'); assert.equal(c.vol, 1); assert.equal(c.cada, 4);
  assert.equal(base({ compas: '12/8' }).acentos.length, 12); assert.equal(base(null).bpm, 100);
  assert.equal(M.nombreTempo(60), 'Larghetto'); assert.equal(M.nombreTempo(120), 'Allegro'); assert.equal(M.nombreTempo(300), 'Prestissimo');
});
