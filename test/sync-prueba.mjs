// Pruebas de src/music/sync.ts: entrar con la clave (pase de 30 días), sincronizar con el pase, reintentos y sesión vencida. Ejecutar: npm test
import test from 'node:test';
import assert from 'node:assert/strict';
import * as S from '../src/music/sync.ts';

const TOKEN = 'ab'.repeat(32), CLAVE = '1234567890', hasta = (dias) => new Date(Date.now() + dias * 864e5).toISOString();
const resp = (status, j) => ({ status, ok: status >= 200 && status < 300, json: async () => j });
// Servidor simulado: la clave da el pase; el pase da acceso; guarda UN estado con revisión.
const servidor = (inicial = { rev: 0, estado: null }) => {
  let guardado = inicial; const vistas = [];
  const f = async (ruta, o = {}) => {
    vistas.push({ ruta, metodo: o.method || 'GET', auth: o.headers?.Authorization });
    if (o.method === 'POST' && JSON.parse(o.body).accion === 'entrar') return JSON.parse(o.body).clave === CLAVE ? resp(200, { token: TOKEN, hasta: hasta(30) }) : resp(401, {});
    if (o.headers?.Authorization !== 'Bearer ' + TOKEN) return resp(401, {});
    if (!o.method && ruta.endsWith('?rev=1')) return resp(200, { rev: guardado.rev });
    if (!o.method) return resp(200, guardado);
    const b = JSON.parse(o.body);
    if (b.rev !== guardado.rev) return resp(409, guardado);
    guardado = { rev: guardado.rev + 1, estado: b.estado }; return resp(200, { rev: guardado.rev });
  };
  return { f, ver: () => guardado, vistas };
};
const local = (inicial = { canciones: [] }) => { const e = { mezclado: [], ...inicial }; return { estadoLocal: () => ({ v: 1, canciones: e.canciones, desde: 'aquí' }), mezclar: r => e.mezclado.push(r), e }; };

test('entrar: la clave buena da el pase de 30 días; mala, bloqueo y servidor sin configurar avisan distinto', async () => {
  const sv = servidor(), r = await S.entrar(CLAVE, sv.f);
  assert.equal(r.ok, true); assert.equal(r.sesion.token, TOKEN); assert.equal(S.sesionVigente(r.sesion), true);
  const mala = await S.entrar('otra', sv.f); assert.equal(mala.ok, false); assert.match(mala.motivo, /clave/i);
  assert.match((await S.entrar('x', async () => resp(429, {}))).motivo, /intentos/i); assert.match((await S.entrar('x', async () => resp(503, {}))).motivo, /configurado/i);
  assert.equal((await S.entrar('x', async () => resp(200, { token: 'corto', hasta: hasta(30) }))).ok, false, 'un pase raro no se acepta');
});
test('sesionVigente: sin pase, vencido o mal formado no vale; el de 30 días sí; limpiarConfig solo deja texto válido', () => {
  assert.equal(S.sesionVigente({}), false); assert.equal(S.sesionVigente({ token: TOKEN, hasta: hasta(-1) }), false); assert.equal(S.sesionVigente({ token: TOKEN, hasta: 'no es fecha' }), false);
  assert.equal(S.sesionVigente({ token: TOKEN, hasta: hasta(29) }), true);
  assert.deepEqual(S.limpiarConfig({ token: 'x', hasta: 5, ultima: 'ayer', clave: 'vieja', otro: 1 }), { ultima: 'ayer' }, 'la clave vieja de la versión anterior no se conserva');
  assert.deepEqual(S.limpiarConfig(null), {}); assert.deepEqual(S.limpiarConfig([1]), {});
});
test('sincronizar: mezcla lo del otro dispositivo y sube lo de aquí, siempre con el pase', async () => {
  const sv = servidor({ rev: 3, estado: { canciones: ['del otro'] } }), l = local({ canciones: ['de aquí'] });
  const r = await S.sincronizar(TOKEN, sv.f, l);
  assert.equal(r.ok, true); assert.deepEqual(l.e.mezclado, [{ canciones: ['del otro'] }]);
  assert.equal(sv.ver().rev, 4); assert.deepEqual(sv.ver().estado.canciones, ['de aquí']);
  assert.ok(sv.vistas.every(v => v.auth === 'Bearer ' + TOKEN), 'ninguna llamada va sin pase');
});
test('sincronizar: si otro dispositivo guardó mientras tanto, se mezcla y se reintenta', async () => {
  let n = 0, guardado = { rev: 1, estado: { canciones: [] } }; const l = local();
  const f = async (ruta, o = {}) => {
    if (!o.method) return resp(200, guardado);
    if (n++ === 0) { guardado = { rev: 2, estado: { canciones: ['llegó en medio'] } }; return resp(409, guardado); }
    return resp(200, { rev: 3 });
  };
  assert.equal((await S.sincronizar(TOKEN, f, l)).ok, true); assert.deepEqual(l.e.mezclado.at(-1), { canciones: ['llegó en medio'] }); assert.equal(l.e.mezclado.length, 2);
  const siempre409 = async (ruta, o = {}) => (!o.method ? resp(200, { rev: 1, estado: {} }) : resp(409, { rev: 2, estado: {} }));
  const r = await S.sincronizar(TOKEN, siempre409, local()); assert.equal(r.ok, false); assert.match(r.motivo, /otro dispositivo/i);
});
test('sincronizar: pase vencido o falso avisa «vencida» y no mezcla nada; sin servidor o muy grande avisan', async () => {
  const l = local(), r = await S.sincronizar('00'.repeat(32), servidor().f, l);
  assert.equal(r.ok, false); assert.equal(r.vencida, true); assert.match(r.motivo, /sesión venció/i); assert.equal(l.e.mezclado.length, 0);
  const vencePutDespues = async (ruta, o = {}) => (!o.method ? resp(200, { rev: 0, estado: null }) : resp(401, {}));
  assert.equal((await S.sincronizar(TOKEN, vencePutDespues, local())).vencida, true);
  assert.match((await S.sincronizar(TOKEN, async () => resp(503, {}), local())).motivo, /configurado/i);
  assert.match((await S.sincronizar(TOKEN, async () => resp(500, {}), local())).motivo, /no respondió/i);
  const grande = async (ruta, o = {}) => (!o.method ? resp(200, { rev: 0, estado: null }) : resp(413, {}));
  assert.match((await S.sincronizar(TOKEN, grande, local())).motivo, /demasiados datos/i);
});
test('salir: avisa al servidor (este dispositivo o todos); sin conexión devuelve false', async () => {
  const cuerpos = []; const f = async (ruta, o) => { cuerpos.push(JSON.parse(o.body).accion); return resp(200, {}); };
  assert.equal(await S.salir(TOKEN, f), true); assert.equal(await S.salir(TOKEN, f, true), true); assert.deepEqual(cuerpos, ['salir', 'salir-todas']);
  assert.equal(await S.salir(TOKEN, async () => { throw new Error('sin red'); }), false);
});

