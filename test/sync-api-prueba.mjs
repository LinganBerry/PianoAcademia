// Pruebas de api/sync.js (servidor de sincronización: clave, pase de 30 días, límite de intentos y cierre de sesión) con Redis simulado. Ejecutar: npm test
import test from 'node:test';
import assert from 'node:assert/strict';
process.env.SYNC_KEY = '1234567890'; process.env.KV_REST_API_URL = 'http://redis.local'; process.env.KV_REST_API_TOKEN = 't';
const datos = new Map(), vence = new Map(); let ahora = 0;
const vivo = k => !vence.has(k) || vence.get(k) > ahora;
globalThis.fetch = async (u, o) => {
  const [cmd, ...a] = JSON.parse(o.body); let r = null;
  if (cmd === 'GET') r = vivo(a[0]) && datos.has(a[0]) ? datos.get(a[0]) : null;
  else if (cmd === 'MGET') r = a.map(k => (vivo(k) && datos.has(k) ? datos.get(k) : null));
  else if (cmd === 'SET') { datos.set(a[0], a[1]); if (a[2] === 'EX') vence.set(a[0], ahora + a[3] * 1000); else vence.delete(a[0]); r = 'OK'; }
  else if (cmd === 'MSET') { for (let i = 0; i < a.length; i += 2) { datos.set(a[i], a[i + 1]); vence.delete(a[i]); } r = 'OK'; }
  else if (cmd === 'EVAL') { const [, , kE, kR, antes, nuevo, rev] = a, v = datos.get(kR); if (v !== undefined && v !== antes) r = 0; else { datos.set(kE, nuevo); datos.set(kR, rev); r = 1; } }
  else if (cmd === 'DEL') { r = datos.delete(a[0]) ? 1 : 0; }
  else if (cmd === 'INCR') { r = (vivo(a[0]) && datos.has(a[0]) ? Number(datos.get(a[0])) : 0) + 1; datos.set(a[0], String(r)); }
  else if (cmd === 'EXPIRE') { vence.set(a[0], ahora + a[1] * 1000); r = 1; }
  else throw new Error('comando no simulado ' + cmd);
  return { ok: true, json: async () => ({ result: r }) };
};
const realNow = Date.now; Date.now = () => realNow() + ahora;
const { default: h } = await import('../api/sync.js');
const llamar = (metodo, token, body, ip = '1.1.1.1', url = '/api/sync') => new Promise(ok => { const res = { cab: {}, setHeader(k, v) { this.cab[k] = v; }, status(c) { this.c = c; return this; }, json(j) { ok({ c: this.c, j, cab: this.cab }); } }; h({ method: metodo, url, headers: { ...(token ? { authorization: 'Bearer ' + token } : {}), 'x-forwarded-for': ip }, body }, res); });
const entrar = async (clave, ip) => llamar('POST', null, { accion: 'entrar', clave }, ip);

