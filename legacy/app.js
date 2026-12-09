(() => {
  'use strict';

  const PARAMS = new URLSearchParams(location.search);
  // Solo el dueño edita: hace falta tener en este dispositivo la clave de sincronización que el servidor ya aceptó una vez.
  const DUENO = (() => { try { const c = JSON.parse(localStorage.getItem('repertorio-sync-v1')); return !!(c && c.clave && c.ultima); } catch (e) { return false; } })();
  const EDITOR = PARAMS.has('editar') && DUENO;   // ?editar = modo editor (solo con tu clave)
  if (EDITOR) { const e = document.getElementById('enlace-editor'); if (e) e.hidden = true; }   // ya estás en el editor: ahí el botón es "Salir"
  const NOTAS = { C: 0, 'C#': 1, Db: 1, D: 2, 'D#': 3, Eb: 3, E: 4, F: 5, 'F#': 6, Gb: 6, G: 7, 'G#': 8, Ab: 8, A: 9, 'A#': 10, Bb: 10, B: 11 };

  // Nombre por defecto de la página (si en Ajustes → Página no hay otro). Debe coincidir con <title> de index.html.
  const NOMBRE = 'PianoAcademia';
  const $ = id => document.getElementById(id);
  const clone = o => JSON.parse(JSON.stringify(o));
  const norm = s => (s || '').toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '');
  const el = (tag, props = {}, ...kids) => {
    const n = document.createElement(tag);
    for (const [k, v] of Object.entries(props)) k === 'rol' ? n.setAttribute('role', v) : k.includes('-') ? n.setAttribute(k, v) : (n[k] = v);
    n.append(...kids.flat().filter(k => k != null && k !== false));
    return n;
  };

  // Mientras hay una capa abierta (canción, Teoría, editor) el fondo no recibe foco ni toques.
  // Además recuerda hasta dónde habías bajado en la lista y vuelve ahí al cerrar la capa (no al inicio).
  let yFondo = 0, habiaCapa = false;
  const sincronizarFondo = () => {
    const f = $('app'), hay = document.body.classList.contains('fija');
    if (f) f.inert = hay;
    if (hay && !habiaCapa) yFondo = window.scrollY;
    if (!hay && habiaCapa && window.scrollY !== yFondo) window.scrollTo(0, yFondo);
    habiaCapa = hay;
  };
  new MutationObserver(sincronizarFondo).observe(document.body, { attributes: true, attributeFilter: ['class'] });

  // --- tema (Papel / Escenario): arranca según el modo del teléfono y se recuerda ---
  const TEMA = 'repertorio-tema';
  const guardado = () => { try { return localStorage.getItem(TEMA); } catch (e) { return null; } };
  // Muestra a dónde vas: luna (→ Escenario, oscuro) o sol (→ Papel, claro).
  const icono = trazos => {
    const s = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
    for (const [k, v] of Object.entries({ viewBox: '0 0 24 24', width: 22, height: 22, fill: 'none', stroke: 'currentColor', 'stroke-width': 2, 'stroke-linecap': 'round', 'stroke-linejoin': 'round', 'aria-hidden': 'true' })) s.setAttribute(k, v);
    trazos.forEach(d => { const p = document.createElementNS('http://www.w3.org/2000/svg', d.startsWith('c') ? 'circle' : 'path'); if (d.startsWith('c')) { p.setAttribute('cx', 12); p.setAttribute('cy', 12); p.setAttribute('r', 4); } else p.setAttribute('d', d); s.append(p); });
    return s;
  };
  const LUNA = ['M21 12.8A9 9 0 1 1 11.2 3a7 7 0 0 0 9.8 9.8z'];
  const SOL = ['c', 'M12 2v2M12 20v2M4.9 4.9l1.4 1.4M17.7 17.7l1.4 1.4M2 12h2M20 12h2M4.9 19.1l1.4-1.4M17.7 6.3l1.4-1.4'];
  function aplicarTema(t) {
    document.documentElement.dataset.tema = t;
    const b = $('tema'), aEscenario = t === 'papel', texto = aEscenario ? 'Cambiar a modo Escenario (oscuro)' : 'Cambiar a modo Papel (claro)';
    b.replaceChildren(icono(aEscenario ? LUNA : SOL));
    b.setAttribute('aria-label', texto);
    b.title = texto;
    const meta = document.querySelector('meta[name=theme-color]');
    if (meta) meta.content = t === 'papel' ? '#f1eef9' : '#07051a';
  }
  aplicarTema(guardado() || (matchMedia('(prefers-color-scheme: dark)').matches ? 'escenario' : 'papel'));
  $('tema').addEventListener('click', () => {
    const t = document.documentElement.dataset.tema === 'papel' ? 'escenario' : 'papel';
    try { localStorage.setItem(TEMA, t); } catch (e) { /* nada */ }
    aplicarTema(t);
  });

  // --- búsqueda: sin tildes ni signos; tolera pequeños errores (distancia de edición) ---
  const fichas = s => norm(s).replace(/[^a-z0-9]+/g, ' ').trim().split(' ').filter(Boolean);
  const distancia = (a, b) => {
    const fila = Array.from({ length: b.length + 1 }, (_, j) => j);
    for (let i = 1; i <= a.length; i++) {
      let previo = fila[0];
      fila[0] = i;
      for (let j = 1; j <= b.length; j++) {
        const actual = fila[j];
        fila[j] = Math.min(fila[j] + 1, fila[j - 1] + 1, previo + (a[i - 1] === b[j - 1] ? 0 : 1));
        previo = actual;
      }
    }
    return fila[b.length];
  };
  const puntaje = (c, palabras) => {
    const textos = fichas(c.titulo + ' ' + c.artista);
    let total = 0;
    for (const w of palabras) {
      const tolerancia = w.length <= 3 ? 0 : w.length <= 6 ? 1 : 2;
      let mejor = Infinity;
      for (const t of textos) {
        if (t.startsWith(w)) mejor = Math.min(mejor, 0);
        else if (t.includes(w)) mejor = Math.min(mejor, 1);
        else {
          const d = Math.min(distancia(w, t), distancia(w, t.slice(0, w.length)));
          if (d <= tolerancia) mejor = Math.min(mejor, 1 + d);
        }
      }
      if (mejor === Infinity) return null;
      total += mejor;
    }
    return total;
  };

  // --- color por tono: misma nota = mismo matiz; el menor, más frío (hacia azul) y más apagado ---
  const TONO_RE = /^([A-G][#b]?)(m?)/;
  const posTono = k => {
    const m = TONO_RE.exec(k || '');
    return m ? NOTAS[m[1]] * 2 + (m[2] ? 1 : 0) : 99;
  };
  function colorear(nodo, tono) {
    const m = TONO_RE.exec(tono || '');
    if (!m) return nodo;
    let h = NOTAS[m[1]] * 30;
    if (m[2]) h = (h + (((220 - h + 540) % 360) - 180) * 0.2 + 360) % 360;
    nodo.style.setProperty('--h', Math.round(h));
    nodo.style.setProperty('--s', m[2] ? '22%' : '34%');
    return nodo;
  }
  const rotulo = t => { const m = TONO_RE.exec(t || ''); return m ? [m[1], m[2] && el('small', {}, 'm')] : [t || '—']; };
  const pastilla = t => colorear(el('span', { className: 'tono' }, ...rotulo(t)), t);

  const normalizar = d => {
    const x = clone(d || {});
    x.canciones = Array.isArray(x.canciones) ? x.canciones : [];
    return x;
  };
  let data = normalizar(null);
  const vista = { q: '', tono: '' };

  const tonosPresentes = () => [...new Set(data.canciones.map(c => c.tono).filter(Boolean))].sort((a, b) => posTono(a) - posTono(b));

  const ORDEN_ES = new Intl.Collator('es'); // mismo orden que localeCompare(..., 'es'), pero mucho más rápido al ordenar en cada tecla
  function visibles() {
    const palabras = fichas(vista.q);
    const filas = [];
    data.canciones.forEach((c, i) => {
      if (vista.tono && c.tono !== vista.tono) return;
      const p = puntaje(c, palabras);
      if (p !== null) filas.push({ c, i, p });
    });
    const porTitulo = (a, b) => ORDEN_ES.compare(a.c.titulo, b.c.titulo);
    return filas.sort(palabras.length ? (a, b) => a.p - b.p || porTitulo(a, b) : porTitulo);
  }

  function pastillas() {
    if (vista.tono && !tonosPresentes().includes(vista.tono)) vista.tono = '';
    const boton = (t, hijos, tono) => colorear(el('button', {
      type: 'button', 'aria-pressed': String(vista.tono === t),
      onclick: () => { vista.tono = t; render(); }
    }, ...hijos), tono);
    $('pastillas').replaceChildren(
      boton('', ['Todos']),
      ...tonosPresentes().map(t => { const b = boton(t, rotulo(t), t); b.classList.add('tono'); return b; }));
  }

  // --- tamaño de letra: se recuerda en el dispositivo (localStorage) ---
  const { leer, guardar } = window.RepertorioLocal;
  const ZMIN = .5;   // tamaño mínimo de letra (antes .85, quedaba grande en algunos teléfonos)
  let zoom = Math.min(1.9, Math.max(ZMIN, Number(leer('repertorio-zoom', 1)) || 1));
  let actual = null, ultima = null, orden = [];
  let transp = 0, transpDe = null, cTr = null;
  let servicio = null;   // si abriste la canción desde un servicio (setlist): { nombre, items: [{ c, t }], alCambiar(i, t) }; el tono de cada canción se recuerda ahí
  const norm12 = n => { n = ((Number(n) || 0) % 12 + 12) % 12; return n > 6 ? n - 12 : n; };
  const metro = window.Metronomo ? window.Metronomo.crear() : null;   // metrónomo: suena aunque cambies de canción; se para al cerrarla   // transposición: solo cambia lo que se ve, nunca lo guardado

  // Pantalla encendida mientras la canción está abierta (si el navegador lo permite).
  let candado = null;
  async function pantallaEncendida() {
    try {
      if (candado || !('wakeLock' in navigator)) return;
      candado = await navigator.wakeLock.request('screen');
      candado.addEventListener('release', () => { candado = null; });
    } catch (e) { /* nada */ }
  }
  const soltarPantalla = () => { try { candado && candado.release(); } catch (e) { /* nada */ } candado = null; };
  document.addEventListener('visibilitychange', () => { if (!document.hidden && actual) pantallaEncendida(); });

  // --- pantalla completa por canción: capa propia, el gesto de atrás del teléfono la cierra ---
  // Compás marcado a mano con "|"; sin barras, los acordes van seguidos.
  // --- números romanos y compases: viven en romanos.js (se pueden probar sin pantalla) ---
  const { romano, nashville, compases } = window.Romanos;
  // Cómo se ven los acordes: letras (C G Am F), romanos (I V vi IV) o números Nashville (1 5 6m 4). Se recuerda en el dispositivo.
  const VISTAS_ACORDES = [['letras', 'Letras'], ['romanos', 'Romanos'], ['numeros', 'Números']];
  const guardadaVista = leer('repertorio-acordes-vista', 'letras');
  let vistaAcordes = VISTAS_ACORDES.some(v => v[0] === guardadaVista) ? guardadaVista : 'letras';

  // Vibración corta al tocar (Android; el iPhone no la permite y simplemente no vibra).
  const vibra = ms => { try { navigator.vibrate && navigator.vibrate(ms); } catch (e) { /* nada */ } };
  document.addEventListener('click', e => {
    const b = e.target.closest && e.target.closest('button');
    if (b) vibra(Number(b.dataset.h) || 10);
  });

  // Enfoque: un toque en una parte atenúa las demás; otro toque en la misma restaura.
  let foco = -1;
  let desde = [];   // canciones por las que vienes al saltar de una canción a otra con la misma progresión (para poder volver)
  function aplicarFoco() {
    const caja = $('cancion');
    caja.classList.toggle('enfoque', foco >= 0);
    caja.querySelectorAll('.parte').forEach((x, i) => { x.classList.toggle('activa', i === foco); x.setAttribute('aria-pressed', String(i === foco)); });
  }

  // Pista "toca una parte": se ve hasta la primera vez que enfocas una parte, luego desaparece.
  const ENFOQUE = 'repertorio-enfoque-visto';
  const yaVisto = () => { try { return localStorage.getItem(ENFOQUE) === '1'; } catch (e) { return false; } };
  const marcarVisto = () => { try { localStorage.setItem(ENFOQUE, '1'); } catch (e) { /* nada */ } document.querySelectorAll('.pista-enfoque').forEach(n => n.remove()); };
  function parte(p, k) {
    const gs = compases(p.prog);
    // Cada compás va junto (no se parte entre dos líneas) y la barra | lo cierra.
    const hijos = gs.map((g, i) => el('span', { className: 'compas' },
      ...g.map(a => el('span', { className: 'chip' }, el('b', {}, a), el('i', { className: 'rom' }, romano(a, p.tono || (cTr || actual).tono)), el('i', { className: 'nas' }, nashville(a, p.tono || (cTr || actual).tono)))),
      i < gs.length - 1 && el('span', { className: 'barra' }, '|')));
    const alternar = () => { marcarVisto(); foco = foco === k ? -1 : k; aplicarFoco(); };
    return el('section', { className: 'parte' + (norm(p.nombre).trim() === 'coro' ? ' coro' : ''), tabIndex: 0, rol: 'button', 'aria-pressed': 'false',
      'aria-label': 'Enfocar parte ' + (p.nombre || (k + 1)), onclick: alternar,
      onkeydown: e => { if ((e.key === 'Enter' || e.key === ' ') && e.target === e.currentTarget) { e.preventDefault(); alternar(); } } },
      el('h3', {}, p.nombre || '', p.tono && el('small', {}, ' · ' + p.tono)),
      el('div', { className: 'chips' }, ...hijos),
      p.letra && el('p', { className: 'letra' }, p.letra),
      p.pista && el('p', { className: 'pista' }, p.pista));
  }

  // Anterior / Siguiente siguen el orden y el filtro con los que abriste la canción.
  function irA(d) {
    const i = orden.indexOf(actual) + d;
    if (i < 0 || i >= orden.length) return;
    actual = ultima = orden[i];
    foco = -1; desde = [];
    history.replaceState({ cancion: true }, '');
    mostrar();
    $('cancion').scrollTop = 0;
  }

  // Salta a otra canción sin cerrar la pantalla (el atrás del teléfono sigue cerrando todo; "Volver a…" regresa a la anterior).
  function irARelacionada(c) {
    desde.push(actual);
    actual = ultima = c;
    foco = -1;
    history.replaceState({ cancion: true }, '');
    mostrar();
    $('cancion').scrollTop = 0;
  }
  function volverARelacionada() {
    if (!desde.length) return;
    actual = ultima = desde.pop();
    foco = -1;
    history.replaceState({ cancion: true }, '');
    mostrar();
    $('cancion').scrollTop = 0;
  }
  const VISIBLES_REL = 3;   // antes 4: el bloque ocupaba demasiado
  const bloqueRelacionadas = c => {
    const rel = window.Analisis ? window.Analisis.relacionadas(c, data.canciones) : [];
    if (!rel.length) return null;
    const fila = (r, i) => {
      const m = r.coincidencias[0];
      return el('div', { className: 'fila', hidden: i >= VISIBLES_REL },
        el('button', { type: 'button', className: 'abrir', onclick: () => irARelacionada(r.c) },
          el('span', { className: 't' }, r.c.titulo),
          r.c.artista && el('span', { className: 'a' }, r.c.artista),
          el('span', { className: 'a' }, m.suya + ' · ' + m.romanos + (m.tipo === 'ciclo' ? ' · mismo ciclo' : ''))),
        pastilla(r.c.tono));
    };
    const filas = rel.map(fila);
    const mas = rel.length > VISIBLES_REL && el('button', { type: 'button', className: 'rel-mas', onclick: e => {
      const abierto = e.currentTarget.getAttribute('aria-expanded') === 'true';
      filas.forEach((f, i) => { if (i >= VISIBLES_REL) f.hidden = abierto; });
      e.currentTarget.setAttribute('aria-expanded', String(!abierto));
      e.currentTarget.textContent = abierto ? 'Ver las ' + rel.length : 'Ver menos';
    }, 'aria-expanded': 'false' }, 'Ver las ' + rel.length);
    return el('details', { className: 'rel noimp' },
      el('summary', {}, 'Canciones con la misma progresión', el('span', { className: 'rel-n' }, String(rel.length))),
      el('p', { className: 'a' }, 'Misma secuencia de acordes (en números romanos), en cualquier tono.'),
      ...filas, mas);
  };

  // Vista de la canción cuando tiene letra: acordes por partes o hoja de acordes con letra. Se recuerda mientras navegas.
  let vistaLetra = false;

  // Hoja de acordes: cada acorde queda justo encima de la sílaba donde cambia.
  function dibujarHoja(lineas) {
    return el('div', { className: 'hoja' }, lineas.map(l => l.t === 'v' ? el('div', { className: 'hv' })
      : l.t === 's' ? el('h3', { className: 'hs' }, l.x)
      : el('div', { className: 'hl' + (l.conAc ? ' con-ac' : '') }, l.segs.map(s => el('span', { className: 'sg' }, s.ac && el('b', { className: 'ac' }, s.ac), el('span', { className: 'tx' }, s.tx))))));
  }

  // Modo presentación: la letra a pantalla completa con desplazamiento automático de velocidad ajustable.
  let presentando = null;
  function cerrarPresentar() {
    if (!presentando) return;
    const p = presentando; presentando = null;
    cancelAnimationFrame(p.raf); document.removeEventListener('keydown', p.tecla, true);
    p.capa.remove(); document.body.classList.remove('presentando');
    if (document.fullscreenElement) document.exitFullscreen().catch(() => {});
  }
  function presentar(c, hoja) {
    cerrarPresentar();
    const pref = { vel: 28, tam: 30, ac: true };
    try { Object.assign(pref, JSON.parse(localStorage.getItem('repertorio-presentar') || '{}')); } catch (e) { /* sin preferencias guardadas */ }
    const guardar = () => { try { localStorage.setItem('repertorio-presentar', JSON.stringify(pref)); } catch (e) { /* nada */ } };
    const lim = (v, a, b) => Math.max(a, Math.min(b, v));
    pref.vel = lim(Number(pref.vel) || 28, 5, 150); pref.tam = lim(Number(pref.tam) || 30, 16, 72);
    const est = { pausado: true, pausaHasta: 0, pos: 0, ult: 0 };
    const cuerpo = el('div', { className: 'pr-texto', tabIndex: -1 }, el('h2', {}, c.titulo), dibujarHoja(hoja), el('div', { className: 'pr-fin' }));
    const etVel = el('span', { className: 'pr-vel', 'aria-live': 'polite', title: 'Velocidad' });
    const bPausa = el('button', { type: 'button', className: 'pr-pausa', title: 'Pausa o seguir (Espacio)' }, '');
    const bAc = el('button', { type: 'button', 'aria-pressed': 'true', 'aria-label': 'Acordes', title: 'Mostrar u ocultar los acordes' }, 'Ac');
    const capa = el('div', { className: 'presentar', rol: 'dialog', 'aria-modal': 'true', 'aria-label': 'Presentación: ' + c.titulo });
    const pintar = () => {
      capa.style.setProperty('--pr-tam', pref.tam + 'px'); capa.classList.toggle('sin-ac', !pref.ac);
      bAc.setAttribute('aria-pressed', String(pref.ac)); etVel.textContent = String(Math.round(pref.vel));
      bPausa.textContent = est.pausado ? '▶' : '⏸'; bPausa.setAttribute('aria-label', est.pausado ? 'Seguir' : 'Pausa');
    };
    const alternar = () => { est.pausado = !est.pausado; est.pos = cuerpo.scrollTop; pintar(); };
    const vel = d => { pref.vel = lim(pref.vel + d, 5, 150); guardar(); pintar(); };
    const tam = d => { pref.tam = lim(pref.tam + d, 16, 72); guardar(); pintar(); };
    bPausa.onclick = alternar; bAc.onclick = () => { pref.ac = !pref.ac; guardar(); pintar(); };
    capa.append(
      el('div', { className: 'pr-barra' },
        el('button', { type: 'button', 'aria-label': 'Cerrar (Esc)', title: 'Cerrar (Esc)', onclick: cerrarPresentar }, '✕'), bPausa,
        el('button', { type: 'button', 'aria-label': 'Más lento', onclick: () => vel(-5) }, '−'), etVel,
        el('button', { type: 'button', 'aria-label': 'Más rápido', onclick: () => vel(5) }, '+'),
        el('button', { type: 'button', 'aria-label': 'Letra más chica', onclick: () => tam(-3) }, 'A−'),
        el('button', { type: 'button', 'aria-label': 'Letra más grande', onclick: () => tam(3) }, 'A+'), bAc),
      cuerpo);
    // Tocar el texto pausa o sigue. Mover la letra con el dedo o la rueda la deja quieta un momento.
    cuerpo.addEventListener('click', alternar);
    const manual = () => { est.pausaHasta = performance.now() + 2000; };
    cuerpo.addEventListener('wheel', manual, { passive: true }); cuerpo.addEventListener('touchmove', manual, { passive: true });
    const tecla = e => {
      if (e.ctrlKey || e.metaKey || e.altKey) return;
      const k = e.key;
      if (k === 'Escape') { e.preventDefault(); e.stopImmediatePropagation(); cerrarPresentar(); }
      else if (k === ' ' || k === 'k') { e.preventDefault(); e.stopImmediatePropagation(); alternar(); }
      else if (k === '+' || k === '=') { e.preventDefault(); e.stopImmediatePropagation(); vel(5); }
      else if (k === '-') { e.preventDefault(); e.stopImmediatePropagation(); vel(-5); }
      else if (k === 'ArrowLeft' || k === 'ArrowRight') { e.preventDefault(); e.stopImmediatePropagation(); }
      else if (/^(ArrowUp|ArrowDown|PageUp|PageDown|Home|End)$/.test(k)) { manual(); e.stopImmediatePropagation(); }
    };
    document.addEventListener('keydown', tecla, true);
    const paso = t => {
      if (!presentando) return;
      presentando.raf = requestAnimationFrame(paso);
      const dt = Math.min(0.1, Math.max(0, (t - est.ult) / 1000)); est.ult = t;
      if (est.pausado || performance.now() < est.pausaHasta) { est.pos = cuerpo.scrollTop; return; }
      est.pos += pref.vel * dt; cuerpo.scrollTop = est.pos;
      if (cuerpo.scrollTop < est.pos - 2) { est.pausado = true; est.pos = cuerpo.scrollTop; pintar(); }   // llegó al final
    };
    presentando = { capa, tecla, raf: 0 };
    document.body.append(capa); document.body.classList.add('presentando');
    pintar(); cuerpo.focus({ preventScroll: true });
    try { const r = capa.requestFullscreen && capa.requestFullscreen({ navigationUI: 'hide' }); if (r && r.catch) r.catch(() => {}); } catch (e) { /* sin pantalla completa */ }
    presentando.raf = requestAnimationFrame(paso);
  }

  let obsTitulo = null;
  function mostrar() {
    cerrarPresentar();
    if (transpDe !== actual) {   // otra canción: vuelve al tono original (o al que tenga guardado en el servicio)
      transpDe = actual;
      const i = servicio ? orden.indexOf(actual) : -1;
      transp = i >= 0 && servicio.items[i] ? norm12(servicio.items[i].t) : 0;
    }
    const orig = actual, c = window.Transponer ? window.Transponer.cancion(orig, transp) : orig, caja = $('cancion');
    cTr = c;
    const pintarMetro = () => {
      const b = $('metro-ini'); if (b) { b.setAttribute('aria-pressed', String(metro.sonando())); b.setAttribute('aria-label', metro.sonando() ? 'Parar el metrónomo' : 'Iniciar el metrónomo'); }
      const t = $('metro-bpm'); if (t) t.textContent = String(metro.bpm());
      const h = $('metro-huecos'); if (h) h.setAttribute('aria-pressed', String(metro.huecos()));
    };
    const alternarMetro = () => { metro.alternar(); pintarMetro(); };
    const cambiarBpm = d => { metro.fijar(metro.bpm() + d); pintarMetro(); };
    const alternarHuecos = () => { metro.fijarHuecos(!metro.huecos()); pintarMetro(); };
    const fijarTr = n => {
      transp = norm12(n);
      if (servicio) { const i = orden.indexOf(actual); if (i >= 0) { if (servicio.items[i]) servicio.items[i].t = transp; servicio.alCambiar(i, transp); } }   // el tono que dejes queda guardado para ese servicio
      mostrar();
    };
    const cambiarTr = d => fijarTr(transp + d);
    const hoja = c.letra && window.Hoja ? window.Hoja.interpretar(c.letra) : [];
    const conHoja = hoja.length > 0, verLetra = conHoja && vistaLetra;
    const cambiarVista = letra => { vistaLetra = letra; const cu = caja.querySelector('.ccuerpo'); cu.classList.toggle('v-letra', letra); cu.classList.toggle('v-acordes', !letra); caja.querySelectorAll('.vistas button').forEach(b => b.setAttribute('aria-pressed', String((b.dataset.v === 'letra') === letra))); };
    const partes = (c.partes || []).filter(p => p.prog);
    const pos = orden.indexOf(orig);   // la canción original: `c` es una copia cuando está transpuesta y no está en la lista
    const enlace = /^https?:\/\//i.test(c.enlace || '') ? c.enlace : '';
    const cambiarAcordes = v => {
      vistaAcordes = v; guardar('repertorio-acordes-vista', v);
      const cu = caja.querySelector('.ccuerpo');
      for (const [id] of VISTAS_ACORDES) cu.classList.toggle('n-' + id, id === v);
      caja.querySelectorAll('.n-sel button').forEach(b => b.setAttribute('aria-pressed', String(b.getAttribute('data-n') === v)));
    };
    caja.classList.remove('oculta');
    ultimoY = 0;
    caja.setAttribute('aria-label', c.titulo);
    caja.replaceChildren(
      el('div', { className: 'cbarra' },
        el('button', { type: 'button', title: 'Volver (Esc)', onclick: () => history.back() }, '← Volver'),
        el('span', { className: 'ctitulo' }, c.titulo),
        el('button', { type: 'button', id: 'zmenos', 'aria-label': 'Letra más chica', onclick: () => cambiarZoom(-.15) }, 'A−'),
        el('button', { type: 'button', id: 'zmas', 'aria-label': 'Letra más grande', onclick: () => cambiarZoom(.15) }, 'A+')),
      el('div', { className: 'ccuerpo ' + (verLetra ? 'v-letra' : 'v-acordes') + ' n-' + vistaAcordes },
        desde.length > 0 && el('button', { type: 'button', className: 'volver-rel noimp', onclick: volverARelacionada }, '← Volver a «' + desde[desde.length - 1].titulo + '»'),
        el('h2', {}, c.titulo),
        el('div', { className: 'artista-fila' }, el('span', { className: 'a' }, [c.artista, c.nota].filter(Boolean).join(' · ')),
          enlace && el('a', { className: 'ref-enlace noimp', href: enlace, target: '_blank', rel: 'noopener noreferrer', 'aria-label': 'Escuchar referencia (se abre aparte)' }, '▶ Referencia')),
        !(window.Transponer && c.tono) && el('p', { className: 'tonos' }, pastilla(c.tono)),
        window.Transponer && c.tono && el('div', { className: 'panel panel-linea noimp', id: 'panel-tono', rol: 'group', 'aria-label': 'Tono' },
          pastilla(c.tono),
          el('div', { className: 'paso', rol: 'group', 'aria-label': 'Transponer' },
            el('button', { type: 'button', id: 'tr-menos', 'aria-label': 'Bajar medio tono', onclick: () => cambiarTr(-1) }, '−'),
            el('button', { type: 'button', id: 'tr-mas', 'aria-label': 'Subir medio tono', onclick: () => cambiarTr(1) }, '+')),
          el('span', { className: 'panel-info' }, transp ? (transp > 0 ? '+' : '') + transp : 'Tono original'),
          transp !== 0 && el('button', { type: 'button', className: 'mini', id: 'tr-original', 'aria-label': 'Volver al tono original, ' + orig.tono, onclick: () => fijarTr(0) }, 'Original ' + orig.tono)),
        metro && window.Metronomo.hayAudio() && el('div', { className: 'panel panel-linea noimp', id: 'panel-metro', rol: 'group', 'aria-label': 'Metrónomo' },
          el('button', { type: 'button', className: 'redondo', id: 'metro-ini', 'aria-pressed': String(metro.sonando()), 'aria-label': metro.sonando() ? 'Parar el metrónomo' : 'Iniciar el metrónomo', onclick: alternarMetro }),
          el('div', { className: 'bpm' }, el('strong', { id: 'metro-bpm' }, String(metro.bpm())), el('small', {}, 'BPM')),
          el('div', { className: 'paso', rol: 'group', 'aria-label': 'Tempo' },
            el('button', { type: 'button', id: 'metro-menos', 'aria-label': 'Bajar 5 pulsaciones por minuto', onclick: () => cambiarBpm(-5) }, '−'),
            el('button', { type: 'button', id: 'metro-mas', 'aria-label': 'Subir 5 pulsaciones por minuto', onclick: () => cambiarBpm(5) }, '+')),
          el('button', { type: 'button', className: 'mini', id: 'metro-huecos', 'aria-pressed': String(metro.huecos()), title: 'Silencia compases al azar para que sostengas el pulso tú. El primer tiempo de cada compás vuelve a sonar.', onclick: alternarHuecos }, 'Silencios')),
        conHoja && el('div', { className: 'pastillas vistas noimp', rol: 'group', 'aria-label': 'Vista de la canción' },
          el('button', { type: 'button', 'data-v': 'acordes', 'aria-pressed': String(!verLetra), onclick: () => cambiarVista(false) }, 'Acordes'),
          el('button', { type: 'button', 'data-v': 'letra', 'aria-pressed': String(verLetra), onclick: () => cambiarVista(true) }, 'Letra')),
        conHoja && el('div', { className: 'hoja-caja' },
          el('p', { className: 'noimp hoja-barra' }, el('button', { type: 'button', onclick: () => presentar(c, hoja) }, '▶ Presentar')),
          dibujarHoja(hoja)),
        partes.length > 0 && el('div', { className: 'pastillas n-sel noimp', rol: 'group', 'aria-label': 'Cómo ver los acordes' },
          ...VISTAS_ACORDES.map(([id, texto]) => el('button', { type: 'button', 'data-n': id, 'aria-pressed': String(id === vistaAcordes), onclick: () => cambiarAcordes(id) }, texto))),
        partes.length > 0 && !yaVisto() && el('p', { className: 'a noimp pista-enfoque' }, 'Toca una parte para enfocarla.'),
        ...(partes.length ? partes.map((p, k) => parte(p, k)) : [el('p', { className: 'vacio' }, 'Aún no hay partes ni acordes para esta canción.')]),
        bloqueRelacionadas(orig),
        el('p', { className: 'noimp' }, el('button', { type: 'button', onclick: () => print() }, 'Imprimir'))),
      el('div', { className: 'cpie noimp' },
        el('button', { type: 'button', title: 'Anterior (←)', disabled: pos <= 0, onclick: () => irA(-1) }, '‹ Anterior'),
        el('span', { className: 'pos' }, orden.length > 1 && pos >= 0 ? (pos + 1) + ' / ' + orden.length : '', servicio && pos >= 0 && el('small', {}, servicio.nombre)),
        el('button', { type: 'button', title: 'Siguiente (→)', disabled: pos < 0 || pos >= orden.length - 1, onclick: () => irA(1) }, 'Siguiente ›')));
    if (obsTitulo) obsTitulo.disconnect();
    if ('IntersectionObserver' in window) {
      const tit = caja.querySelector('.ctitulo');
      obsTitulo = new IntersectionObserver(([e]) => tit.classList.toggle('visto', !e.isIntersecting), { rootMargin: '-64px 0px 0px 0px' });
      obsTitulo.observe(caja.querySelector('h2'));
    } else caja.querySelector('.ctitulo').classList.add('visto');
    caja.style.setProperty('--z', zoom);
    topesZoom();
    aplicarFoco();
    caja.hidden = false;
    document.body.classList.add('fija');
  }

  // Las barras de arriba y de abajo se esconden al bajar y reaparecen al subir (o al llegar a un extremo).
  let ultimoY = 0;
  $('cancion').addEventListener('scroll', e => {
    const c = e.currentTarget, y = c.scrollTop;
    if (Math.abs(y - ultimoY) < 8) return;
    const baja = y > ultimoY, fin = c.scrollHeight - c.clientHeight - y < 40;
    ultimoY = y;
    c.classList.toggle('oculta', baja && y > 40 && !fin);
  }, { passive: true });

  // A− / A+ se apagan al llegar al límite, para que se note que no hay más.
  const topesZoom = () => { const a = $('zmenos'), b = $('zmas'); if (a) a.disabled = zoom <= ZMIN; if (b) b.disabled = zoom >= 1.9; };
  function cambiarZoom(d) {
    zoom = Math.min(1.9, Math.max(ZMIN, Math.round((zoom + d) * 100) / 100));
    guardar('repertorio-zoom', zoom);
    $('cancion').style.setProperty('--z', zoom);
    topesZoom();
  }

  let origenFoco = null;
  function abrirCancion(c, origen, lista) {
    origenFoco = origen || document.activeElement;
    actual = ultima = c;
    orden = lista && lista.length ? lista.slice() : visibles().map(r => r.c);
    foco = -1; desde = [];
    history.pushState({ cancion: true }, '');
    mostrar();
    $('cancion').focus({ preventScroll: true });
    pantallaEncendida();
  }
  function cerrarCancion() {
    cerrarPresentar();
    actual = null; desde = []; servicio = null;
    if (metro) metro.parar();
    $('cancion').hidden = true;
    document.body.classList.remove('fija');
    soltarPantalla();
    sincronizarFondo();
    if (origenFoco && origenFoco.isConnected) origenFoco.focus({ preventScroll: true });
    origenFoco = null;
  }
  // Si el atrás cierra una canción abierta encima de Practicar o Teoría, esas capas no deben tomarlo como su propio "atrás".
  window.addEventListener('popstate', () => { if (actual) { app.cerroCancionEn = performance.now(); cerrarCancion(); } });

  function fila({ c, i }) {
    const cuerpo = el('button', { type: 'button', className: 'abrir', onclick: e => abrirCancion(c, e.currentTarget) },
      el('span', { className: 't' }, c.titulo),
      c.artista && el('span', { className: 'a' }, c.artista),
      c.nota && el('span', { className: 'a' }, c.nota));
    return [el('div', { className: 'fila' + (c === ultima ? ' ultima' : '') }, cuerpo, pastilla(c.tono), EDITOR && app.acciones && app.acciones(i))];
  }

  function render() {
    document.title = data.nombre && data.nombre !== NOMBRE ? data.nombre + ' · ' + NOMBRE : NOMBRE;      // p. ej. "Mi lista · PianoAcademia"
    $('titulo').textContent = data.nombre || NOMBRE;
    $('intro').textContent = data.intro || '';
    $('pie').textContent = data.actualizado ? 'Actualizado: ' + data.actualizado + '.' : '';
    pastillas();
    const rows = visibles();
    $('cuenta').textContent = `${rows.length} de ${data.canciones.length}`;
    $('cuenta').classList.toggle('activo', Boolean(vista.q.trim() || vista.tono));
    $('lista').replaceChildren(...(rows.length
      ? rows.flatMap(fila)
      : [el('p', { className: 'vacio' }, data.canciones.length ? 'No hay canciones con esos filtros. ' : 'Aún no hay canciones.',
          data.canciones.length > 0 && el('button', { type: 'button', onclick: () => { vista.q = ''; vista.tono = ''; $('q').value = ''; render(); } }, 'Quitar filtros'))]));
    document.dispatchEvent(new Event('repertorio-render'));
  }

  // Acceso secreto al editor: 5 toques seguidos al título (en 3 segundos). No hay enlace visible.
  try { localStorage.removeItem('repertorio-editor'); } catch (e) { /* nada */ }
  let toques = [];
  document.querySelector('.marca').addEventListener('click', () => {
    const t = Date.now();
    toques = toques.filter(x => t - x < 3000).concat(t);
    if (!EDITOR && DUENO && toques.length >= 5) location.search = '?editar';
  });

  $('q').addEventListener('input', e => { vista.q = e.target.value; render(); });

  // Atajos de teclado (PC y tablet con teclado). No actúan si escribes en un campo o hay una ventana del editor abierta.
  document.addEventListener('keydown', e => {
    if (e.defaultPrevented || e.ctrlKey || e.metaKey || e.altKey) return;
    const t = e.target, escribiendo = t && (t.isContentEditable || /^(INPUT|TEXTAREA|SELECT)$/.test(t.tagName));
    if (document.querySelector('.capa')) return;
    const teoriaAbierta = !!document.querySelector('#teoria:not([hidden]), #practica:not([hidden]), #timer:not([hidden])');
    if (e.key === 'Escape' && (actual || teoriaAbierta)) { history.back(); return; }
    if (escribiendo) return;
    if (actual) {
      if (e.key === 'ArrowLeft') { irA(-1); e.preventDefault(); }
      else if (e.key === 'ArrowRight') { irA(1); e.preventDefault(); }
      else if (e.key === '+' || e.key === '=') cambiarZoom(.15);
      else if (e.key === '-') cambiarZoom(-.15);
    } else if (e.key === '/' && !teoriaAbierta) { e.preventDefault(); $('q').focus(); $('q').select(); }
  });

  // Interfaz que usa editor.js (solo se carga con ?editar)
  const app = window.RepertorioApp = {
    el, norm, render, abrirCancion, irARelacionada, pastilla, romano, compases,
    buscar: q => { const palabras = fichas(q); return data.canciones.map(c => ({ c, p: puntaje(c, palabras) })).filter(x => x.p !== null).sort((a, b) => a.p - b.p || a.c.titulo.localeCompare(b.c.titulo, 'es')).map(x => x.c); },
    get data() { return data; },
    set data(d) { data = d; render(); },
    cerroCancionEn: -1e9,
    alCargar: [],   // funciones que se avisan cuando llegan las canciones (las usa Servicios)
    acciones: null,
    // Abre la canción k de un servicio (setlist): Anterior/Siguiente siguen el orden del servicio y cada una abre en su tono guardado.
    abrirServicio(srv, k, origen) {
      if (!srv || !srv.items.length) return;
      servicio = srv; origenFoco = origen || document.activeElement;
      orden = srv.items.map(x => x.c); actual = ultima = orden[Math.max(0, Math.min(k || 0, orden.length - 1))];
      transpDe = null; foco = -1; desde = [];
      history.pushState({ cancion: true }, '');
      mostrar();
      $('cancion').focus({ preventScroll: true });
      pantallaEncendida();
    }
  };

  // Datos en este dispositivo (almacen-local.js); la primera vez, la copia incluida (canciones.js).
  let copia = false, editorCargado = false;
  const avisoRed = () => {
    const a = $('sin-red');
    a.hidden = !copia;
    a.textContent = copia ? 'Sin conexión o muy lenta: se usa la copia guardada' + (data.actualizado ? ' (último cambio: ' + data.actualizado + ')' : '') + '. Se actualiza sola al volver la señal.' : '';
  };
  async function cargar(inicial = true) {
    if (inicial) $('cuenta').textContent = '…';
    const d = window.AlmacenCanciones.publico(), deCopia = false;
    data = normalizar(d);
    copia = deCopia;
    if (actual) { const nueva = data.canciones.find(c => c.id && c.id === actual.id); if (nueva) actual = ultima = nueva; }
    render();
    avisoRed();
    if (EDITOR && !editorCargado) { editorCargado = true; document.head.append(el('script', { src: 'editor.js' })); }
  }
  // Si estabas viendo la copia, al volver la señal (o al volver a la pestaña) se intenta traer lo más nuevo.
  const reintentar = () => { if (copia && !EDITOR) cargar(false); };
  addEventListener('online', reintentar);
  document.addEventListener('visibilitychange', () => { if (!document.hidden) reintentar(); });
  // Modo offline: sw.js guarda la página y las canciones en el dispositivo (con internet siempre manda lo más nuevo).
  if ('serviceWorker' in navigator) addEventListener('load', () => navigator.serviceWorker.register('/sw.js').catch(() => { /* nada */ }));
  // Pide que el navegador no borre la copia guardada si falta espacio (Android lo hace con lo que no está protegido).
  // Solo con la app instalada: ahí Chrome lo concede sin preguntar (y Firefox no muestra un aviso con la página en pestaña).
  const pedirPersistencia = () => {
    try { if (navigator.storage && navigator.storage.persist) navigator.storage.persisted().then(ya => ya || navigator.storage.persist()).catch(() => { /* nada */ }); } catch (e) { /* nada */ }
  };
  if ((window.matchMedia && matchMedia('(display-mode: standalone)').matches) || navigator.standalone) pedirPersistencia();
  addEventListener('appinstalled', pedirPersistencia);
  // Franja de 12 tonos (los mismos colores de las pastillas): C, C#, D … B.
  for (let i = 0; i < 12; i++) {
    const seg = el('span');
    seg.style.setProperty('--h', i * 30);
    seg.style.setProperty('--s', '34%');
    $('franja').append(seg);
  }
  // Barra de abajo: Canciones es la pantalla principal; tocarla lleva al principio de la lista.
  $('nav-canciones').addEventListener('click', () => window.scrollTo(0, 0));
  // Las filas de opciones que se deslizan (tónicas, tipos, modos, niveles, el círculo...) se redibujan al tocar cualquier cosa de la pantalla y volvían al principio.
  // Se recuerda hasta dónde estaba cada fila (al deslizarla) y, cuando aparece una copia nueva de esa fila, se vuelve a poner donde estaba.
  {
    const FILAS = '.tg, .teo-doble, .ed-chips, .pastillas';
    const firma = g => (g.getAttribute('aria-label') || '') + '|' + g.children.length + '|' + (g.firstElementChild ? g.firstElementChild.textContent : '') + '|' + (g.lastElementChild ? g.lastElementChild.textContent : '') + '|' + (g.closest('[id]') ? g.closest('[id]').id : '');
    const posiciones = new Map();
    document.addEventListener('scroll', ev => {
      const g = ev.target;
      if (g && g.nodeType === 1 && g.matches(FILAS)) posiciones.set(firma(g), g.scrollLeft);
    }, true);
    const poner = (g, veces) => {
      const x = posiciones.get(firma(g));
      if (x && g.scrollLeft !== x) g.scrollLeft = x;
      if (veces > 0) requestAnimationFrame(() => { if (g.isConnected) poner(g, veces - 1); });   // por si la fila termina de medirse un poco después
    };
    new MutationObserver(cambios => {
      for (const c of cambios) for (const n of c.addedNodes) {
        if (n.nodeType !== 1) continue;
        if (n.matches(FILAS)) poner(n, 3);
        for (const g of n.querySelectorAll(FILAS)) poner(g, 3);
      }
    }).observe(document.body, { childList: true, subtree: true });
  }
  cargar().then(() => { for (const f of app.alCargar || []) try { f(); } catch (e) { /* nada */ } });
})();
