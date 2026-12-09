// Metrónomo completo (pantalla propia dentro de Practicar): compás, subdivisión, acentos por tiempo, swing, tap tempo,
// entrenador de tempo (sube solo cada N compases) y tres sonidos. Programa el audio con adelanto para no desfasarse.
// La lógica (plan de cada pulso, nombre del tempo, tap) no usa DOM ni audio y se prueba en test/.
(function (raiz) {
  'use strict';
  const MIN = 20, MAX = 300;
  const COMPASES = { '2/4': 2, '3/4': 3, '4/4': 4, '5/4': 5, '6/8': 6, '7/8': 7, '9/8': 9, '12/8': 12 };
  const SUBS = { 1: '♩', 2: '♪♪', 3: '3', 4: '♬' };
  const TEMPOS = [[40, 'Grave'], [60, 'Largo'], [66, 'Larghetto'], [76, 'Adagio'], [108, 'Andante'], [120, 'Moderato'], [156, 'Allegro'], [176, 'Vivace'], [200, 'Presto'], [MAX + 1, 'Prestissimo']];
  const limitar = b => { const n = Math.round(Number(b)); return Number.isFinite(n) ? Math.min(MAX, Math.max(MIN, n)) : 100; };
  const nombreTempo = b => (TEMPOS.find(([m]) => b < m) || TEMPOS[TEMPOS.length - 1])[1];
  const acentosPor = t => Array.from({ length: t }, (_, i) => (i === 0 ? 3 : 1));   // 3 fuerte, 2 medio, 1 suave, 0 mudo
  const CFG0 = { bpm: 100, compas: '4/4', sub: 1, swing: 50, acentos: acentosPor(4), entrena: false, cada: 4, suma: 5, tope: 160, sonido: 'clic', vol: 0.8 };

  /** Limpia cualquier configuración (guardada o a medias) hasta dejarla válida. */
  function limpiar(c) {
    const o = { ...CFG0, ...(c && typeof c === 'object' ? c : {}) };
    o.bpm = limitar(o.bpm);
    if (!COMPASES[o.compas]) o.compas = '4/4';
    const t = COMPASES[o.compas];
    if (!SUBS[o.sub]) o.sub = 1;
    o.swing = Math.min(75, Math.max(50, Math.round(Number(o.swing)) || 50));
    o.acentos = Array.from({ length: t }, (_, i) => (Array.isArray(o.acentos) && [0, 1, 2, 3].includes(o.acentos[i]) ? o.acentos[i] : i === 0 ? 3 : 1));
    o.entrena = !!o.entrena; o.cada = Math.min(32, Math.max(1, Math.round(Number(o.cada)) || 4));
    o.suma = Math.min(20, Math.max(1, Math.round(Number(o.suma)) || 5)); o.tope = limitar(o.tope);
    if (!['clic', 'madera', 'campana'].includes(o.sonido)) o.sonido = 'clic';
    o.vol = Math.min(1, Math.max(0.1, Number(o.vol) || 0.8));
    return o;
  }
  /** Qué suena en el pulso número i (contando subdivisiones desde 0): tiempo, subdivisión, compás, tempo de ese compás, fuerza y duración en segundos. */
  function plan(cfg, i) {
    const t = COMPASES[cfg.compas], s = cfg.sub, compas = Math.floor(i / (t * s)), dentro = i % (t * s), tiempo = Math.floor(dentro / s), sub = dentro % s;
    const bpm = cfg.entrena ? Math.min(Math.max(cfg.tope, cfg.bpm), cfg.bpm + cfg.suma * Math.floor(compas / cfg.cada)) : cfg.bpm;
    const tiempoSeg = 60 / bpm;
    const parte = s === 2 ? (sub === 0 ? cfg.swing / 100 : 1 - cfg.swing / 100) : 1 / s;
    return { tiempo, sub, compas, bpm, fuerza: sub === 0 ? cfg.acentos[tiempo] : (cfg.acentos[tiempo] === 0 ? 0 : 0.5), dur: tiempoSeg * parte };
  }
  /** Tap tempo: con las marcas (ms) de los últimos toques devuelve el bpm medio, o null si aún no hay dos toques seguidos. Un parón largo empieza de cero. */
  function tap(marcas, ahora) {
    const m = marcas.length && ahora - marcas[marcas.length - 1] > 2500 ? [ahora] : [...marcas, ahora].slice(-6);
    marcas.length = 0; marcas.push(...m);
    if (m.length < 2) return null;
    return limitar(60000 / ((m[m.length - 1] - m[0]) / (m.length - 1)));
  }
  raiz.MetronomoPro = { MIN, MAX, COMPASES, SUBS, CFG0, limpiar, plan, tap, nombreTempo, acentosPor };
  if (typeof document === 'undefined' || !raiz.RepertorioLocal) return;

  // ---------- pantalla ----------
  const el = (tag, props = {}, ...kids) => {
    const n = document.createElement(tag);
    for (const [k, v] of Object.entries(props)) k === 'rol' ? n.setAttribute('role', v) : k.includes('-') ? n.setAttribute(k, v) : (n[k] = v);
    n.append(...kids.flat().filter(k => k != null && k !== false)); return n;
  };
  const { leer, guardar } = raiz.RepertorioLocal, CLAVE = 'repertorio-metro-pro-v1';
  let caja = null, volverFn = null, cfg = limpiar(leer(CLAVE)), ctx = null, reloj = null, cuadro = 0, bloqueo = null, marcas = [];
  let masAbierto = false, sonando = false, i = 0, sig = 0, cola = [], luz = -1;
  const FUERZA = { 3: 1, 2: 0.7, 1: 0.45, 0.5: 0.2 };

  function clic(t, f, sub) {
    const o = ctx.createOscillator(), g = ctx.createGain(), v = FUERZA[f] * cfg.vol;
    const base = cfg.sonido === 'campana' ? [880, 1320] : cfg.sonido === 'madera' ? [700, 1100] : [1000, 1500];
    o.type = cfg.sonido === 'clic' ? 'square' : cfg.sonido === 'madera' ? 'triangle' : 'sine';
    o.frequency.value = sub ? base[0] * 0.8 : f === 3 ? base[1] : base[0];
    const largo = cfg.sonido === 'campana' ? 0.35 : cfg.sonido === 'madera' ? 0.06 : 0.04;
    g.gain.setValueAtTime(0.0001, t); g.gain.exponentialRampToValueAtTime(Math.max(0.0002, v * (cfg.sonido === 'clic' ? 0.35 : 0.8)), t + 0.002); g.gain.exponentialRampToValueAtTime(0.0001, t + largo);
    o.connect(g); g.connect(ctx.destination); o.start(t); o.stop(t + largo + 0.02);
  }
  function paso() {
    while (sig < ctx.currentTime + 0.12) {
      const p = plan(cfg, i);
      if (p.fuerza > 0) clic(sig, p.fuerza, p.sub > 0);
      cola.push({ t: sig, p }); sig += p.dur; i++;
    }
  }
  function dibujar() {
    cuadro = requestAnimationFrame(dibujar);
    if (!ctx) return;
    while (cola.length && cola[0].t <= ctx.currentTime) {
      const { p } = cola.shift();
      if (p.sub === 0 && p.tiempo !== luz) { luz = p.tiempo; encender(p); }
    }
  }
  function encender(p) {
    caja.querySelectorAll('.mp-tiempo').forEach((b, k) => b.classList.toggle('ahora', k === p.tiempo));
    const bpm = caja.querySelector('#mp-bpm'); if (cfg.entrena && bpm) bpm.textContent = String(p.bpm);
    const c = caja.querySelector('#mp-compas-n'); if (c) c.textContent = 'Compás ' + (p.compas + 1);
  }
  async function pedirBloqueo() { try { if (navigator.wakeLock && !bloqueo) { bloqueo = await navigator.wakeLock.request('screen'); bloqueo.addEventListener('release', () => { bloqueo = null; }); } } catch (e) { /* sin bloqueo de pantalla: no pasa nada */ } }
  function soltarBloqueo() { try { if (bloqueo) bloqueo.release(); } catch (e) { /* nada */ } bloqueo = null; }
  function iniciar() {
    if (sonando) return;
    try { ctx = ctx || new (raiz.AudioContext || raiz.webkitAudioContext)(); if (ctx.resume) ctx.resume(); } catch (e) { return; }
    i = 0; cola = []; luz = -1; sig = ctx.currentTime + 0.08; sonando = true;
    reloj = setInterval(paso, 25); paso(); cuadro = requestAnimationFrame(dibujar); pedirBloqueo(); pintar();
  }
  function parar() {
    if (reloj) clearInterval(reloj); reloj = null; cancelAnimationFrame(cuadro); cola = []; luz = -1;
    const era = sonando; sonando = false; soltarBloqueo(); if (era && caja && caja.querySelector('#mp-play')) pintar();
  }
  function cambiar(cambios) {
    const antes = cfg.compas; cfg = limpiar({ ...cfg, ...cambios });
    if (cambios.compas && cambios.compas !== antes) cfg.acentos = acentosPor(COMPASES[cfg.compas]);
    guardar(CLAVE, cfg);
    if (sonando && (cambios.compas || cambios.sub)) { i = 0; cola = []; luz = -1; }   // otro compás o subdivisión: se vuelve a contar desde el uno
    pintar();
  }
  const sigAcento = a => (a === 3 ? 2 : a === 2 ? 1 : a === 1 ? 0 : 3);
  const chips = (id, opciones, activo, fn, etiqueta) => el('div', { className: 'mp-chips', id, rol: 'group', 'aria-label': etiqueta },
    ...opciones.map(([v, t]) => el('button', { type: 'button', 'aria-pressed': String(String(v) === String(activo)), onclick: () => fn(v) }, t)));

  function pintar() {
    const t = COMPASES[cfg.compas], y = caja.scrollTop;
    const unidad = cfg.compas.endsWith('/8') ? 'corchea' : 'negra';
    const cuerpo = el('div', { className: 'ccuerpo mp', 'data-metro': '1' },
      el('div', { className: 'mp-cab' },
        el('div', { className: 'mp-bpm-caja' },
          el('button', { type: 'button', className: 'mp-paso', id: 'mp-m5', 'aria-label': 'Bajar 5', onclick: () => cambiar({ bpm: cfg.bpm - 5 }) }, '−5'),
          el('div', { className: 'mp-bpm-num' }, el('span', { id: 'mp-bpm', className: 'mp-bpm' }, String(cfg.bpm)), el('span', { className: 'a' }, nombreTempo(cfg.bpm) + ' · ' + unidad + ' = bpm')),
          el('button', { type: 'button', className: 'mp-paso', id: 'mp-p5', 'aria-label': 'Subir 5', onclick: () => cambiar({ bpm: cfg.bpm + 5 }) }, '+5')),
        el('input', { type: 'range', id: 'mp-rango', min: String(MIN), max: String(MAX), value: String(cfg.bpm), 'aria-label': 'Tempo', oninput: e => { cfg = limpiar({ ...cfg, bpm: e.target.value }); const n = caja.querySelector('#mp-bpm'); if (n) n.textContent = String(cfg.bpm); }, onchange: () => cambiar({}) }),
        el('div', { className: 'mp-fino' }, el('button', { type: 'button', id: 'mp-m1', onclick: () => cambiar({ bpm: cfg.bpm - 1 }) }, '−1'),
          el('button', { type: 'button', id: 'mp-tap', className: 'mp-tapb', onclick: () => { const b = tap(marcas, Date.now()); if (b) cambiar({ bpm: b }); } }, 'Tap tempo'),
          el('button', { type: 'button', id: 'mp-p1', onclick: () => cambiar({ bpm: cfg.bpm + 1 }) }, '+1'))),
      el('div', { className: 'mp-tiempos', id: 'mp-tiempos', rol: 'group', 'aria-label': 'Acento de cada tiempo (toca para cambiar)' },
        ...cfg.acentos.map((a, k) => el('button', { type: 'button', className: 'mp-tiempo a' + a, 'aria-label': 'Tiempo ' + (k + 1) + ': ' + ['mudo', 'suave', 'medio', 'fuerte'][a] + ' (toca para cambiar)', onclick: () => { const ac = [...cfg.acentos]; ac[k] = sigAcento(ac[k]); cambiar({ acentos: ac }); } }, String(k + 1)))),
      el('p', { className: 'a mp-nota', id: 'mp-compas-n' }, t + ' tiempos · toca un número para cambiar su fuerza'),
      chips('mp-compas', Object.keys(COMPASES).map(c => [c, c]), cfg.compas, v => cambiar({ compas: v }), 'Compás'),
      el('div', { className: 'mp-doble' },
        chips('mp-sub', Object.entries(SUBS), cfg.sub, v => cambiar({ sub: Number(v) }), 'Subdivisión'),
        el('label', { className: 'mp-swing' + (cfg.sub === 2 ? '' : ' off') }, el('span', {}, 'Swing ' + cfg.swing + '%'),
          el('input', { type: 'range', id: 'mp-swing', min: '50', max: '75', value: String(cfg.swing), disabled: cfg.sub !== 2, 'aria-label': 'Swing', onchange: e => cambiar({ swing: e.target.value }) }))),
      el('details', { className: 'mp-mas' + (cfg.entrena ? ' activo' : ''), id: 'mp-mas', open: masAbierto, ontoggle: e => { masAbierto = e.target.open; } },
        el('summary', {}, el('span', { className: 'mp-mas-t' }, 'Entrenador y sonido'),
          el('span', { className: 'mp-estado' + (cfg.entrena ? ' on' : '') }, cfg.entrena ? 'Entrenador activo · +' + cfg.suma + ' cada ' + cfg.cada : 'Entrenador apagado'),
          el('span', { className: 'mp-flecha', 'aria-hidden': 'true' }, '⌄')),
        el('button', { type: 'button', className: 'mp-interruptor', id: 'mp-ent', rol: 'switch', 'aria-checked': String(cfg.entrena), onclick: () => cambiar({ entrena: !cfg.entrena }) },
          el('span', { className: 'mp-palanca' }), el('span', {}, 'Subir el tempo solo: ' + (cfg.entrena ? 'activado' : 'apagado'))),
        el('div', { className: 'mp-ent' + (cfg.entrena ? '' : ' off') },
          num('mp-cada', 'cada', cfg.cada, 1, 32, 'compases', v => cambiar({ cada: v })), num('mp-suma', 'sube', cfg.suma, 1, 20, 'bpm', v => cambiar({ suma: v })), num('mp-tope', 'hasta', cfg.tope, MIN, MAX, 'bpm', v => cambiar({ tope: v }))),
        chips('mp-sonido', [['clic', 'Clic'], ['madera', 'Madera'], ['campana', 'Campana']], cfg.sonido, v => { cambiar({ sonido: v }); }, 'Sonido'),
        el('label', { className: 'mp-vol' }, el('span', {}, 'Volumen'), el('input', { type: 'range', id: 'mp-vol', min: '10', max: '100', value: String(Math.round(cfg.vol * 100)), 'aria-label': 'Volumen', oninput: e => { cfg.vol = Math.min(1, Math.max(0.1, e.target.value / 100)); }, onchange: () => cambiar({}) })),
        el('p', { className: 'a' }, 'Si no suena en el iPhone: sube el volumen y revisa el interruptor lateral de silencio.')),
      el('div', { className: 'mp-dock' }, el('button', { type: 'button', className: 'primario', id: 'mp-play', onclick: () => (sonando ? parar() : iniciar()) }, sonando ? 'Parar' : 'Empezar')));
    const barra = el('div', { className: 'cbarra' }, el('button', { type: 'button', title: 'Volver a Practicar', onclick: () => { parar(); volverFn(); } }, '← Practicar'), el('span', { className: 'ctitulo visto' }, 'Metrónomo'));
    caja.replaceChildren(barra, cuerpo); caja.scrollTop = y;
  }
  function num(id, etq, v, min, max, unidad, fn) {
    return el('label', { className: 'mp-num' }, el('span', {}, etq), el('input', { type: 'number', id, inputMode: 'numeric', min: String(min), max: String(max), value: String(v), 'aria-label': etq + ' ' + unidad, onchange: e => fn(e.target.value) }), el('span', { className: 'a' }, unidad));
  }
  raiz.MetronomoPro.abrir = (c, volver) => { caja = c; volverFn = volver; cfg = limpiar(leer(CLAVE)); pintar(); caja.focus({ preventScroll: true }); };
  raiz.MetronomoPro.atras = () => { parar(); return false; };
  document.addEventListener('visibilitychange', () => { if (document.hidden) parar(); else if (sonando) pedirBloqueo(); });
})(typeof window !== 'undefined' ? window : globalThis);
