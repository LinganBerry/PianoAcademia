// Dos aparatos que practican por separado no se borran nada al sincronizar.
import test from 'node:test';
import assert from 'node:assert/strict';

const almacen = (ini = {}) => { const m = new Map(Object.entries(ini).map(([k, v]) => [k, JSON.stringify(v)])); return { getItem: k => m.get(k) ?? null, setItem: (k, v) => m.set(k, String(v)), removeItem: k => m.delete(k), leer: k => JSON.parse(m.get(k) ?? 'null') }; };
globalThis.localStorage = almacen();
const A = await import('../src/core/almacenamiento.ts');

test('tonalidades: se juntan los intentos de los dos aparatos', () => {
  const uno = ['2026-12-01', 'a', 1, 100], mio = ['2026-12-02', 'b', 1, 200], suyo = ['2026-12-03', 'c', 1, 300];
  const alm = almacen({ 'repertorio-tonos-v1': { C: { n: 3, a: 3, f: '2026-12-02', h: [uno, mio] } } });
  A.restaurarProgreso({ 'repertorio-tonos-v1': { C: { n: 2, a: 2, f: '2026-12-03', h: [uno, suyo] } } }, alm);
  const c = alm.leer('repertorio-tonos-v1').C;
  assert.deepEqual(c.h, [uno, mio, suyo]);
  assert.deepEqual([c.n, c.a, c.f], [3, 3, '2026-12-03']);
  assert.deepEqual(A.restaurarProgreso({ 'repertorio-tonos-v1': { C: c } }, alm).puso, [], 'repetir no cambia nada');
});

test('«Hoy en el piano»: los días completados se suman aunque lo de aquí sea más reciente', () => {
  const hoy = { f: '2026-12-31', tono: 'C', pasos: [false, false, false], dias: ['2026-12-31'] };
  const alm = almacen({ 'repertorio-hoy-v1': hoy, 'repertorio-ajustes-t-v1': { 'repertorio-hoy-v1': 2000 } });
  A.restaurarAjustes({ 'repertorio-hoy-v1': { t: 1000, v: { ...hoy, tono: 'G', dias: ['2026-12-29', '2026-12-30'] } } }, alm);
  const h = alm.leer('repertorio-hoy-v1');
  assert.deepEqual(h.dias, ['2026-12-29', '2026-12-30', '2026-12-31']);
  assert.equal(h.tono, 'C', 'lo demás sigue siendo lo más reciente');
});

test('guardar un ajuste sin cambiarlo no lo hace pasar por más nuevo', async () => {
  globalThis.localStorage = almacen({ 'repertorio-rearm-nivel': 2, 'repertorio-ajustes-t-v1': { 'repertorio-rearm-nivel': 1000 } });
  A.guardar('repertorio-rearm-nivel', 2);
  assert.equal(localStorage.leer('repertorio-ajustes-t-v1')['repertorio-rearm-nivel'], 1000);
  A.guardar('repertorio-rearm-nivel', 3);
  assert.ok(localStorage.leer('repertorio-ajustes-t-v1')['repertorio-rearm-nivel'] > 1000);
});

const ses = (id, f, n = 1) => ({ id, t: 'intervalos', l: 1, f, n, a: n, ms: 10, q: Array.from({ length: n }, () => ['x', true, 10]) });
test('práctica: al mezclar no se pierden sesiones y gana la versión más completa', () => {
  const mias = Array.from({ length: 200 }, (_, i) => ses('m' + String(i).padStart(3, '0'), '2026-12-01'));
  const alm = almacen({ 'repertorio-practica-v1': { servidor: [], pend: [...mias.slice(0, 199), ses('media', '2026-12-02', 1)], apartadas: [] } });
  A.restaurarProgreso({ 'repertorio-practica-v1': { servidor: [], pend: [ses('suya', '2026-12-03'), ses('media', '2026-12-02', 5)] } }, alm);
  const p = alm.leer('repertorio-practica-v1'), todas = [...p.servidor, ...p.pend];
  assert.equal(todas.length, 201);
  assert.equal(todas.find(s => s.id === 'media').n, 5);
});
