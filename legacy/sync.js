// Sincronización PC ↔ iPhone: mezcla tu progreso y tus canciones con un estado guardado en tu propio servidor (api/sync.js).
// Todo se SUMA: gana la versión más reciente de cada canción y nunca se pierde progreso. Sin clave no hace nada (la app sigue 100 % local).
(function (raiz) {
  'use strict';
  const CLAVE = 'repertorio-sync-v1', RUTA = '/api/sync', MIN_ENTRE = 30000;
  const estadoLocal = () => {
    const L = raiz.RepertorioLocal, A = raiz.AlmacenCanciones, d = A.crudo();
    return { v: 1, fecha: new Date().toISOString(), progreso: L.copiaProgreso().datos, canciones: d.canciones, nombre: d.nombre || '', intro: d.intro || '' };
  };
  function mezclar(remoto) {
    if (!remoto || typeof remoto !== 'object') return;
    const L = raiz.RepertorioLocal, A = raiz.AlmacenCanciones;
    if (remoto.progreso && typeof remoto.progreso === 'object') L.restaurarProgreso(remoto.progreso);
    if (Array.isArray(remoto.canciones)) A.aplicar({ accion: 'fusionar', canciones: remoto.canciones, nombre: remoto.nombre, intro: remoto.intro });
  }
  /** Una ronda: baja lo remoto, lo mezcla y sube el resultado (si otro dispositivo guardó mientras tanto, vuelve a mezclar y reintenta). */
  async function sincronizar(clave, pedir = raiz.fetch && raiz.fetch.bind(raiz)) {
    const cab = { 'x-sync-key': clave, 'Content-Type': 'application/json' };
    let r = await pedir(RUTA, { headers: cab, cache: 'no-store' });
    if (r.status === 401) return { ok: false, motivo: 'La clave no coincide con la del servidor.' };
    if (r.status === 503) return { ok: false, motivo: 'El servidor aún no está configurado (SYNC_KEY y Upstash en Vercel).' };
    if (!r.ok) return { ok: false, motivo: 'El servidor no respondió.' };
    let ultimo = await r.json();
    for (let intento = 0; intento < 3; intento++) {
      mezclar(ultimo.estado);
      r = await pedir(RUTA, { method: 'PUT', headers: cab, cache: 'no-store', keepalive: true, body: JSON.stringify({ rev: ultimo.rev, estado: estadoLocal() }) });
      if (r.status === 409) { ultimo = await r.json(); continue; }
      if (r.status === 413) return { ok: false, motivo: 'Hay demasiados datos para sincronizar.' };
      return r.ok ? { ok: true } : { ok: false, motivo: 'No se pudo subir.' };
    }
    return { ok: false, motivo: 'Otro dispositivo estaba guardando; intenta de nuevo.' };
  }
  raiz.Sincronizar = { sincronizar, mezclar, estadoLocal };
  if (typeof document === 'undefined' || !raiz.RepertorioLocal || !raiz.AlmacenCanciones) return;

  const cfg = () => { const v = raiz.RepertorioLocal.leer(CLAVE); return v && typeof v === 'object' && !Array.isArray(v) ? v : {}; };
  // Solo el dueño (quien puso su clave de sincronización en este dispositivo) ve el lápiz del editor.
  const marcarDueno = () => { const c = cfg(); document.documentElement.toggleAttribute('data-dueno', !!(c.clave && c.ultima)); };
  marcarDueno();
  let enCurso = null, aviso = '';
  async function hacer(forzar) {
    const c = cfg(); if (!c.clave) return null;
    if (enCurso) return enCurso;
    if (!forzar && c.ultima && Date.now() - Date.parse(c.ultima) < MIN_ENTRE) return null;
    enCurso = (async () => {
      let res; try { res = await sincronizar(c.clave); } catch (e) { res = { ok: false, motivo: 'Sin conexión: se sincroniza cuando vuelva.' }; }
      if (res.ok) { raiz.RepertorioLocal.guardar(CLAVE, { ...cfg(), ultima: new Date().toISOString() }); marcarDueno(); }
      aviso = res.ok ? 'Sincronizado ahora mismo.' : res.motivo;
      const m = document.getElementById('sync-msg'); if (m) m.textContent = aviso;
      enCurso = null; return res;
    })();
    return enCurso;
  }
  raiz.Sincronizar.tarjeta = () => {
    const c = cfg(), h = (t, p = {}, ...k) => { const n = document.createElement(t); for (const [a, v] of Object.entries(p)) n[a] = v; n.append(...k.filter(Boolean)); return n; };
    const campo = h('input', { type: 'password', id: 'sync-clave', placeholder: 'Tu clave de sincronización', autocomplete: 'off', value: c.clave || '' });
    campo.setAttribute('aria-label', 'Clave de sincronización');
    const msg = h('p', { className: 'a', id: 'sync-msg' }, c.ultima ? 'Última vez: ' + new Date(c.ultima).toLocaleString('es-DO') : aviso);
    msg.setAttribute('aria-live', 'polite');
    return h('div', {}, h('h3', {}, 'Sincronizar mis dispositivos'),
      h('p', { className: 'a' }, 'Pon la misma clave en el iPhone y en la PC. Se suma todo: nada se pierde.'), campo,
      h('p', {}, h('button', { type: 'button', id: 'sync-ir', className: 'primario', onclick: async () => {
        const v = campo.value.trim(); raiz.RepertorioLocal.guardar(CLAVE, { ...cfg(), clave: v }); marcarDueno();
        if (!v) { msg.textContent = 'Sincronización apagada en este dispositivo.'; return; }
        msg.textContent = 'Sincronizando…'; await hacer(true);
      } }, 'Sincronizar ahora')), msg);
  };
  document.addEventListener('visibilitychange', () => { hacer(false); });
  raiz.addEventListener('load', () => { hacer(false); });
})(typeof window !== 'undefined' ? window : globalThis);
