// Modo offline. Estrategia: RED PRIMERO, copia guardada como respaldo.
//  - Con internet: siempre carga lo más nuevo (los cambios del editor se ven sin pasos manuales).
//  - Sin internet (o con señal muy mala): usa la última copia guardada de la página y de las canciones.
// La copia de la página (BASE) es UN PAQUETE: se baja completo o no se guarda, y se renueva completo (no archivo por archivo),
// así sin internet nunca se mezcla HTML de una versión con JS de otra. Cambia CACHE solo si cambia esta estrategia o la lista de archivos.
// La primera visita debe ser con internet. No toca el editor ni los POST (guardar / entrar).
// En cada build, vite.config.ts cambia el nombre de CACHE (marca de esta versión) y pone en BASE los archivos reales de dist/.
const CACHE = 'acordes-dev';
// Tonal (chico) va en el paquete; Tone.js y las muestras del piano NO se precargan: se guardan la primera vez que abres Teoría (con internet).
const BASE = ['/', '/index.html', '/manifest.webmanifest', '/icono.svg', '/icono-180.png', '/icono-192.png', '/vendor/tonal.min.js'];   // respaldo para desarrollo
// Las muestras del piano van en su propia copia, que NO se borra al publicar una versión nueva. Si cambias las muestras, sube el número.
const AUDIO = 'sonido-v1';
const esSonido = ruta => ruta.startsWith('/vendor/piano/');
const ESPERA_MS = 4000;          // si la red tarda más, se muestra la copia guardada
const ESPERA_FRESCA_MS = 12000;  // archivos de una página que ya salió de la red: se espera más para no mezclar versiones
const PAQUETE = [...BASE];
const EN_PAQUETE = new Set(PAQUETE.map(u => new URL(u, location.href).pathname));
const MARCA = '/__paquete';      // anota cuándo se renovó el paquete (no es un archivo real)
const RENOVAR_MS = 60 * 60 * 1000;    // con internet, el paquete guardado se renueva como mucho una vez por hora
const REINTENTO_MS = 10 * 60 * 1000;  // si la última renovación falló, se reintenta a los 10 minutos

// Baja TODO el paquete (revisando con el servidor, sin gastar datos si no cambió) y solo si bajó completo lo guarda.
// Si algo falla no se toca la copia anterior. Devuelve true si quedó guardado.
async function armarPaquete() {
  const c = await caches.open(CACHE);
  const anotar = ok => c.put(MARCA, new Response(JSON.stringify({ t: Date.now(), ok }))).catch(() => {});
  try {
    const bajados = [];
    let i = 0;
    await Promise.all(Array.from({ length: 6 }, async () => {
      while (i < PAQUETE.length) {
        const u = PAQUETE[i++];
        const r = await fetch(new Request(u, { cache: 'no-cache' }));
        if (!r.ok) throw new Error('no se pudo bajar ' + u);
        await r.clone().blob();   // espera a que llegue completo
        bajados.push([u, r]);
      }
    }));
    for (const [u, r] of bajados) await c.put(u, r);
    await anotar(true);
    return true;
  } catch (err) { await anotar(false); return false; }
}
let renovando = null;
function renovarSiToca() {
  if (!renovando) renovando = (async () => {
    try {
      const c = await caches.open(CACHE);
      let m = null;
      try { const g = await c.match(MARCA); m = g ? await g.json() : null; } catch (err) { m = null; }
      if (m && Date.now() - m.t < (m.ok ? RENOVAR_MS : REINTENTO_MS)) return;
      await new Promise(listo => setTimeout(listo, 3000));   // que primero cargue la página
      await armarPaquete();
    } finally { renovando = null; }
  })();
  return renovando;
}

self.addEventListener('install', e => {
  e.waitUntil((async () => {
    const c = await caches.open(CACHE);
    // Si el paquete no baja completo, la instalación falla y sigue la versión anterior (con su copia completa); se reintenta luego.
    if (!(await armarPaquete())) throw new Error('paquete incompleto');
    await self.skipWaiting();
  })());
});

