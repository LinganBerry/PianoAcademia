// Pruebas del voice leading (voces.js): lectura de acordes, notas quietas, rango y bajo. Ejecutar: npm test
import test from 'node:test';
import assert from 'node:assert/strict';
await import('../voces.js');
const V = globalThis.Voces, pcs = s => V.acorde(s).pcs.slice().sort((a, b) => a - b);

test('acordes: tipo, raíz y bajo con barra; lo que no se entiende da null', () => {
  assert.deepEqual(pcs('C'), [0, 4, 7]); assert.deepEqual(pcs('F#m7'), [1, 4, 6, 9]); assert.deepEqual(pcs('Bbmaj7'), [2, 5, 9, 10]);
  assert.deepEqual(pcs('Gsus4'), [0, 2, 7]); assert.equal(V.acorde('A/C#').bajo, 1); assert.equal(V.acorde('Am7b5').intervalos.length, 4);
  assert.equal(V.acorde('H'), null); assert.equal(V.acorde(''), null);
});
test('cada voicing tiene exactamente las notas del acorde, dentro del rango y compacto', () => {
  for (const sim of ['C', 'Dm7', 'G7', 'Ebmaj7', 'F#dim', 'Bm', 'Aadd9', 'C9']) {
    const [x] = V.conducir([sim]); const ac = V.acorde(sim);
    assert.deepEqual([...new Set(x.mano.map(m => m % 12))].sort((a, b) => a - b), ac.pcs.slice().sort((a, b) => a - b), sim);
    assert.ok(x.mano.every(m => m >= 55 && m <= 79), sim); assert.ok(x.mano[x.mano.length - 1] - x.mano[0] <= 14, sim);
    assert.equal(x.bajo % 12, ac.bajo); assert.ok(x.bajo >= 36 && x.bajo <= 47);
  }
});
test('voice leading: las notas comunes no se mueven y el movimiento es pequeño', () => {
  const r = V.conducir(['C', 'Am', 'F', 'G']);
  assert.equal(r[1].comunes, 2); assert.equal(r[2].comunes, 2);
  for (let i = 1; i < r.length; i++) assert.ok(V.mueve(r[i - 1].mano, r[i].mano) <= 12, 'salto grande entre ' + r[i - 1].nombre + ' y ' + r[i].nombre);
  const salto = r.slice(1).reduce((s, x, i) => s + V.mueve(r[i].mano, x.mano), 0), fundamental = ['C', 'Am', 'F', 'G'].map(s => { const a = V.acorde(s); return a.pcs.map(p => 60 + ((p - 0 + 12) % 12)).sort((p, q) => p - q); });
  assert.ok(salto < fundamental.slice(1).reduce((s, x, i) => s + V.mueve(fundamental[i], x), 0) || salto <= 12, 'mejor que todo en estado fundamental');
});
test('acordes raros no rompen la cadena', () => {
  const r = V.conducir(['C', '???', 'G']); assert.deepEqual(r[1].mano, []); assert.ok(r[2].mano.length === 3);
});
test('nombres de nota: bemoles en tonos con bemoles, sostenidos en el resto', () => {
  assert.equal(V.nombreNota(70, 'F'), 'Bb'); assert.equal(V.nombreNota(70, 'G'), 'A#'); assert.equal(V.nombreNota(61, 'Gm'), 'Db');
});