test('sincronizar devuelve la versión en que quedó; revisar pregunta solo la versión; traer baja y mezcla SIN subir', async () => {
  const sv = servidor({ rev: 4, estado: { canciones: [{ id: 'x' }] } }), l = local();
  const r = await S.sincronizar(TOKEN, sv.f, l); assert.deepEqual(r, { ok: true, rev: 5 });
  assert.deepEqual(await S.revisar(TOKEN, sv.f), { ok: true, rev: 5 });
  assert.equal(sv.vistas.at(-1).ruta, '/api/sync?rev=1');
  const antes = sv.vistas.filter(v => v.metodo === 'PUT').length, l2 = local();
  assert.deepEqual(await S.traer(TOKEN, sv.f, l2), { ok: true, rev: 5 });
  assert.equal(l2.e.mezclado.length, 1, 'mezcló lo remoto');
  assert.equal(sv.vistas.filter(v => v.metodo === 'PUT').length, antes, 'traer no sube nada: así dos dispositivos no se pasan el turno');
});
test('revisar y traer con pase falso: «vencida» y no mezclan nada', async () => {
  const sv = servidor({ rev: 1, estado: { canciones: [] } }), l = local();
  assert.equal((await S.revisar('0'.repeat(64), sv.f)).vencida, true);
  const t = await S.traer('0'.repeat(64), sv.f, l); assert.equal(t.vencida, true); assert.equal(l.e.mezclado.length, 0);
});

test('traer con dominios se los pasa a la mezcla (cada sección baja solo lo suyo)', async () => {
  const sv = servidor({ rev: 2, estado: { canciones: [] } }); let recibido;
  const l = { estadoLocal: () => ({}), mezclar: (e, d) => { recibido = d; } };
  await S.traer(TOKEN, sv.f, l, ['timer']); assert.deepEqual(recibido, ['timer']);
  await S.traer(TOKEN, sv.f, l); assert.equal(recibido, undefined);
});

test('sincronizar no sube si no hay nada nuevo (ignora la fecha y el orden de las claves)', async () => {
  const sv = servidor({ rev: 7, estado: { fecha: 'ayer', b: 2, a: 1 } });
  const r = await S.sincronizar(TOKEN, sv.f, { estadoLocal: () => ({ a: 1, b: 2, fecha: 'hoy' }), mezclar: () => {} });
  assert.deepEqual(r, { ok: true, rev: 7 }); assert.equal(sv.vistas.filter(v => v.metodo === 'PUT').length, 0);
});
test('sincronizar usa keepalive solo si el cuerpo cabe (límite de 64 KB del navegador)', async () => {
  for (const [largo, esperado] of [[10, true], [70000, false]]) {
    let visto; const f = async (ruta, o = {}) => { if (!o.method) return resp(200, { rev: 0, estado: null }); visto = o.keepalive; return resp(200, { rev: 1 }); };
    await S.sincronizar(TOKEN, f, { estadoLocal: () => ({ x: 'a'.repeat(largo) }), mezclar: () => {} });
    assert.equal(visto, esperado);
  }
});
