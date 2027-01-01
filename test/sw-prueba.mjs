// Prueba de sw.js (modo sin conexión) ejecutándolo en un entorno simulado de service worker. Ejecutar: npm test
import test from 'node:test';
import assert from 'node:assert/strict';
import vm from 'node:vm';
import { readFile } from 'node:fs/promises';

const ORIGEN = 'http://prueba.local';
const codigo = await readFile(new URL('../public/sw.js', import.meta.url), 'utf8');
const CACHE = /const CACHE = '([^']+)'/.exec(codigo)[1];     // el nombre de la copia se lee de sw.js (así no hay que tocar esta prueba cada vez que sube)

function entorno(red) {
  const almacenes = new Map(), oyentes = {};
  const clave = (r, ignorarBusqueda) => { const u = new URL(typeof r === 'string' ? r : r.url, ORIGEN); return ignorarBusqueda ? u.pathname : u.pathname + u.search; };
  const cache = nombre => {
    if (!almacenes.has(nombre)) almacenes.set(nombre, new Map());
    const m = almacenes.get(nombre);
    return {
      match: async (r, o = {}) => { const k = clave(r, o.ignoreSearch); for (const [kk, v] of m) if ((o.ignoreSearch ? kk.split('?')[0] : kk) === k) return v.clone(); },
      put: async (r, resp) => { m.set(clave(r), resp); },
      keys: async () => [...m.keys()].map(k => new Request(ORIGEN + k)),
      add: async r => { const resp = await sandbox.fetch(r); if (!resp.ok) throw new Error('fallo'); m.set(clave(r), resp); },
    };
  };
  const sandbox = {
    URL, Response, Headers,
    // En un service worker real las rutas relativas se resuelven solas; aquí se resuelven contra ORIGEN.
    Request: class extends Request { constructor(u, o) { super(typeof u === 'string' ? new URL(u, ORIGEN).href : u, o); } },
    Promise, console, location: new URL(ORIGEN),
    setTimeout: (f, ms) => setTimeout(f, ms >= 10000 ? 120 : Math.min(ms, 30)),   // acelera las esperas: 4 s -> 30 ms; la espera larga (12 s) -> 120 ms
    caches: { open: async n => cache(n), keys: async () => [...almacenes.keys()], delete: async n => almacenes.delete(n) },
    fetch: async r => red.fetch(typeof r === 'string' ? new Request(new URL(r, ORIGEN)) : r),
    clients: { claim: async () => {} },
  };
  sandbox.self = { addEventListener: (t, f) => { oyentes[t] = f; }, skipWaiting: async () => {}, clients: sandbox.clients, location: sandbox.location };
  vm.createContext(sandbox); vm.runInContext(codigo, sandbox);
  const despachar = async (tipo, req, extra = {}) => { const ev = { request: req, respondWith(p) { this.resp = p; }, waitUntil(p) { this.espera = p; }, ...extra }; oyentes[tipo](ev); return ev; };
  const activar = async () => (await despachar('activate', undefined)).espera;
  return { activar, almacenes, ctx: sandbox, instalar: async () => (await despachar('install')).espera, pedir: async (req, extra) => despachar('fetch', req, extra) };
}
const paquete = e => vm.runInContext('PAQUETE', e.ctx);
const pedido = (ruta, extra = {}) => new Request(ORIGEN + ruta, extra);
const redOk = { fetch: async r => new Response(new URL(r.url).pathname.startsWith('/api/') ? JSON.stringify({ canciones: [] }) : 'ok:' + new URL(r.url).pathname, { status: 200 }) };

test('instalación: guarda la página y sus archivos, pero NO precarga Tone.js ni el piano', async () => {
  const e = entorno(redOk); await e.instalar();
  const guardado = [...e.almacenes.get(CACHE).keys()];
  for (const u of paquete(e)) assert.ok(guardado.includes(u), 'debe guardar ' + u);
  for (const u of ['/', '/index.html', '/manifest.webmanifest', '/icono.svg']) assert.ok(guardado.includes(u), 'debe guardar ' + u);
  assert.ok(!guardado.some(u => u === '/vendor/Tone.js' || u.startsWith('/vendor/piano/')), 'no debe precargar Tone.js ni el piano');
});

test('con internet: devuelve lo más nuevo y NO lo marca como copia', async () => {
  const e = entorno(redOk); await e.instalar();
  const r = await (await e.pedir(pedido('/icono.svg'))).resp;
  assert.equal(r.status, 200); assert.equal(r.headers.get('X-Copia'), null);
});

test('sin internet: devuelve la copia guardada marcada con X-Copia: 1', async () => {
  const red = { fetch: redOk.fetch }; const e = entorno(red); await e.instalar();
  red.fetch = async () => { throw new TypeError('sin red'); };
  const api = await (await e.pedir(pedido('/icono.svg'))).resp;
  assert.equal(api.headers.get('X-Copia'), '1'); assert.equal(await api.text(), 'ok:/icono.svg');
  const nav = await (await e.pedir({ url: ORIGEN + '/?editar', method: 'GET', mode: 'navigate' })).resp;   // Node no permite crear Request con mode 'navigate'
  assert.equal(nav.headers.get('X-Copia'), '1'); assert.equal(await nav.text(), 'ok:/', 'cualquier /?algo usa la página guardada');
});

