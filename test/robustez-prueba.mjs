// Datos guardados dañados y fechas: nada de esto puede dejar la app sin abrir ni perder canciones.
import test from 'node:test';
import assert from 'node:assert/strict';

const m = new Map();
globalThis.localStorage = { getItem: k => m.get(k) ?? null, setItem: (k, v) => m.set(k, String(v)), removeItem: k => m.delete(k) };
const CLAVE = 'repertorio-canciones-v1';
/** El almacén guarda en memoria: cada caso lo carga de nuevo. */
const abrir = async (guardado, n) => { m.clear(); m.set(CLAVE, guardado); return import('../src/state/canciones/almacen.ts?caso=' + n); };

test('entradas rotas: la app abre y las canciones buenas siguen', async () => {
  const texto = JSON.stringify({ version: 2, canciones: [null, 7, { id: 'a1', titulo: 'MIA', tono: 'C' }] });
  const A = await abrir(texto, 1);
  const [c] = A.publico().canciones;
  assert.equal(A.publico().canciones.length, 1);
  assert.deepEqual([c.titulo, c.artista, c.partes], ['MIA', '', []]);
  assert.equal(m.get(CLAVE + '-danada'), texto);
});

test('guardado ilegible: se aparta antes de escribir encima', async () => {
  const texto = '{"canciones":[{"id":"a","titulo":"MIA"';
  const A = await abrir(texto, 2);
  assert.equal(A.aplicar({ accion: 'guardar', cancion: { titulo: 'Nueva', tono: 'C' } }).ok, true);
  assert.equal(m.get(CLAVE + '-danada'), texto);
});

test('fecha local: año, mes y día del aparato', async () => {
  const { fechaLocal } = await import('../src/core/fecha.ts');
  assert.equal(fechaLocal(new Date(2027, 0, 1, 23, 59)), '2027-01-01');
  assert.equal(fechaLocal(new Date(2026, 11, 31, 0, 0)), '2026-12-31');
});
