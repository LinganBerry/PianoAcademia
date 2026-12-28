// Pruebas del mapa de 24 tonalidades: registro por tono, estado, cuál toca trabajar, reto en tono fijo y respaldo. Ejecutar: npm test
import test from 'node:test';
import assert from 'node:assert/strict';
const memoria = new Map();
globalThis.localStorage = { getItem: k => (memoria.has(k) ? memoria.get(k) : null), setItem: (k, v) => memoria.set(k, String(v)), removeItem: k => memoria.delete(k) };
globalThis.document = { body: null };
import * as P from '../src/music/progresiones.ts';
import * as L from '../src/core/almacenamiento.ts';

test('hay 24 tonalidades: 12 mayores y 12 menores', () => {
  assert.equal(P.TODAS.length, 24); assert.equal(new Set(P.TODAS).size, 24); assert.equal(P.TODAS.filter(t => t.endsWith('m')).length, 12);
});
test('registrar por tonalidad cuenta intentos, aciertos y fecha; ignora tonos inventados', () => {
  const t = {}; P.registrarTono(t, 'Eb', true, '2026-12-01'); P.registrarTono(t, 'Eb', false, '2026-12-02'); P.registrarTono(t, 'H#', true, '2026-12-02');
  assert.deepEqual(t, { Eb: { n: 2, a: 1, f: '2026-12-02' } });
});
test('dominada exige 3 canciones, 3 días, a tiempo y reciente', () => {
  const t = {}; ['01', '02', '03', '04'].forEach((d, i) => P.registrarTono(t, 'C', true, '2026-12-' + d, 'cancion' + (i % 3) + '|0', 10000));
  assert.equal(P.estadoTono(t.C, '2026-12-05'), 'dominada'); assert.equal(P.estadoTono(t.C, '2027-01-10'), 'proceso');
  const u = {}; for (let i = 0; i < 6; i++) P.registrarTono(u, 'C', true, '2026-12-01', 'misma|0', 10000);
  assert.equal(P.estadoTono(u.C, '2026-12-02'), 'proceso');
  assert.equal(P.estadoTono(undefined), 'nuevo');
});
test('siguiente: primero lo que nunca tocaste; luego lo que peor sale; respeta las calidades disponibles', () => {
  const tonos = Object.fromEntries(P.TODAS.map(t => [t, { n: 10, a: 10, f: '2026-12-01' }]));
  tonos.G = { n: 10, a: 5, f: '2026-12-05' }; tonos.Am = { n: 10, a: 2, f: '2026-12-05' };
  assert.equal(P.siguienteTono(tonos), 'Am'); assert.equal(P.siguienteTono(tonos, Math.random, ['M']), 'G');
  delete tonos.Fm; assert.equal(P.siguienteTono(tonos, () => 0), 'Fm');
  const todas = Object.fromEntries(P.TODAS.map(t => [t, { n: 9, a: 9, f: t === 'D' ? '2026-01-01' : '2026-12-01' }]));
  assert.equal(P.siguienteTono(todas), 'D', 'si todo está dominado, repasa lo más antiguo');
});
test('limpiarTonos arregla datos rotos', () => {
  assert.deepEqual(P.limpiarTonos(null), {}); assert.deepEqual(P.limpiarTonos([1]), {});
  assert.deepEqual(P.limpiarTonos({ C: { n: 3, a: 9, f: 'x' }, Zz: { n: 1, a: 1 }, D: { n: 0, a: 0 } }), { C: { n: 3, a: 3, f: '' } });
});
const pool = [{ item: 'a|0', cal: 'M', tono: 'C', grupos: [['C', 'G', 'Am', 'F']] }, { item: 'b|0', cal: 'm', tono: 'Am', grupos: [['Am', 'F', 'C', 'G']] }];
test('reto en tono fijo: siempre sale en esa tonalidad y de su calidad', () => {
  for (let i = 0; i < 20; i++) {
    const r = P.crearReto(pool, { fijo: 'Eb' }, Math.random); assert.equal(r.destino, 'Eb'); assert.equal(r.cal, 'M'); assert.equal(r.acordes, 'Eb Bb Cm Ab');
    assert.equal(P.crearReto(pool, { fijo: 'Gm' }, Math.random).cal, 'm');
  }
  assert.equal(P.crearReto([pool[0]], { fijo: 'Gm' }, Math.random), null, 'sin canciones menores no hay reto en menor');
});
test('copia de progreso: las tonalidades se suman y gana el registro con más intentos', () => {
  localStorage.setItem('repertorio-tonos-v1', JSON.stringify({ C: { n: 5, a: 4, f: '2026-12-01' }, D: { n: 2, a: 1, f: '2026-12-01' } }));
  L.restaurarProgreso({ 'repertorio-tonos-v1': { C: { n: 3, a: 3, f: '2026-12-09' }, D: { n: 6, a: 5, f: '2026-12-08' }, E: { n: 1, a: 1, f: '2026-12-08' } } });
  assert.deepEqual(JSON.parse(localStorage.getItem('repertorio-tonos-v1')), { C: { n: 5, a: 4, f: '2026-12-01' }, D: { n: 6, a: 5, f: '2026-12-08' }, E: { n: 1, a: 1, f: '2026-12-08' } });
  assert.ok(L.copiaProgreso().datos['repertorio-tonos-v1']);
});