test('red muy lenta (pasa el tiempo de espera): usa la copia guardada', async () => {
  const red = { fetch: redOk.fetch }; const e = entorno(red); await e.instalar();
  red.fetch = () => new Promise(() => {});                      // nunca responde
  const r = await (await e.pedir(pedido('/icono.svg'))).resp;
  assert.equal(r.headers.get('X-Copia'), '1');
});

test('los POST no se tocan', async () => {
  const e = entorno(redOk); await e.instalar();
  assert.equal((await e.pedir(pedido('/icono.svg', { method: 'POST', body: '{}' }))).resp, undefined);
});

test('Tone.js y el piano se guardan la primera vez que se piden y luego sirven sin red', async () => {
  const red = { fetch: redOk.fetch }; const e = entorno(red); await e.instalar();
  await (await e.pedir(pedido('/vendor/Tone.js'))).resp;
  red.fetch = async () => { throw new TypeError('sin red'); };
  const r = await (await e.pedir(pedido('/vendor/Tone.js'))).resp;
  assert.equal(await r.text(), 'ok:/vendor/Tone.js');
});

// ---- Paquete completo (hallazgo 6): la página y sus archivos se guardan juntos o no se guardan ----
const nav = (ruta = '/') => ({ url: ORIGEN + ruta, method: 'GET', mode: 'navigate' });
const marcaEn = (e, t, ok) => e.almacenes.get(CACHE).set('/__paquete', new Response(JSON.stringify({ t, ok })));

test('paquete: todos los archivos de la lista existen de verdad en el proyecto', async () => {
  const { access } = await import('node:fs/promises');
  const e = entorno(redOk);
  for (const u of paquete(e)) if (u !== '/') await access(new URL(u === '/index.html' ? '../index.html' : '../public' + u, import.meta.url));
});

test('paquete: si un archivo no baja, la instalación falla y no queda nada a medias', async () => {
  const red = { fetch: async r => new URL(r.url).pathname === '/icono-192.png' ? new Response('no', { status: 404 }) : redOk.fetch(r) };
  const e = entorno(red);
  await assert.rejects(e.instalar());
  const guardado = [...(e.almacenes.get(CACHE) || new Map()).keys()].filter(u => u !== '/__paquete');
  assert.deepEqual(guardado, [], 'ningún archivo suelto guardado');
});

test('paquete: con internet un archivo sale de la red pero NO se guarda suelto (no se mezcla con la copia)', async () => {
  const red = { fetch: redOk.fetch }; const e = entorno(red); await e.instalar();
  red.fetch = async r => new Response('nuevo:' + new URL(r.url).pathname, { status: 200 });
  const r = await (await e.pedir(pedido('/icono.svg'))).resp;
  assert.equal(await r.text(), 'nuevo:/icono.svg');
  assert.equal(await (await e.almacenes.get(CACHE).get('/icono.svg')).clone().text(), 'ok:/icono.svg', 'la copia sigue siendo la del paquete');
});

test('paquete: sin internet todos los archivos salen de la misma copia, marcados', async () => {
  const red = { fetch: redOk.fetch }; const e = entorno(red); await e.instalar();
  red.fetch = async () => { throw new TypeError('sin red'); };
  for (const u of ['/icono.svg', '/icono-192.png', '/icono-180.png']) {
    const r = await (await e.pedir(pedido(u))).resp;
    assert.equal(r.headers.get('X-Copia'), '1', u); assert.equal(await r.text(), 'ok:' + u);
  }
});

test('paquete: una página que salió de la copia no recibe archivos nuevos aunque vuelva la red', async () => {
  const red = { fetch: redOk.fetch }; const e = entorno(red); await e.instalar();
  red.fetch = () => new Promise(() => {});                                   // señal muerta: la página sale de la copia
  const p = await (await e.pedir(nav(), { resultingClientId: 'a' })).resp;
  assert.equal(p.headers.get('X-Copia'), '1');
  red.fetch = async r => new Response('nuevo:' + new URL(r.url).pathname, { status: 200 });   // vuelve la señal
  const js = await (await e.pedir(pedido('/icono.svg'), { clientId: 'a' })).resp;
  assert.equal(await js.text(), 'ok:/icono.svg', 'sigue con la copia, no mezcla');
  const otra = await (await e.pedir(pedido('/icono.svg'), { clientId: 'b' })).resp;   // otra página distinta: lo más nuevo
  assert.equal(await otra.text(), 'nuevo:/icono.svg');
});