test('sin pase o con pase falso: 401 y nada se lee ni se guarda', async () => {
  assert.equal((await llamar('GET')).c, 401); assert.equal((await llamar('GET', 'a'.repeat(64))).c, 401);
  assert.equal((await llamar('PUT', 'a'.repeat(64), { rev: 0, estado: { x: 1 } })).c, 401);
});
test('entrar: clave mala 401; la buena da un pase de 30 días que sirve para leer y guardar', async () => {
  assert.equal((await entrar('mala', '2.2.2.2')).c, 401);
  const e = await entrar('1234567890'); assert.equal(e.c, 200); assert.match(e.j.token, /^[0-9a-f]{64}$/);
  const dias = (Date.parse(e.j.hasta) - Date.now()) / 864e5; assert.ok(dias > 29.9 && dias <= 30);
  const g = await llamar('GET', e.j.token); assert.equal(g.c, 200); assert.deepEqual(g.j, { rev: 0, estado: null }); assert.equal(g.cab['Cache-Control'], 'no-store');
  assert.equal((await llamar('PUT', e.j.token, { rev: 0, estado: { a: 1 } })).j.rev, 1);
  const viejo = await llamar('PUT', e.j.token, { rev: 0, estado: { a: 2 } }); assert.equal(viejo.c, 409); assert.deepEqual(viejo.j, { rev: 1, estado: { a: 1 } });
  assert.equal((await llamar('PUT', e.j.token, { rev: 'x' })).c, 400); assert.equal((await llamar('DELETE', e.j.token)).c, 405);
});
test('el servidor no guarda el pase en claro (solo su huella)', async () => {
  const e = await entrar('1234567890', '3.3.3.3');
  assert.ok(![...datos.keys()].some(k => k.includes(e.j.token)), 'el token no debe aparecer en las llaves'); assert.ok(![...datos.values()].includes(e.j.token));
});
test('5 intentos fallidos bloquean 10 minutos (aunque luego acierte); pasado el tiempo vuelve a dejar', async () => {
  for (let i = 0; i < 5; i++) assert.equal((await entrar('mala' + i, '9.9.9.9')).c, 401);
  assert.equal((await entrar('1234567890', '9.9.9.9')).c, 429);
  assert.equal((await entrar('1234567890', '8.8.8.8')).c, 200, 'otra IP no se afecta');
  ahora += 601 * 1000; assert.equal((await entrar('1234567890', '9.9.9.9')).c, 200);
});
test('acertar reinicia el contador de intentos', async () => {
  for (let i = 0; i < 4; i++) await entrar('mala', '7.7.7.7');
  assert.equal((await entrar('1234567890', '7.7.7.7')).c, 200);
  for (let i = 0; i < 4; i++) assert.equal((await entrar('mala', '7.7.7.7')).c, 401);
});
test('el pase vence a los 30 días y pide la clave de nuevo', async () => {
  const e = await entrar('1234567890', '4.4.4.4'); assert.equal((await llamar('GET', e.j.token)).c, 200);
  ahora += 29 * 864e5; assert.equal((await llamar('GET', e.j.token)).c, 200);
  ahora += 2 * 864e5; assert.equal((await llamar('GET', e.j.token)).c, 401);
});
test('salir cierra solo este dispositivo; salir-todas cierra todos', async () => {
  const a = await entrar('1234567890', '5.5.5.5'), b = await entrar('1234567890', '5.5.5.6');
  assert.equal((await llamar('POST', a.j.token, { accion: 'salir' })).c, 200);
  assert.equal((await llamar('GET', a.j.token)).c, 401); assert.equal((await llamar('GET', b.j.token)).c, 200);
  const c = await entrar('1234567890', '5.5.5.7');
  assert.equal((await llamar('POST', b.j.token, { accion: 'salir-todas' })).c, 200);
  assert.equal((await llamar('GET', b.j.token)).c, 401); assert.equal((await llamar('GET', c.j.token)).c, 401);
  const nuevo = await entrar('1234567890', '5.5.5.8'); assert.equal((await llamar('GET', nuevo.j.token)).c, 200, 'después de cerrar todas, un pase nuevo sí vale');
  assert.equal((await llamar('POST', nuevo.j.token, { accion: 'rara' })).c, 400);
});
test('si falta SYNC_KEY o es muy corta: 503', async () => {
  process.env.SYNC_KEY = 'corta'; assert.equal((await llamar('GET')).c, 503); process.env.SYNC_KEY = '1234567890';
});

test('GET ?rev devuelve solo la versión (barato) y sube con cada guardado; sin pase sigue siendo 401', async () => {
  const e = await entrar('1234567890', '6.6.6.6'), t = e.j.token;
  const r0 = await llamar('GET', t, undefined, '6.6.6.6', '/api/sync?rev=1'); assert.equal(r0.c, 200); assert.deepEqual(Object.keys(r0.j), ['rev']);
  const ahoraRev = r0.j.rev, put = await llamar('PUT', t, { rev: ahoraRev, estado: { x: 'grande'.repeat(50) } }, '6.6.6.6'); assert.equal(put.c, 200);
  assert.equal((await llamar('GET', t, undefined, '6.6.6.6', '/api/sync?rev=1')).j.rev, ahoraRev + 1);
  assert.equal((await llamar('GET', t, undefined, '6.6.6.6')).j.rev, ahoraRev + 1, 'el GET completo coincide con la versión barata');
  assert.equal((await llamar('GET', null, undefined, '6.6.6.6', '/api/sync?rev=1')).c, 401);
});
test('con un estado guardado antes de existir la versión barata, ?rev sigue acertando', async () => {
  const e = await entrar('1234567890', '6.6.6.7'); datos.delete('pianoacademia:rev');
  const completo = await llamar('GET', e.j.token, undefined, '6.6.6.7');
  assert.equal((await llamar('GET', e.j.token, undefined, '6.6.6.7', '/api/sync?rev=1')).j.rev, completo.j.rev);
});
