// Pruebas de local.js (ayudas comunes: datos del dispositivo, pase de sesión y POST con tiempo límite). Ejecutar: npm test
import test from 'node:test';
import assert from 'node:assert/strict';

const almacen = () => { const m = new Map(); return { getItem: k => (m.has(k) ? m.get(k) : null), setItem: (k, v) => m.set(k, String(v)), removeItem: k => m.delete(k) }; };
globalThis.localStorage = almacen(); globalThis.sessionStorage = almacen();
await import('../local.js');
const L = globalThis.RepertorioLocal;

test('leer/guardar: ida y vuelta, valor por defecto y datos dañados', () => {
  assert.equal(L.leer('x'), null);
  assert.deepEqual(L.leer('x', { a: 1 }), { a: 1 });
  L.guardar('x', { n: 5, l: [1, 2] });
  assert.deepEqual(L.leer('x', 0), { n: 5, l: [1, 2] });
  L.guardar('cero', 0); assert.equal(L.leer('cero', 9), 0, 'un 0 guardado no se cambia por el valor por defecto');
  localStorage.setItem('roto', '{no es json'); assert.equal(L.leer('roto', 'por-defecto'), 'por-defecto');
});

test('leer/guardar: sin almacenamiento (bloqueado o lleno) no lanza error', () => {
  const real = globalThis.localStorage;
  globalThis.localStorage = { getItem() { throw new Error('bloqueado'); }, setItem() { throw new Error('lleno'); } };
  assert.equal(L.leer('x', 7), 7); assert.doesNotThrow(() => L.guardar('x', 1));
  globalThis.localStorage = real;
});

test('pase: solo en la pestaña (sessionStorage) o fijo (localStorage), y olvidar borra los dos', () => {
  assert.equal(L.leerPase(), '');
  L.guardarPase('p1', false); assert.equal(L.leerPase(), 'p1'); assert.equal(localStorage.getItem('repertorio-sesion-v3'), null);
  L.guardarPase('p2', true); assert.equal(L.leerPase(), 'p2'); assert.equal(sessionStorage.getItem('repertorio-sesion-v3'), null, 'no queda uno viejo en la pestaña');
  L.olvidarPase(); assert.equal(L.leerPase(), '');
});

test('enviar: devuelve la respuesta y su JSON; un cuerpo que no es JSON da {}', async () => {
  globalThis.fetch = async (url, o) => { assert.equal(o.method, 'POST'); assert.equal(JSON.parse(o.body).a, 1); return new Response('no json', { status: 400 }); };
  const { r, j } = await L.enviar('/api/x', { a: 1 });
  assert.equal(r.status, 400); assert.deepEqual(j, {});
});

test('enviar: si la red no responde a tiempo, falla con e.tiempo = true; si no hay red, sin e.tiempo', async () => {
  globalThis.fetch = (url, o) => new Promise((_, no) => o.signal.addEventListener('abort', () => no(new DOMException('abortado', 'AbortError'))));
  await assert.rejects(L.enviar('/api/x', {}, 20), e => e.tiempo === true);
  globalThis.fetch = async () => { throw new TypeError('sin red'); };
  await assert.rejects(L.enviar('/api/x', {}, 20), e => e.tiempo === undefined);
});

test('conteo por día (Reconocer, Progresiones, Escalas): suma, guarda en su propia clave y descarta lo dañado', () => {
  localStorage.removeItem('repertorio-dia-v1');
  assert.deepEqual(L.diasContados(), {});
  L.contarHoy(); L.contarHoy(); L.contarHoy();
  const hoy = new Date().toLocaleDateString('en-CA');
  assert.equal(L.diasContados()[hoy], 3);
  localStorage.setItem('repertorio-dia-v1', JSON.stringify({ 'no-fecha': 5, '2026-02-01': -1, '2026-02-02': 4 }));
  assert.deepEqual(L.diasContados(), { '2026-02-02': 4 });
});

test('copia de progreso: descarga solo claves de progreso (nunca el pase) y al importar suma sin pisar', () => {
  const fake = (datos = {}) => ({ m: { ...datos }, getItem(k) { return k in this.m ? this.m[k] : null; }, setItem(k, v) { this.m[k] = v; } });
  const ses = id => ({ id, t: '2026-11-20T10:00:00Z', q: [['ia:3m', 1, 900]] });
  const origen = fake({
    'repertorio-practica-v1': JSON.stringify({ servidor: [ses('a')], pend: [ses('b')], apartadas: [] }),
    'repertorio-reconocer-v1': JSON.stringify({ items: { x: 1 } }),
    'repertorio-dia-v1': JSON.stringify({ '2026-11-20': 5 }),
    'repertorio-sesion-v3': JSON.stringify({ pase: 'SECRETO' }),
    'repertorio-metronomo-bpm': '100'
  });
  const copia = L.copiaProgreso(origen), texto = JSON.stringify(copia);
  assert.equal(copia.tipo, 'progreso'); assert.ok(!texto.includes('SECRETO'), 'el pase no viaja en la copia');
  assert.deepEqual(Object.keys(copia.datos).sort(), ['repertorio-dia-v1', 'repertorio-practica-v1', 'repertorio-reconocer-v1']);

  const r = L.leerCopiaProgreso(texto); assert.equal(r.ok, true);
  const destino = fake({
    'repertorio-practica-v1': JSON.stringify({ servidor: [ses('a')], pend: [ses('z')], apartadas: [] }),
    'repertorio-reconocer-v1': JSON.stringify({ items: { y: 2 } }),
    'repertorio-dia-v1': JSON.stringify({ '2026-11-20': 9, '2026-11-19': 1 })
  });
  const res = L.restaurarProgreso(r.datos, destino);
  const prac = JSON.parse(destino.m['repertorio-practica-v1']);
  assert.equal(res.sesionesNuevas, 1, 'solo la "b" es nueva');
  assert.deepEqual([...prac.servidor, ...prac.pend].map(s => s.id).sort(), ['a', 'b', 'z']);
  assert.deepEqual(JSON.parse(destino.m['repertorio-reconocer-v1']), { items: { y: 2 } }, 'no pisa lo que ya había');
  assert.deepEqual(JSON.parse(destino.m['repertorio-dia-v1']), { '2026-11-20': 9, '2026-11-19': 1 }, 'queda el mayor conteo de cada día');
  const otra = L.restaurarProgreso(r.datos, destino); assert.equal(otra.sesionesNuevas, 0, 'importar dos veces no duplica');

  const vacio = fake(); L.restaurarProgreso(r.datos, vacio);
  assert.deepEqual(JSON.parse(vacio.m['repertorio-reconocer-v1']), { items: { x: 1 } }, 'si no había nada, se rellena');
});

test('copia de progreso: rechaza archivos que no son una copia', () => {
  for (const mal of ['no es json', '[]', '{"tipo":"canciones","datos":{}}', '{"tipo":"progreso"}', '{"tipo":"progreso","datos":{"repertorio-sesion-v3":{"pase":"x"}}}', 5])
    assert.equal(L.leerCopiaProgreso(mal).ok, false, String(mal));
  const fake = { m: {}, getItem() { return null; }, setItem(k, v) { this.m[k] = v; } };
  L.restaurarProgreso({ 'repertorio-sesion-v3': { pase: 'x' }, 'otra-cosa': 1 }, fake);
  assert.deepEqual(fake.m, {}, 'ignora claves que no son de progreso');
});