test('paquete: una página que salió de la red espera más a sus archivos antes de usar la copia', async () => {
  const red = { fetch: redOk.fetch }; const e = entorno(red); await e.instalar();
  await (await e.pedir(nav(), { resultingClientId: 'a' })).resp;
  red.fetch = r => new Promise(res => setTimeout(() => res(new Response('nuevo:' + new URL(r.url).pathname, { status: 200 })), 80));   // más lento que la espera normal (30 ms aquí)
  const js = await (await e.pedir(pedido('/icono.svg'), { clientId: 'a' })).resp;
  assert.equal(await js.text(), 'nuevo:/icono.svg');
});

test('paquete: con internet se renueva completo, como mucho una vez por hora', async () => {
  let pedidos = 0;
  const red = { fetch: async r => { pedidos++; return redOk.fetch(r); } };
  const e = entorno(red); await e.instalar();
  const alInstalar = pedidos;
  assert.equal(alInstalar, paquete(e).length, 'instalación: el paquete entero');
  let ev = await e.pedir(nav(), { resultingClientId: 'a' }); await ev.resp; await ev.espera;
  assert.equal(pedidos, alInstalar + 1, 'recién renovado: solo la página, sin bajar el paquete otra vez');
  marcaEn(e, 0, true);                                                       // hace más de una hora
  red.fetch = async r => new Response('v2:' + new URL(r.url).pathname, { status: 200 });
  ev = await e.pedir(nav(), { resultingClientId: 'a' }); await ev.resp; await ev.espera;
  const copia = e.almacenes.get(CACHE);
  for (const u of paquete(e)) assert.equal(await copia.get(u).clone().text(), 'v2:' + u, 'renovado: ' + u);
});

test('paquete: una renovación que falla a medias no toca la copia anterior', async () => {
  const red = { fetch: redOk.fetch }; const e = entorno(red); await e.instalar();
  marcaEn(e, 0, true);
  red.fetch = async r => new URL(r.url).pathname === '/manifest.webmanifest' ? new Response('no', { status: 500 }) : new Response('v2:' + new URL(r.url).pathname, { status: 200 });
  const ev = await e.pedir(nav(), { resultingClientId: 'a' }); await ev.resp; await ev.espera;
  const copia = e.almacenes.get(CACHE);
  assert.equal(await copia.get('/icono.svg').clone().text(), 'ok:/icono.svg', 'la copia anterior sigue entera');
  assert.equal(JSON.parse(await copia.get('/__paquete').clone().text()).ok, false, 'queda anotado el fallo (se reintenta a los 10 min)');
});

test('red lenta: lo que sigue en camino se guarda al llegar, para la próxima vez', async () => {
  const red = { fetch: redOk.fetch }; const e = entorno(red); await e.instalar();
  await (await e.pedir(pedido('/vendor/Tone.js'))).resp;   // primera vez con internet: queda guardado
  red.fetch = () => new Promise(res => setTimeout(() => res(new Response('nuevo', { status: 200 })), 80));
  const ev = await e.pedir(pedido('/vendor/Tone.js'));
  const r = await ev.resp;
  assert.equal(r.headers.get('X-Copia'), '1', 'esta vez sale la copia');
  await ev.espera;
  red.fetch = async () => { throw new TypeError('sin red'); };
  const luego = await (await e.pedir(pedido('/vendor/Tone.js'))).resp;
  assert.equal(await luego.text(), 'nuevo');
});

test('el piano guardado sobrevive a una versión nueva', async () => {
  const s = await readFile(new URL('../public/sw.js', import.meta.url), 'utf8');
  const oyentes = {}, todo = new Map([['acordes-vieja', new Map([['http://prueba.local/vendor/piano/C4.mp3', 'audio'], ['http://prueba.local/', 'pagina']])]]);
  const abrir = async n => { if (!todo.has(n)) todo.set(n, new Map()); const m = todo.get(n); return { keys: async () => [...m.keys()].map(url => ({ url })), match: async r => m.get(r.url), put: async (r, v) => { m.set(r.url, v); } }; };
  vm.runInNewContext(s, { URL, location: new URL(ORIGEN), caches: { open: abrir, keys: async () => [...todo.keys()], delete: async n => todo.delete(n) }, self: { addEventListener: (k, f) => { oyentes[k] = f; }, clients: { claim: async () => {} } } });
  let fin; oyentes.activate({ waitUntil: p => { fin = p; } }); await fin;
  assert.ok(!todo.has('acordes-vieja'));
  assert.deepEqual([...todo.get('sonido-v1').keys()], ['http://prueba.local/vendor/piano/C4.mp3']);
});

test('al publicar una versión nueva no se pierden Tone ni la fuente de las notas', async () => {
  const e = entorno(redOk);
  const vieja = await e.ctx.caches.open('acordes-anterior');
  for (const u of ['/vendor/Tone.js', '/vendor/atril-notas.woff2']) await vieja.put(pedido(u), new Response('guardado'));
  await e.instalar(); await e.activar();
  assert.ok(!e.almacenes.has('acordes-anterior'));
  for (const u of ['/vendor/Tone.js', '/vendor/atril-notas.woff2']) assert.ok(e.almacenes.get(CACHE).has(u), u);
});
