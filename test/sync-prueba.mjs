// Pruebas de la sincronización: mezcla por fecha (gana lo más reciente), papelera incluida, sin perder nada, y el protocolo con el servidor. Ejecutar: npm test
import test from 'node:test';
import assert from 'node:assert/strict';
const memoria = new Map();
globalThis.localStorage = { getItem: k => (memoria.has(k) ? memoria.get(k) : null), setItem: (k, v) => memoria.set(k, String(v)), removeItem: k => memoria.delete(k) };
globalThis.REPERTORIO = { version: 2, nombre: '', intro: '', canciones: [] };
await import('../legacy/local.js'); await import('../legacy/almacen-local.js'); await import('../legacy/sync.js');
const A = globalThis.AlmacenCanciones, S = globalThis.Sincronizar;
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
const servidor = (inicial = { rev: 0, estado: null }) => {
  let guardado = inicial, claves = [];
  const f = async (ruta, o = {}) => {
    claves.push(o.headers['x-sync-key']);
    if (o.headers['x-sync-key'] !== 'clave-correcta-123') return { status: 401, ok: false, json: async () => ({}) };
    if (!o.method) return { status: 200, ok: true, json: async () => guardado };
    const b = JSON.parse(o.body);
    if (b.rev !== guardado.rev) return { status: 409, ok: false, json: async () => guardado };
    guardado = { rev: guardado.rev + 1, estado: b.estado }; return { status: 200, ok: true, json: async () => ({ rev: guardado.rev }) };
  };
  return { f, ver: () => guardado };
};
test('sincronizar: mezcla lo del otro dispositivo y sube lo de aquí', async () => {
  const otro = { v: 1, progreso: {}, canciones: [c('eeee5555', 'Del otro', '2026-04-01T00:00:00.000Z')], nombre: '', intro: '' };
  const sv = servidor({ rev: 3, estado: otro });
  const r = await S.sincronizar('clave-correcta-123', sv.f);
  assert.equal(r.ok, true); assert.ok(A.crudo().canciones.some(x => x.id === 'eeee5555'));
  assert.equal(sv.ver().rev, 4); assert.ok(sv.ver().estado.canciones.some(x => x.id === 'dddd4444'), 'lo de aquí quedó arriba');
});
test('sincronizar: si otro dispositivo guardó mientras tanto, se mezcla y se reintenta; clave mala avisa', async () => {
  let n = 0, guardado = { rev: 1, estado: { canciones: [] } };
  const f = async (ruta, o = {}) => {
    if (!o.method) return { status: 200, ok: true, json: async () => guardado };
    if (n++ === 0) { guardado = { rev: 2, estado: { v: 1, canciones: [c('ffff6666', 'Llegó en medio', '2026-05-01T00:00:00.000Z')] } }; return { status: 409, ok: false, json: async () => guardado }; }
    return { status: 200, ok: true, json: async () => ({ rev: 3 }) };
  };
  assert.equal((await S.sincronizar('x', f)).ok, true); assert.ok(A.crudo().canciones.some(x => x.id === 'ffff6666'));
  const mala = await S.sincronizar('otra', servidor().f); assert.equal(mala.ok, false); assert.match(mala.motivo, /clave/i);
});
