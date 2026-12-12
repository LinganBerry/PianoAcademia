// Pruebas de la mezcla de canciones al sincronizar (almacén de canciones): gana lo más reciente, la papelera viaja y nada queda a medias. Ejecutar: npm run test:legacy
import test from 'node:test';
import assert from 'node:assert/strict';
const memoria = new Map();
globalThis.localStorage = { getItem: k => (memoria.has(k) ? memoria.get(k) : null), setItem: (k, v) => memoria.set(k, String(v)), removeItem: k => memoria.delete(k) };
globalThis.REPERTORIO = { version: 2, nombre: '', intro: '', canciones: [] };
await import('../legacy/local.js'); await import('../legacy/almacen-local.js');
const A = globalThis.AlmacenCanciones;
const c = (id, titulo, actualizada, extra = {}) => ({ id, titulo, artista: 'X', tono: 'D', partes: [{ nombre: 'Coro', prog: 'D A Bm G' }], creada: actualizada, actualizada, ...extra });

test('fusionar: agrega lo nuevo; gana la más reciente; lo viejo no pisa lo nuevo', () => {
  A.aplicar({ accion: 'fusionar', canciones: [c('aaaa1111', 'Uno', '2026-01-02T00:00:00.000Z'), c('bbbb2222', 'Dos', '2026-01-02T00:00:00.000Z')] });
  A.aplicar({ accion: 'fusionar', canciones: [c('aaaa1111', 'Uno viejo', '2026-01-01T00:00:00.000Z'), c('bbbb2222', 'Dos nuevo', '2026-02-01T00:00:00.000Z')] });
  const t = Object.fromEntries(A.crudo().canciones.map(x => [x.id, x.titulo]));
  assert.deepEqual(t, { aaaa1111: 'Uno', bbbb2222: 'Dos nuevo' });
});
test('fusionar: la papelera viaja (borrada más reciente gana) y la copia cruda la conserva', () => {
  A.aplicar({ accion: 'fusionar', canciones: [c('aaaa1111', 'Uno', '2026-03-01T00:00:00.000Z', { borrada: true })] });
  assert.ok(!A.publico().canciones.some(x => x.id === 'aaaa1111')); assert.ok(A.crudo().canciones.find(x => x.id === 'aaaa1111').borrada);
});
test('fusionar: datos raros se omiten sin romper y un error no deja nada a medias', () => {
  const antes = A.crudo().canciones.length;
  const r = A.aplicar({ accion: 'fusionar', canciones: [null, { id: '../mal', titulo: 'x', tono: 'C' }, { id: 'cccc3333', titulo: '', tono: 'C' }, c('dddd4444', 'Cuatro', 'ayer')] });
  assert.equal(r.ok, true); assert.equal(r.j.nuevas, 1); assert.equal(r.j.omitidas, 3); assert.equal(A.crudo().canciones.length, antes + 1);
  assert.equal(A.aplicar({ accion: 'fusionar', canciones: 'no' }).ok, false);
});
