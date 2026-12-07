// Servicios (setlist): una lista ordenada de canciones para un día (por ejemplo el servicio del domingo), con el TONO de cada canción para ese día.
// El tono que dejes en una canción dentro del servicio se queda guardado ahí, sin tocar la canción original. Todo se guarda en este dispositivo.
// La lógica (crear, agregar, mover, tonos) no usa el DOM y se prueba en test/; la pantalla se monta solo en el navegador.
(function (raiz) {
  'use strict';
  const CLAVE = 'repertorio-servicios-v1', MAX_SERV = 40, MAX_ITEMS = 60;
  const norm12 = n => { n = (((Number(n) || 0) % 12) + 12) % 12; return n > 6 ? n - 12 : n; };
  const claveDe = c => (c && (c.id || (c.titulo ? c.titulo + '|' + (c.artista || '') : ''))) || '';
  const cadena = (v, max) => (typeof v === 'string' ? v.slice(0, max) : '');

  /** Lo guardado puede venir roto o de otra versión: se descarta lo que no sirve. */
  function limpiar(x) {
    const servicios = [], ids = new Set();
    for (const s of x && Array.isArray(x.servicios) ? x.servicios : []) {
      const id = s && cadena(s.id, 40);
      if (!id || ids.has(id) || servicios.length >= MAX_SERV) continue;
      ids.add(id);
      const items = [];
      for (const it of Array.isArray(s.items) ? s.items : []) {
        if (it && typeof it.k === 'string' && it.k && it.k.length <= 200 && items.length < MAX_ITEMS && !items.some(y => y.k === it.k)) items.push({ k: it.k, t: norm12(it.t) });
      }
      servicios.push({ id, nombre: cadena(s.nombre, 60).trim() || 'Servicio', items });
    }
    return { servicios };
  }
  const nuevoId = () => 's' + Date.now().toString(36) + Math.random().toString(36).slice(2, 7);
  function crear(est, nombre) {
    if (est.servicios.length >= MAX_SERV) return null;
    const s = { id: nuevoId(), nombre: cadena(nombre, 60).trim() || 'Servicio', items: [] };
    est.servicios.push(s);
    return s;
  }
  /** Agrega una canción (en su tono original); false si ya estaba o no cabe. */
  function agregar(s, c) {
    const k = claveDe(c);
    if (!k || s.items.length >= MAX_ITEMS || s.items.some(x => x.k === k)) return false;
    s.items.push({ k, t: 0 });
    return true;
  }
  const quitar = (s, i) => { if (i >= 0 && i < s.items.length) s.items.splice(i, 1); };
  function mover(s, i, d) {
    const j = i + d;
    if (i < 0 || j < 0 || i >= s.items.length || j >= s.items.length) return false;
    [s.items[i], s.items[j]] = [s.items[j], s.items[i]];
    return true;
  }
  function cambiarTono(s, i, n) { if (s.items[i]) s.items[i].t = norm12(s.items[i].t + n); return s.items[i] ? s.items[i].t : 0; }
  /** Une cada línea del servicio con su canción. Las que ya no existen quedan con c = null (se pueden quitar). */
  function resolver(s, canciones) {
    const por = new Map();
    for (const c of canciones || []) por.set(claveDe(c), c);
    return s.items.map((it, i) => ({ i, k: it.k, t: it.t, c: por.get(it.k) || null }));
  }
  const api = { CLAVE, norm12, claveDe, limpiar, crear, agregar, quitar, mover, cambiarTono, resolver };
  raiz.Servicios = api;
  if (typeof document === 'undefined' || !raiz.RepertorioApp) return;

  // ---------- pantalla ----------
  const A = raiz.RepertorioApp, { leer, guardar } = raiz.RepertorioLocal, $ = id => document.getElementById(id);
  const el = (tag, props = {}, ...kids) => {
    const n = document.createElement(tag);
    for (const [k, v] of Object.entries(props)) k === 'rol' ? n.setAttribute('role', v) : k.includes('-') ? n.setAttribute(k, v) : (n[k] = v);
    n.append(...kids.flat().filter(k => k != null && k !== false));
    return n;
  };
  let est = limpiar(leer(CLAVE, null)), vista = 'lista', actualId = null, busca = '', origenFoco = null;
  const caja = el('div', { id: 'servicios', hidden: true, tabIndex: -1, 'aria-label': 'Servicios' });
  caja.setAttribute('role', 'dialog'); caja.setAttribute('aria-modal', 'true');
  document.body.append(caja);
  const guardarTodo = () => guardar(CLAVE, est);
  const canciones = () => (A.data && A.data.canciones) || [];
  const servicioActual = () => est.servicios.find(s => s.id === actualId) || null;
  const tonoDe = (c, t) => (c && c.tono ? (raiz.Transponer ? raiz.Transponer.tono(c.tono, t) : c.tono) : '');
  const barra = (izq, centro, der) => el('div', { className: 'cbarra' }, izq, el('span', { className: 'ctitulo visto' }, centro), der || null);
  const poner = (...hijos) => { caja.replaceChildren(...hijos); };
  const plural = (n, a, b) => n + ' ' + (n === 1 ? a : b);

  function pintarLista() {
    vista = 'lista'; actualId = null;
    const cs = canciones();
    poner(
      barra(el('button', { type: 'button', title: 'Volver (Esc)', onclick: () => history.back() }, '← Volver'), 'Servicios',
        el('button', { type: 'button', className: 'primario', id: 'sv-nuevo', onclick: nuevo }, '+ Nuevo')),
      el('div', { className: 'ccuerpo sv' },
        el('h2', {}, 'Servicios'),
        el('p', { className: 'a' }, 'Arma la lista de canciones de un día y deja cada una en el tono que vas a tocar.'),
        est.servicios.length === 0
          ? el('div', { className: 'sv-vacio' }, el('p', {}, 'Aún no tienes ningún servicio.'), el('button', { type: 'button', className: 'primario', id: 'sv-primero', onclick: nuevo }, 'Crear mi primer servicio'))
          : el('div', { className: 'sv-lista' }, ...est.servicios.map(s => {
            const tonos = resolver(s, cs).filter(r => r.c).map(r => tonoDe(r.c, r.t)).filter(Boolean);
            return el('button', { type: 'button', className: 'sv-card', 'data-id': s.id, onclick: () => pintarEditor(s.id) },
              el('span', { className: 'sv-nombre' }, s.nombre),
              el('span', { className: 'a' }, plural(s.items.length, 'canción', 'canciones') + (tonos.length ? ' · ' + tonos.join(' · ') : '')));
          }))));
  }
  function nuevo() {
    const s = crear(est, 'Servicio ' + (est.servicios.length + 1));
    if (!s) return;
    guardarTodo(); pintarEditor(s.id, true);
  }

  function pintarEditor(id, enfocarNombre) {
    const s = est.servicios.find(x => x.id === id);
    if (!s) return pintarLista();
    vista = 'editor'; actualId = id;
    const filas = resolver(s, canciones());
    const nombre = el('input', { type: 'text', className: 'sv-nombre-in', id: 'sv-nombre', value: s.nombre, maxLength: 60, 'aria-label': 'Nombre del servicio', autocomplete: 'off',
      onchange: e => { s.nombre = e.target.value.trim().slice(0, 60) || 'Servicio'; e.target.value = s.nombre; guardarTodo(); } });
    const cargando = canciones().length === 0 && s.items.length > 0;
    poner(
      barra(el('button', { type: 'button', title: 'Volver a Servicios', onclick: pintarLista }, '← Servicios'), 'Servicio'),
      el('div', { className: 'ccuerpo sv' },
        nombre,
        el('p', { className: 'a' }, s.items.length ? 'Toca una canción para abrirla. Cambia su tono con − y +: solo vale para este servicio.' : 'Añade las canciones de este servicio.'),
        cargando ? el('p', { className: 'a' }, 'Cargando canciones…') : null,
        el('ol', { className: 'sv-items' }, ...filas.map((r, n) => fila(s, r, n, filas.length))),
        el('p', {}, el('button', { type: 'button', id: 'sv-anadir', onclick: () => pintarPicker(s.id) }, '+ Añadir canción')),
        el('p', { className: 'sv-pie' }, el('button', { type: 'button', className: 'peligro', id: 'sv-borrar', onclick: () => borrar(s) }, 'Eliminar servicio'))),
      el('div', { className: 'cpie noimp sv-abrir' },
        el('button', { type: 'button', className: 'primario', id: 'sv-abrir', disabled: !filas.some(r => r.c), onclick: e => abrirServicio(s, 0, e.currentTarget) }, '▶ Abrir servicio')));
    if (enfocarNombre) { nombre.focus(); nombre.select(); }
  }
  function fila(s, r, n, total) {
    const { c } = r;
    const quitarBtn = el('button', { type: 'button', className: 'sv-ic', 'aria-label': 'Quitar del servicio', onclick: () => { quitar(s, r.i); guardarTodo(); pintarEditor(s.id); } }, '✕');
    if (!c) return el('li', { className: 'sv-item sv-falta' }, el('span', { className: 'sv-num' }, String(n + 1)), el('div', { className: 'sv-info' }, el('span', { className: 'sv-t' }, 'Canción no disponible'), el('span', { className: 'a' }, 'Ya no está en el repertorio.')), quitarBtn);
    const cambiar = d => { cambiarTono(s, r.i, d); guardarTodo(); pintarEditor(s.id); const b = caja.querySelector(`[data-tr="${r.i}${d > 0 ? '+' : '-'}"]`); if (b) b.focus({ preventScroll: true }); };
    const orig = c.tono, ahora = tonoDe(c, r.t);
    return el('li', { className: 'sv-item', 'data-k': r.k },
      el('span', { className: 'sv-num' }, String(n + 1)),
      el('button', { type: 'button', className: 'sv-info sv-ir', onclick: e => abrirServicio(s, n, e.currentTarget) },
        el('span', { className: 'sv-t' }, c.titulo), c.artista && el('span', { className: 'a' }, c.artista)),
      el('div', { className: 'sv-tono' },
        el('div', { className: 'paso', rol: 'group', 'aria-label': 'Tono de ' + c.titulo },
          el('button', { type: 'button', 'data-tr': r.i + '-', 'aria-label': 'Bajar medio tono', onclick: () => cambiar(-1) }, '−'),
          el('span', { className: 'sv-clave', 'aria-label': 'Tono ' + ahora }, A.pastilla(ahora || '—')),
          el('button', { type: 'button', 'data-tr': r.i + '+', 'aria-label': 'Subir medio tono', onclick: () => cambiar(1) }, '+')),
        el('small', { className: r.t ? 'cambiado' : '' }, r.t ? 'Original ' + orig : 'Original')),
      el('div', { className: 'sv-mover' },
        el('button', { type: 'button', className: 'sv-ic', 'aria-label': 'Subir en la lista', disabled: n === 0, onclick: () => { mover(s, r.i, -1); guardarTodo(); pintarEditor(s.id); } }, '↑'),
        el('button', { type: 'button', className: 'sv-ic', 'aria-label': 'Bajar en la lista', disabled: n === total - 1, onclick: () => { mover(s, r.i, 1); guardarTodo(); pintarEditor(s.id); } }, '↓'),
        quitarBtn));
  }
  async function borrar(s) {
    if (!(await Dialogo.confirmar({ titulo: '¿Eliminar «' + s.nombre + '»?', texto: 'Las canciones no se borran.', ok: 'Eliminar', cancelar: 'Cancelar', peligro: true }))) return;
    est.servicios = est.servicios.filter(x => x.id !== s.id); guardarTodo(); pintarLista();
  }

  function pintarPicker(id) {
    const s = est.servicios.find(x => x.id === id); if (!s) return pintarLista();
    vista = 'picker'; actualId = id;
    const q = el('input', { type: 'search', id: 'sv-q', placeholder: 'Buscar canción o artista', 'aria-label': 'Buscar canción o artista', autocomplete: 'off', value: busca });
    const lista = el('div', { className: 'sv-pick' });
    const llenar = () => {
      busca = q.value;
      const hay = new Set(s.items.map(x => x.k));
      const rs = (busca.trim() ? A.buscar(busca) : canciones().slice().sort((a, b) => a.titulo.localeCompare(b.titulo, 'es'))).slice(0, 40);
      lista.replaceChildren(...(rs.length ? rs.map(c => {
        const ya = hay.has(claveDe(c));
        return el('button', { type: 'button', className: 'sv-pick-fila', disabled: ya, 'aria-label': (ya ? 'Ya está: ' : 'Añadir: ') + c.titulo,
          onclick: () => { if (agregar(s, c)) { guardarTodo(); llenar(); } } },
          el('span', { className: 'sv-info' }, el('span', { className: 'sv-t' }, c.titulo), c.artista && el('span', { className: 'a' }, c.artista)),
          c.tono && A.pastilla(c.tono), el('span', { className: 'sv-marca', 'aria-hidden': 'true' }, ya ? '✓' : '+'));
      }) : [el('p', { className: 'a' }, 'No hay canciones con eso.')]));
    };
    q.addEventListener('input', llenar);
    poner(barra(el('button', { type: 'button', onclick: () => pintarEditor(id) }, '← Listo'), 'Añadir canciones'), el('div', { className: 'ccuerpo sv' }, q, lista));
    llenar(); q.focus({ preventScroll: true });
  }

  /** Abre el servicio en la canción n: Anterior / Siguiente siguen el orden y cada canción se abre en su tono guardado. */
  function abrirServicio(s, n, origen) {
    const filas = resolver(s, canciones()).filter(r => r.c);
    if (!filas.length) return;
    const k = Math.max(0, filas.findIndex(r => r.k === (s.items[n] && s.items[n].k)));
    A.abrirServicio({
      nombre: s.nombre,
      items: filas.map(r => ({ c: r.c, t: r.t })),
      alCambiar: (i, t) => { const r = filas[i]; if (r && s.items[r.i]) { s.items[r.i].t = norm12(t); guardarTodo(); } }
    }, k, origen);
  }

  function abrir() {
    est = limpiar(leer(CLAVE, null));
    origenFoco = $('servicios-btn');
    history.pushState({ servicios: true }, '');
    caja.hidden = false; document.body.classList.add('fija');
    pintarLista(); caja.focus({ preventScroll: true }); caja.scrollTop = 0;
  }
  function cerrar() {
    caja.hidden = true; document.body.classList.remove('fija');
    const o = origenFoco && origenFoco.isConnected ? origenFoco : $('servicios-btn');
    if (o) setTimeout(() => o.focus({ preventScroll: true }), 0);
    origenFoco = null;
  }
  // Atrás dentro de Servicios: del editor vuelve a la lista; solo desde la lista se sale. Si el atrás cerró una canción abierta desde aquí, no cuenta.
  window.addEventListener('popstate', () => {
    if (caja.hidden) return;
    if (performance.now() - A.cerroCancionEn < 300) return;
    if (vista === 'lista') return cerrar();
    history.pushState({ servicios: true }, '');
    if (vista === 'picker') pintarEditor(actualId); else pintarLista();
  });
  A.alCargar.push(() => { if (!caja.hidden) { if (vista === 'editor') pintarEditor(actualId); else if (vista === 'lista') pintarLista(); } });
  $('servicios-btn').addEventListener('click', abrir);
})(typeof window !== 'undefined' ? window : globalThis);
