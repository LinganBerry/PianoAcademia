// Temporizador de práctica (antes TimerPiano): reparte tus minutos en bloques cortos de áreas distintas y los mezcla,
// sin repetir la misma área dos veces seguidas. Al terminar guarda la sesión en tu historial (RepertorioTimer.registrar).
// La lógica (partir minutos, mezclar, plan) no usa el DOM y se prueba en test/; la pantalla se abre desde Practicar.
(function (raiz) {
  'use strict';
  const AREAS = [
    { id: 'solfeo', nombre: 'Solfeo', pista: 'Lectura y ritmo' },
    { id: 'hanon', nombre: 'Hanon', pista: 'Técnica de dedos' },
    { id: 'oido', nombre: 'Canción a oído', pista: 'Sacar de oído' },
    { id: 'thompson', nombre: 'John Thompson', pista: 'Repertorio' }
  ];
  const IDS = AREAS.map(a => a.id);
  const PASO = 5, MAX_MIN = 120, BLOQUES = [3, 5, 10];
  const PREF = 'repertorio-temporizador-pref';

  /** Reparte `minutos` en trozos parejos, ninguno mayor que `max`. */
  function dividir(minutos, max) {
    if (!(minutos > 0) || !(max > 0)) return [];
    const n = Math.ceil(minutos / max), base = Math.floor(minutos / n), extra = minutos % n;
    return Array.from({ length: n }, (_, i) => base + (i < extra ? 1 : 0));
  }

  /** minutos: { solfeo, hanon, oido, thompson }. Devuelve [{ area, seg }] mezclados, sin repetir área seguida si se puede. */
  function armarBloques(minutos, bloqueMin, azar) {
    const rnd = azar || Math.random, pools = {};
    for (const id of IDS) pools[id] = dividir(Number(minutos && minutos[id]) || 0, bloqueMin);
    const out = []; let ultimo = null, total = IDS.reduce((t, id) => t + pools[id].length, 0);
    while (total > 0) {
      const vivas = IDS.filter(id => pools[id].length > 0);
      // Si un área necesita este turno para poder evitar repeticiones, se elige ya.
      let pick = vivas.find(id => id !== ultimo && pools[id].length * 2 > total) || null;
      if (!pick) {
        const cand = vivas.filter(id => id !== ultimo), opciones = cand.length ? cand : vivas;
        let r = rnd() * opciones.reduce((t, id) => t + pools[id].length, 0);
        for (const id of opciones) { r -= pools[id].length; if (r < 0) { pick = id; break; } }
        pick = pick || opciones[opciones.length - 1];
      }
      out.push({ area: pick, seg: pools[pick].shift() * 60 });
      ultimo = pick; total--;
    }
    return out;
  }

  /** Minutos limpios: solo áreas conocidas, de 0 a 120, de 5 en 5. */
  function limpiarMinutos(x) {
    const out = {};
    for (const id of IDS) {
      const n = Math.round(Number(x && x[id]) / PASO) * PASO;
      out[id] = Number.isFinite(n) ? Math.min(MAX_MIN, Math.max(0, n)) : 0;
    }
    return out;
  }
  const totalMin = m => IDS.reduce((t, id) => t + (m[id] || 0), 0);
  /** Segundos hechos por área -> [s, h, o, t] en el orden que guarda RepertorioTimer. */
  const aVector = hechos => IDS.map(id => Math.max(0, Math.round((hechos && hechos[id]) || 0)));

  const api = { AREAS, IDS, PASO, MAX_MIN, BLOQUES, dividir, armarBloques, limpiarMinutos, totalMin, aVector };
  raiz.Temporizador = api;
  if (typeof document === 'undefined') return;

  // --- pantalla ---
  const { leer, guardar } = window.RepertorioLocal;
  const el = (tag, props = {}, ...kids) => {
    const n = document.createElement(tag);
    for (const [k, v] of Object.entries(props)) k === 'rol' ? n.setAttribute('role', v) : k.includes('-') ? n.setAttribute(k, v) : (n[k] = v);
    n.append(...kids.flat().filter(k => k != null && k !== false));
    return n;
  };
  const mmss = s => { s = Math.max(0, Math.ceil(s)); return Math.floor(s / 60) + ':' + String(s % 60).padStart(2, '0'); };
  const nombreDe = id => AREAS.find(a => a.id === id).nombre;
  let caja = null, volverFn = null, pref = null, S = null, reloj = null, audio = null;

  function cargarPref() {
    const g = leer(PREF, null), p = g && typeof g === 'object' && !Array.isArray(g) ? g : {};
    const m = limpiarMinutos(p.minutos && typeof p.minutos === 'object' ? p.minutos : { solfeo: 5, oido: 5 });
    pref = { minutos: totalMin(m) ? m : limpiarMinutos({ solfeo: 5, oido: 5 }), bloque: BLOQUES.includes(p.bloque) ? p.bloque : 5 };
  }
  const guardarPref = () => guardar(PREF, pref);

  function pitar() {   // un clic corto al cambiar de bloque (sin archivos extra)
    try {
      audio = audio || new (window.AudioContext || window.webkitAudioContext)();
      const o = audio.createOscillator(), g = audio.createGain(), t = audio.currentTime;
      o.frequency.value = 880; g.gain.setValueAtTime(0.0001, t); g.gain.exponentialRampToValueAtTime(0.3, t + 0.02); g.gain.exponentialRampToValueAtTime(0.0001, t + 0.4);
      o.connect(g); g.connect(audio.destination); o.start(t); o.stop(t + 0.45);
    } catch (e) { /* sin audio: no pasa nada */ }
  }
  // Pantalla encendida mientras dura la sesión (si el aparato lo permite): no se apaga a mitad de un bloque.
  let candado = null;
  async function pedirPantalla() {
    try { if (navigator.wakeLock && !candado) { candado = await navigator.wakeLock.request('screen'); candado.addEventListener('release', () => { candado = null; }); } } catch (e) { candado = null; }
  }
  function soltarPantalla() { try { if (candado) candado.release(); } catch (e) { /* nada */ } candado = null; }
  function parar() { clearInterval(reloj); reloj = null; soltarPantalla(); }
  function salir() { parar(); S = null; volverFn(); }

  function pintarInicio() {
    parar(); S = null;
    const barra = el('div', { className: 'cbarra' }, el('button', { type: 'button', title: 'Volver a Practicar', onclick: salir }, '← Practicar'), el('span', { className: 'ctitulo visto' }, 'Temporizador'));
    const total = el('p', { className: 'pr-datos', id: 'tp-total', 'aria-live': 'polite' });
    const empezar = el('button', { type: 'button', className: 'primario', id: 'tp-empezar', onclick: () => iniciar() }, 'Empezar');
    const refrescar = () => {
      const t = totalMin(pref.minutos);
      total.replaceChildren(el('b', {}, 'Total: '), t + ' min');
      empezar.disabled = t === 0;
    };
    const filas = AREAS.map(a => {
      const val = el('b', { className: 'tp-min', id: 'tp-min-' + a.id }, pref.minutos[a.id] + ' min');
      const cambiar = d => { pref.minutos[a.id] = Math.min(MAX_MIN, Math.max(0, pref.minutos[a.id] + d)); val.textContent = pref.minutos[a.id] + ' min'; guardarPref(); refrescar(); };
      return el('div', { className: 'pr-fila tp-fila' },
        el('div', { className: 'pr-fila-txt' }, el('b', {}, a.nombre), el('span', { className: 'a' }, a.pista)),
        el('span', { className: 'tp-ctrl' },
          el('button', { type: 'button', 'aria-label': 'Menos minutos de ' + a.nombre, onclick: () => cambiar(-PASO) }, '−'), val,
          el('button', { type: 'button', 'aria-label': 'Más minutos de ' + a.nombre, onclick: () => cambiar(PASO) }, '+')));
    });
    const bloques = el('div', { className: 'tg', rol: 'group', 'aria-label': 'Largo de cada bloque' }, ...BLOQUES.map(b =>
      el('button', { type: 'button', 'aria-pressed': String(pref.bloque === b), onclick: () => { pref.bloque = b; guardarPref(); pintarInicio(); } }, b + ' min')));
    caja.replaceChildren(barra, el('div', { className: 'ccuerpo' },
      el('p', { className: 'a' }, 'Elige cuántos minutos le das a cada cosa. Se reparten en bloques cortos y mezclados: así se recuerda más.'),
      el('div', { className: 'parte pr-filas' }, ...filas),
      el('div', { className: 'parte' }, el('h3', {}, 'Largo de cada bloque'), bloques),
      total, el('p', { className: 'pr-botones' }, empezar)));
    refrescar(); caja.scrollTop = 0;
  }

  // --- sesión en curso ---
  function iniciar() {
    const bloques = armarBloques(pref.minutos, pref.bloque);
    if (!bloques.length) return;
    S = { bloques, i: 0, hechos: Object.fromEntries(IDS.map(id => [id, 0])), estado: 'corre', fin: Date.now() + bloques[0].seg * 1000, resto: bloques[0].seg, ultimo: Date.now() };
    pintarSesion(); reloj = setInterval(tic, 250); pedirPantalla();
  }
  const restante = () => (S.estado === 'corre' ? Math.max(0, (S.fin - Date.now()) / 1000) : S.resto);
  function sumarHecho() {   // lo practicado de verdad en el bloque actual
    const b = S.bloques[S.i]; S.hechos[b.area] += Math.max(0, b.seg - restante());
  }
  function siguiente(omitido) {
    if (!omitido) { const b = S.bloques[S.i]; S.hechos[b.area] += b.seg; } else sumarHecho();
    if (S.i + 1 >= S.bloques.length) return terminar();
    S.i++; S.estado = 'corre'; S.fin = Date.now() + S.bloques[S.i].seg * 1000; S.resto = S.bloques[S.i].seg;
    pitar(); pintarSesion();
  }
  function tic() {
    if (!S || S.estado !== 'corre') return;
    const r = restante();
    if (r <= 0) return siguiente(false);
    const n = document.getElementById('tp-reloj'); if (n) n.textContent = mmss(r);
    const a = document.getElementById('tp-aro'); if (a) a.style.strokeDashoffset = String(100 * (1 - r / S.bloques[S.i].seg));
  }
  function pausa() {
    if (S.estado === 'corre') { S.resto = restante(); S.estado = 'pausa'; } else { S.fin = Date.now() + S.resto * 1000; S.estado = 'corre'; }
    pintarSesion();
  }
  function terminar() {
    parar();
    const vector = aVector(S.hechos), hechos = S.hechos; S = null;
    const guardado = vector.reduce((a, b) => a + b, 0) >= 1 && raiz.RepertorioTimer && raiz.RepertorioTimer.registrar ? raiz.RepertorioTimer.registrar(vector) : false;
    pitar(); pintarFin(hechos, guardado);
  }
  // Aro de progreso: un círculo SVG que se vacía; el reloj va dentro.
  function aroSvg(b, rest) {
    const NS = 'http://www.w3.org/2000/svg', svg = document.createElementNS(NS, 'svg');
    svg.setAttribute('viewBox', '0 0 120 120'); svg.setAttribute('class', 'tp-svg'); svg.setAttribute('aria-hidden', 'true');
    const c = (cls, id) => {
      const x = document.createElementNS(NS, 'circle');
      x.setAttribute('cx', '60'); x.setAttribute('cy', '60'); x.setAttribute('r', '54'); x.setAttribute('pathLength', '100'); x.setAttribute('class', cls);
      if (id) x.id = id; return x;
    };
    const fg = c('tp-aro-fg', 'tp-aro'); fg.style.strokeDashoffset = String(100 * (1 - rest / b.seg));
    svg.append(c('tp-aro-bg'), fg);
    return svg;
  }
  function pintarSesion() {
    const b = S.bloques[S.i], pausado = S.estado === 'pausa';
    const proximo = S.bloques[S.i + 1];
    caja.replaceChildren(
      el('div', { className: 'cbarra' }, el('button', { type: 'button', onclick: async () => { if (await Dialogo.confirmar({ titulo: '¿Terminar ahora?', texto: 'Se guarda lo que ya practicaste.', ok: 'Terminar', cancelar: 'Seguir' }) && S) { sumarHecho(); terminar(); } } }, 'Terminar'), el('span', { className: 'ctitulo visto' }, 'Bloque ' + (S.i + 1) + ' de ' + S.bloques.length)),
      el('div', { className: 'ccuerpo tp-sesion' },
        el('h2', { className: 'tp-area', id: 'tp-area' }, nombreDe(b.area)),
        el('p', { className: 'a' }, AREAS.find(a => a.id === b.area).pista),
        el('div', { className: 'tp-aro-caja' }, aroSvg(b, restante()),
          el('div', { className: 'tp-reloj', id: 'tp-reloj', rol: 'timer', 'aria-label': 'Tiempo restante del bloque' }, mmss(restante()))),
        el('div', { className: 'tp-puntos', 'aria-hidden': 'true' }, ...S.bloques.map((x, k) => el('span', { className: 'tp-punto' + (k < S.i ? ' hecho' : k === S.i ? ' ahora' : '') }))),
        el('p', { className: 'pr-botones' },
          el('button', { type: 'button', className: 'primario', id: 'tp-pausa', onclick: pausa }, pausado ? 'Seguir' : 'Pausa'), ' ',
          el('button', { type: 'button', id: 'tp-omitir', onclick: () => siguiente(true) }, 'Omitir bloque')),
        el('p', { className: 'a' }, proximo ? 'Sigue: ' + nombreDe(proximo.area) : 'Es el último bloque.')));
  }
  function pintarFin(hechos, guardado) {
    const min = IDS.reduce((t, id) => t + Math.round(hechos[id] / 60), 0);
    const chips = IDS.filter(id => hechos[id] >= 30).map(id => el('span', { className: 'chip' }, el('b', {}, nombreDe(id)), el('i', { className: 'rom' }, Math.max(1, Math.round(hechos[id] / 60)) + ' min')));
    caja.replaceChildren(
      el('div', { className: 'cbarra' }, el('button', { type: 'button', onclick: salir }, '← Practicar'), el('span', { className: 'ctitulo visto' }, 'Sesión terminada')),
      el('div', { className: 'ccuerpo' },
        el('h2', {}, min ? 'Practicaste ' + min + ' min' : 'Sesión muy corta'),
        guardado ? el('p', { className: 'a', id: 'tp-guardado' }, 'Guardado en tu historial.') : el('p', { className: 'a' }, 'No se guardó: practicaste menos de 1 minuto.'),
        chips.length ? el('div', { className: 'chips' }, ...chips) : null,
        el('p', { className: 'pr-botones' }, el('button', { type: 'button', className: 'primario', onclick: pintarInicio }, 'Otra sesión'), ' ', el('button', { type: 'button', onclick: salir }, 'Volver'))));
  }

  api.abrir = (cajaPracticar, volver) => { caja = cajaPracticar; volverFn = volver; cargarPref(); pintarInicio(); caja.focus({ preventScroll: true }); };
  // Atrás del navegador: si hay una sesión en curso, se pausa y se pregunta; si no, vuelve a Practicar.
  api.atras = () => {
    if (S && S.estado === 'corre') { pausa(); return true; }
    return false;
  };
  document.addEventListener('visibilitychange', () => { if (!document.hidden && S && S.estado === 'corre') { tic(); pedirPantalla(); } });
})(typeof window !== 'undefined' ? window : globalThis);
