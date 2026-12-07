// Pruebas de la lógica de Servicios (setlist): lista de canciones con el tono de cada una. Ejecutar: npm test
import test from 'node:test';
import assert from 'node:assert/strict';
await import('../servicios.js');
const S = globalThis.Servicios;
const cs = [{ id: 'a', titulo: 'Uno', artista: 'X', tono: 'G' }, { id: 'b', titulo: 'Dos', artista: 'Y', tono: 'D' }, { titulo: 'Sin id', artista: 'Z', tono: 'C' }];

test('limpiar: descarta lo roto, repetidos y tonos fuera de rango', () => {
  const e = S.limpiar({ servicios: [
    { id: 's1', nombre: '  Domingo  ', items: [{ k: 'a', t: 2 }, { k: 'a', t: 5 }, { k: 'b', t: 13 }, { k: '', t: 0 }, null, { k: 'c', t: -7 }] },
    { id: 's1', nombre: 'Repetido', items: [] }, { nombre: 'Sin id', items: [] }, null, { id: 's2', nombre: '', items: 'no' }
  ] });
  assert.deepEqual(e.servicios.map(s => s.id), ['s1', 's2']);
  assert.equal(e.servicios[0].nombre, 'Domingo'); assert.equal(e.servicios[1].nombre, 'Servicio');
  assert.deepEqual(e.servicios[0].items, [{ k: 'a', t: 2 }, { k: 'b', t: 1 }, { k: 'c', t: 5 }]);
  assert.deepEqual(S.limpiar('basura'), { servicios: [] }); assert.deepEqual(S.limpiar({ servicios: 3 }), { servicios: [] });
});

test('crear, agregar (sin repetir), mover y quitar', () => {
  const est = S.limpiar(null), s = S.crear(est, '  Servicio del domingo ');
  assert.equal(est.servicios.length, 1); assert.equal(s.nombre, 'Servicio del domingo'); assert.ok(s.id);
  assert.equal(S.agregar(s, cs[0]), true); assert.equal(S.agregar(s, cs[0]), false, 'no repite'); assert.equal(S.agregar(s, cs[1]), true); assert.equal(S.agregar(s, cs[2]), true);
  assert.deepEqual(s.items.map(x => x.k), ['a', 'b', 'Sin id|Z']);
  assert.equal(S.mover(s, 0, -1), false); assert.equal(S.mover(s, 2, 1), false); assert.equal(S.mover(s, 2, -1), true);
  assert.deepEqual(s.items.map(x => x.k), ['a', 'Sin id|Z', 'b']);
  S.quitar(s, 1); S.quitar(s, 9); assert.deepEqual(s.items.map(x => x.k), ['a', 'b']);
  assert.equal(S.agregar(s, {}), false, 'sin clave no entra');
});

test('cambiarTono da la vuelta entre -5 y +6 y no toca otras líneas', () => {
  const s = S.crear(S.limpiar(null), 'X'); S.agregar(s, cs[0]); S.agregar(s, cs[1]);
  assert.equal(S.cambiarTono(s, 0, 1), 1); assert.equal(S.cambiarTono(s, 0, 5), 6); assert.equal(S.cambiarTono(s, 0, 1), -5);
  assert.equal(S.cambiarTono(s, 0, -1), 6); assert.equal(s.items[1].t, 0); assert.equal(S.cambiarTono(s, 9, 1), 0);
  assert.deepEqual([0, 6, 7, -6, 12, -13].map(S.norm12), [0, 6, -5, 6, 0, -1]);
});

test('resolver: une cada línea con su canción; las que ya no existen quedan sin canción', () => {
  const s = { id: 's', nombre: 'X', items: [{ k: 'b', t: 2 }, { k: 'borrada', t: 0 }, { k: 'Sin id|Z', t: -1 }] };
  const r = S.resolver(s, cs);
  assert.deepEqual(r.map(x => x.c && x.c.titulo), ['Dos', null, 'Sin id']); assert.deepEqual(r.map(x => x.t), [2, 0, -1]); assert.deepEqual(r.map(x => x.i), [0, 1, 2]);
  assert.deepEqual(S.resolver(s, null).map(x => x.c), [null, null, null]);
});

test('claveDe: usa el id y, si no hay, título y artista', () => {
  assert.equal(S.claveDe(cs[0]), 'a'); assert.equal(S.claveDe(cs[2]), 'Sin id|Z'); assert.equal(S.claveDe(null), '');
});