self.addEventListener('activate', e => {
  e.waitUntil((async () => {
    const audio = await caches.open(AUDIO);
    const nueva = await caches.open(CACHE);
    for (const k of await caches.keys()) {
      if (k === CACHE || k === AUDIO) continue;
      try {   // lo que una versión anterior ya había bajado del piano se conserva
        const vieja = await caches.open(k);
        for (const req of await vieja.keys()) {
          const ruta = new URL(req.url, location.href).pathname;
          if (esSonido(ruta)) await audio.put(req, await vieja.match(req));
          // Tone y la fuente de las notas no van en el paquete: sin esto, cada versión los perdía y sin internet no había piano.
          else if (ruta.startsWith('/vendor/') && !EN_PAQUETE.has(ruta) && !(await nueva.match(req))) await nueva.put(req, await vieja.match(req));
        }
      } catch (err) { /* si no se puede copiar, se bajará otra vez */ }
      await caches.delete(k);
    }   // borra también las copias de versiones anteriores
    await self.clients.claim();
  })());
});

// Lo que sale de la copia guardada lleva X-Copia: 1 para que la página avise "estás viendo una copia".
const marcada = g => {
  const h = new Headers(g.headers); h.set('X-Copia', '1');
  return new Response(g.body, { status: g.status, statusText: g.statusText, headers: h });
};

const guardable = url => url.origin === location.origin;

// De dónde salió cada página abierta ('red' o 'copia'), mientras el service worker sigue vivo: sus archivos salen de la misma fuente.
const fuentes = new Map();
const anotarFuente = (id, f) => {
  if (!id) return;
  fuentes.set(id, f);
  if (fuentes.size > 50) fuentes.delete(fuentes.keys().next().value);
};

self.addEventListener('fetch', e => {
  const req = e.request, url = new URL(req.url);
  if (req.method !== 'GET' || !guardable(url) || url.pathname.startsWith('/api/')) return;   // la sincronización siempre va a la red
  const nav = req.mode === 'navigate';
  const delPaquete = nav || EN_PAQUETE.has(url.pathname);   // la página y sus archivos: solo se guardan como paquete
  if (esSonido(url.pathname)) {   // no cambian: primero lo guardado; se bajan una sola vez
    e.respondWith((async () => {
      const c = await caches.open(AUDIO), g = await c.match(req);
      if (g) return g;
      const r = await fetch(req);
      if (r.status === 200) c.put(req, r.clone()).catch(() => {});
      return r;
    })());
    return;
  }
  e.respondWith((async () => {
    const c = await caches.open(CACHE);
    const copia = () => c.match(nav ? '/' : req, { ignoreSearch: nav });
    const fuente = !nav && delPaquete ? fuentes.get(e.clientId) : undefined;
    // Una página que salió de la copia guardada sigue con la copia: no se le mezclan archivos más nuevos.
    if (fuente === 'copia') { const g = await copia(); if (g) return marcada(g); }
    const red = fetch(req, { cache: 'no-store' });
    red.catch(() => {}); // si se queda sin atender, que no ensucie la consola
    const guardar = r => { if (!delPaquete && r.status === 200) c.put(req, r.clone()).catch(() => {}); return r; };
    const espera = fuente === 'red' ? ESPERA_FRESCA_MS : ESPERA_MS;
    try {
      const r = guardar(await Promise.race([red, new Promise((_, no) => setTimeout(no, espera))]));
      if (nav && r.status === 200) { anotarFuente(e.resultingClientId, 'red'); e.waitUntil(renovarSiToca()); }
      return r;
    } catch (err) {
      const g = await copia();
      if (g) {
        if (nav) anotarFuente(e.resultingClientId, 'copia');
        e.waitUntil(red.then(guardar).catch(() => {}));         // lo que sigue en camino se guarda al llegar (salvo el paquete)
        return marcada(g);                                      // red lenta o sin internet: copia guardada
      }
      return red.then(guardar).catch(() => Response.error());   // sin copia: esperar a la red lo que haga falta
    }
  })());
});
