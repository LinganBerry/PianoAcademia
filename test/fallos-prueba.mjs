// Cuatro fallos corregidos: papelera que revivía, dos PUT a la vez, importar más de 300 y el nombre del repertorio.
import test from 'node:test';
import assert from 'node:assert/strict';
const mem = new Map();
globalThis.localStorage = { getItem: k => mem.get(k) ?? null, setItem: (k, v) => mem.set(k, String(v)), removeItem: k => mem.delete(k) };
const { aplicar, crudo, publico } = await import('../src/state/canciones/almacen.ts');

test('una canción vaciada de la papelera no vuelve al sincronizar', () => {
  const id = crudo().canciones[0].id;
  aplicar({ accion: 'borrar', id });
  const servidor = crudo().canciones;
  aplicar({ accion: 'vaciarPapelera', confirmar: 'VACIAR-PAPELERA' });
  aplicar({ accion: 'fusionar', canciones: servidor });
  assert.equal(aplicar({ accion: 'papelera' }).j.canciones.length, 0);
  assert.ok(!publico().canciones.some(c => c.id === id));
  assert.equal(aplicar({ accion: 'restaurar', id }).ok, false);
});

test('se puede importar una copia de más de 300 canciones', () => {
  const canciones = Array.from({ length: 301 }, (_, i) => ({ titulo: 't' + i, tono: 'C', partes: [] }));
  assert.equal(aplicar({ accion: 'importar', canciones }).j.nuevas, 301);
});

test('el nombre del repertorio: gana el cambio más reciente', () => {
  aplicar({ accion: 'ajustes', nombre: 'Viejo', intro: '' });
  aplicar({ accion: 'fusionar', canciones: [], nombre: 'Nuevo', intro: '', cabeceraT: new Date(Date.now() + 1000).toISOString() });
  assert.equal(publico().nombre, 'Nuevo');
  aplicar({ accion: 'fusionar', canciones: [], nombre: 'Antiguo', intro: '', cabeceraT: '2000-01-01T00:00:00.000Z' });
  assert.equal(publico().nombre, 'Nuevo');
});

test('dos PUT a la vez: uno guarda y el otro recibe 409', async () => {
  process.env.SYNC_KEY = '1234567890'; process.env.KV_REST_API_URL = 'x://y'; process.env.KV_REST_API_TOKEN = 't';
  const db = new Map();
  globalThis.fetch = async (_u, o) => {
    const [c, ...a] = JSON.parse(o.body); let r = null;
    await new Promise(s => setTimeout(s, 5));
    if (c === 'GET') r = db.get(a[0]) ?? null; else if (c === 'MGET') r = a.map(k => db.get(k) ?? null); else if (c === 'SET') db.set(a[0], a[1]);
    else if (c === 'INCR') { r = Number(db.get(a[0]) ?? 0) + 1; db.set(a[0], String(r)); } else if (c === 'DEL') db.delete(a[0]);
    else if (c === 'EVAL') { const [, , kE, kR, antes, nuevo, rev] = a, v = db.get(kR); if (v !== undefined && v !== antes) r = 0; else { db.set(kE, nuevo); db.set(kR, rev); r = 1; } }
    return { ok: true, json: async () => ({ result: r }) };
  };
  const { default: h } = await import('../api/sync.js');
  const pedir = async (method, body, token) => { let s, j; await h({ method, url: '/api/sync', body, headers: token ? { authorization: 'Bearer ' + token } : {} }, { setHeader() {}, status(x) { s = x; return this; }, json(x) { j = x; } }); return { s, j }; };
  const { j: { token } } = await pedir('POST', { accion: 'entrar', clave: '1234567890' });
  const r = await Promise.all(['a', 'b'].map(de => pedir('PUT', { rev: 0, estado: { de } }, token)));
  assert.deepEqual(r.map(x => x.s).sort(), [200, 409]);
});
