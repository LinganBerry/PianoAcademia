// Pruebas de api/sync.js (servidor de sincronización) con Redis simulado. Ejecutar: npm test
import test from 'node:test';
import assert from 'node:assert/strict';
process.env.SYNC_KEY = 'clave-correcta-123'; process.env.KV_REST_API_URL = 'http://redis.local'; process.env.KV_REST_API_TOKEN = 't';
let valor = null;
globalThis.fetch = async (u, o) => { const [cmd, , v] = JSON.parse(o.body); if (cmd === 'SET') { valor = v; return { ok: true, json: async () => ({ result: 'OK' }) }; } return { ok: true, json: async () => ({ result: valor }) }; };
const { default: h } = await import('../api/sync.js');
const llamar = (metodo, clave, body) => new Promise(ok => { const res = { cab: {}, setHeader(k, v) { this.cab[k] = v; }, status(c) { this.c = c; return this; }, json(j) { ok({ c: this.c, j, cab: this.cab }); } }; h({ method: metodo, headers: { 'x-sync-key': clave }, body }, res); });
test('sin clave o con clave mala: 401; con la buena: lee vacío', async () => {
  assert.equal((await llamar('GET', '')).c, 401); assert.equal((await llamar('GET', 'mala')).c, 401);
  const r = await llamar('GET', 'clave-correcta-123'); assert.equal(r.c, 200); assert.deepEqual(r.j, { rev: 0, estado: null }); assert.equal(r.cab['Cache-Control'], 'no-store');
});
test('PUT guarda con rev correcto y sube la revisión; rev viejo da 409 con lo último', async () => {
  const k = 'clave-correcta-123';
  assert.equal((await llamar('PUT', k, { rev: 0, estado: { a: 1 } })).j.rev, 1);
  const viejo = await llamar('PUT', k, { rev: 0, estado: { a: 2 } }); assert.equal(viejo.c, 409); assert.deepEqual(viejo.j, { rev: 1, estado: { a: 1 } });
  assert.equal((await llamar('PUT', k, { rev: 'x' })).c, 400); assert.equal((await llamar('DELETE', k)).c, 405);
});
