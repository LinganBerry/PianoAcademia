// TimerPiano dentro de la app: un apartado propio y a pantalla completa para practicar en bloques cortos y mezclados
// (solfeo, Hanon, canción a oído, repertorio). Inicio con minutos por área, sesión inmersiva con anillo, cuenta de 3, metrónomo,
// descanso de estiramiento y modo foco, resumen al terminar, meta de la semana, progreso y mapa de calor.
// Lo que no usa el DOM (racha, semana, mapa de días, mensajes) vive arriba y se prueba en test/timerpiano-prueba.mjs.
// Las sesiones se guardan con RepertorioTimer.registrar, así Practicar y la racha las cuentan igual que siempre.
(function (raiz) {
  'use strict';
  const T = raiz.Temporizador;                                   // partir minutos y mezclar bloques (ya probado)
  const BASE = [
    { id: 'solfeo', label: 'Solfeo', hint: 'Lectura y ritmo', color: '#2ef2e0' },
    { id: 'hanon', label: 'Hanon', hint: 'Técnica de dedos', color: '#ff8a3d' },
    { id: 'oido', label: 'Canción a oído', hint: 'Sacar de oído', color: '#ff3d81' },
    { id: 'thompson', label: 'John Thompson', hint: 'Repertorio', color: '#a98bff' }
  ];
  const IDS = BASE.map(a => a.id), IDX = Object.fromEntries(IDS.map((id, i) => [id, i]));
  const MAX_NOMBRE = 24, MAX_HINT = 40, COLOR = /^#[0-9a-f]{6}$/i;
  const MAX_MIN = 120, PASO = 5, BLOQUES = [3, 5, 10], PASO_META = 30, META_MIN = 30, META_MAX = 1200, BPM_MIN = 30, BPM_MAX = 240;
  const MIN_RACHA = 60, PAUSA_CADA = 20 * 60, DESCANSO = 60;
  const DIAS = ['Do', 'Lu', 'Ma', 'Mi', 'Ju', 'Vi', 'Sá'];

  const pad = n => String(n).padStart(2, '0');
  const clave = (d = new Date()) => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
  const suma = v => (Array.isArray(v) ? v.reduce((a, b) => a + b, 0) : 0);
  const vacio = () => [0, 0, 0, 0];
  const mmss = s => { s = Math.max(0, Math.ceil(s)); return pad(Math.floor(s / 60)) + ':' + pad(s % 60); };
  const mins = s => Math.round(s / 60);
  const dur = s => { const m = mins(s); return m < 60 ? m + ' min' : Math.floor(m / 60) + ' h ' + pad(m % 60); };   // 45 min · 1 h 05
  const acotar = (n, a, b) => Math.max(a, Math.min(b, n));

  // ---------- lógica sin DOM ----------
  /** Suma por día: { "2026-12-07": [s, h, o, t] } desde las sesiones guardadas (+ los totales que ya traía el aparato, si los hay). */
  function historial(sesiones, base) {
    const out = {};
    for (const [f, d] of Object.entries(base || {})) if (Array.isArray(d) && d.length === 4) out[f] = d.slice();
    for (const s of sesiones || []) {
      if (!s || !Array.isArray(s.d) || s.d.length !== 4) continue;
      const x = out[s.f] || (out[s.f] = vacio());
      s.d.forEach((n, i) => { x[i] += n; });
    }
    return out;
  }
  const segDia = (h, f) => suma(h[f]);
  /** Racha con perdón: un solo día sin practicar no la rompe (hacen falta dos seguidos). Si hoy aún no practicas, no cuenta como fallo. */
  function racha(h, hoy = new Date()) {
    const d = new Date(hoy.getFullYear(), hoy.getMonth(), hoy.getDate());
    if (segDia(h, clave(d)) < MIN_RACHA) d.setDate(d.getDate() - 1);
    let n = 0, fallos = 0;
    while (fallos < 2) {
      if (segDia(h, clave(d)) >= MIN_RACHA) { n++; fallos = 0; } else fallos++;
      d.setDate(d.getDate() - 1);
    }
    return n;
  }
  /** Últimos `n` días, el más antiguo primero; el último es hoy. */
  const ultimosDias = (n, hoy = new Date()) => Array.from({ length: n }, (_, i) => {
    const d = new Date(hoy.getFullYear(), hoy.getMonth(), hoy.getDate() - (n - 1 - i));
    return { key: clave(d), label: DIAS[d.getDay()], hoy: i === n - 1 };
  });
  const lunes = (hoy = new Date()) => { const x = new Date(hoy.getFullYear(), hoy.getMonth(), hoy.getDate()); x.setDate(x.getDate() - ((x.getDay() + 6) % 7)); return x; };
  function segundosSemana(h, hoy = new Date()) {
    const ini = lunes(hoy); let t = 0;
    for (let i = 0; i < 7; i++) { const d = new Date(ini); d.setDate(ini.getDate() + i); t += segDia(h, clave(d)); }
    return t;
  }
  /** Los días del mapa de calor: semanas completas (lunes a domingo), la última es la actual. */
  function mapaDias(semanas = 13, hoy = new Date()) {
    const k = clave(hoy), ini = lunes(hoy); ini.setDate(ini.getDate() - 7 * (semanas - 1));
    return Array.from({ length: semanas * 7 }, (_, i) => { const d = new Date(ini); d.setDate(ini.getDate() + i); const key = clave(d); return { key, futuro: key > k }; });
  }
  /** 0 = nada, 1 = menos de 10 min, 2 = menos de 25, 3 = menos de 45, 4 = 45 o más. */
  const nivelDia = seg => { const m = seg / 60; return m < 1 ? 0 : m < 10 ? 1 : m < 25 ? 2 : m < 45 ? 3 : 4; };
  /** El área más descuidada de los últimos 7 días, o null si hay poco que comparar (menos de 30 min) o ninguna destaca. */
  function areaDescuidada(h, hoy = new Date()) {
    const por = vacio();
    for (const d of ultimosDias(7, hoy)) (h[d.key] || vacio()).forEach((n, i) => { por[i] += n; });
    const total = suma(por); if (total < 30 * 60) return null;
    let peor = 0; por.forEach((n, i) => { if (n < por[peor]) peor = i; });
    return por[peor] < (total / IDS.length) * 0.5 ? IDS[peor] : null;
  }
  /** Una personalización limpia: texto sin pasarse de largo y color #rrggbb; lo demás se descarta (vuelve al valor de fábrica). */
  function limpiarArea(x) {
    const o = {};
    if (!x || typeof x !== 'object' || Array.isArray(x)) return o;
    if (typeof x.label === 'string') { const t = x.label.trim().slice(0, MAX_NOMBRE); if (t) o.label = t; }
    if (typeof x.hint === 'string') { const t = x.hint.trim().slice(0, MAX_HINT); if (t) o.hint = t; }
    if (typeof x.color === 'string' && COLOR.test(x.color)) o.color = x.color.toLowerCase();
    return o;
  }
  function limpiarAreas(x) {
    const out = {};
    if (!x || typeof x !== 'object' || Array.isArray(x)) return out;
    for (const id of IDS) { const c = limpiarArea(x[id]); if (Object.keys(c).length) out[id] = c; }
    return out;
  }
  const mezclarAreas = over => BASE.map(a => ({ ...a, ...limpiarArea(over && over[a.id]) }));
  const planDe = bloques => { const p = vacio(); for (const b of bloques) p[IDX[b.area]] += b.seg; return p; };
  function mensajeFin(pct, total, run) {
    if (total === 0) return { titulo: 'Sin minutos hoy', texto: 'No alcanzaste a practicar esta vez. Mañana lo retomas.' };
    if (pct >= 100) return { titulo: '¡Sesión completa!', texto: run >= 3 ? `Cumpliste todo y ya llevas ${run} días seguidos.` : 'Cumpliste todo lo que planeaste.' };
    if (pct >= 70) return { titulo: '¡Gran sesión!', texto: 'Casi todo hecho. Eso es constancia.' };
    return { titulo: 'Buen avance', texto: 'Cada minuto suma. Lo importante es volver mañana.' };
  }
  /** Un arco por área en el anillo final, del tamaño de lo practicado frente a lo planeado. */
  function arcos(hechos, plan, R = 46) {
    const C = 2 * Math.PI * R, GAP = 2, base = Math.max(suma(plan), suma(hechos), 1); let acc = 0;
    return IDS.map((id, i) => ({ id, i, hecho: hechos[i] || 0 })).filter(a => a.hecho > 0).map(a => {
      const trozo = (a.hecho / base) * C, arco = { id: a.id, len: Math.max(0, trozo - GAP), off: acc ? -acc : 0, C };
      acc += trozo; return arco;
    });
  }
  /** "#plan=solfeo-5,oido-5" (lo que sugiere otra pantalla) -> minutos por área; solo áreas conocidas y de 5 en 5 hasta 120. */
  function leerPlan(hash) {
    const m = /^#plan=([a-z0-9,-]{1,100})$/.exec(String(hash || '')); if (!m) return null;
    const plan = {};
    for (const parte of m[1].split(',')) {
      const [id, n] = parte.split('-');
      if (!IDS.includes(id) || !/^\d{1,3}$/.test(n || '')) continue;
      const min = Number(n); if (min > MAX_MIN || min % PASO !== 0) continue;
      plan[id] = min;
    }
    return Object.keys(plan).length ? plan : null;
  }

  const api = { BASE, IDS, MAX_MIN, PASO, BLOQUES, historial, racha, ultimosDias, lunes, segundosSemana, mapaDias, nivelDia, areaDescuidada, limpiarArea, limpiarAreas, mezclarAreas, planDe, mensajeFin, arcos, leerPlan, mmss, mins, dur, clave, suma };
  raiz.TimerPiano = api;
  if (typeof document === 'undefined') return;

  // ---------- ayudas de pantalla ----------
  const { leer, guardar, } = raiz.RepertorioLocal;
  const $ = id => document.getElementById(id);
  const el = (tag, props = {}, ...kids) => {
    const n = document.createElement(tag);
    for (const [k, v] of Object.entries(props)) k === 'rol' ? n.setAttribute('role', v) : (k.includes('-') || k === 'for') ? n.setAttribute(k, v) : (n[k] = v);
    n.append(...kids.flat().filter(k => k != null && k !== false));
    return n;
  };
  const NS = 'http://www.w3.org/2000/svg';
  const svgEl = (tag, attrs = {}, ...kids) => { const n = document.createElementNS(NS, tag); for (const [k, v] of Object.entries(attrs)) n.setAttribute(k, v); n.append(...kids); return n; };
  const icono = (trazos, size = 20) => svgEl('svg', { width: size, height: size, viewBox: '0 0 24 24', fill: 'none', stroke: 'currentColor', 'stroke-width': 2, 'stroke-linecap': 'round', 'stroke-linejoin': 'round', 'aria-hidden': 'true' },
    ...trazos.map(t => (typeof t === 'string' ? svgEl('path', { d: t }) : svgEl(t[0], t[1]))));
  const IC = {
    atras: ['M15 18l-6-6 6-6'],
    sol: [['circle', { cx: 12, cy: 12, r: 4 }], 'M12 2v2M12 20v2M4.93 4.93l1.41 1.41M17.66 17.66l1.41 1.41M2 12h2M20 12h2M4.93 19.07l1.41-1.41M17.66 6.34l1.41-1.41'],
    luna: ['M21 12.8A9 9 0 1 1 11.2 3a7 7 0 0 0 9.8 9.8z'],
    sonido: ['M11 5 6 9H3v6h3l5 4V5z', 'M15.5 8.5a5 5 0 0 1 0 7M18.5 5.5a9 9 0 0 1 0 13'],
    mudo: ['M11 5 6 9H3v6h3l5 4V5z', 'm16 9 5 6m0-6-5 6'],
    lapiz: ['M12 20h9M16.5 3.5a2.1 2.1 0 0 1 3 3L7 19l-4 1 1-4z'],
    ojo: ['M2 12s3.5-7 10-7 10 7 10 7-3.5 7-10 7S2 12 2 12z', ['circle', { cx: 12, cy: 12, r: 3 }]]
  };
  const vib = p => { try { if (navigator.vibrate) navigator.vibrate(p); } catch (e) { /* sin vibración */ } };
  const reducido = () => { try { return matchMedia('(prefers-reduced-motion: reduce)').matches; } catch (e) { return false; } };

  // ---------- sonido: el piano y las campanas de TimerPiano (todo sintetizado, sin archivos) ----------
  const A = (() => {
    let ctx = null, master = null, reverb = null;
    const impulso = (c, seg = 1.8, caida = 3) => {              // ruido que se apaga solo: suena a salita
      const largo = Math.floor(c.sampleRate * seg), buf = c.createBuffer(2, largo, c.sampleRate);
      for (let ch = 0; ch < 2; ch++) { const d = buf.getChannelData(ch); for (let i = 0; i < largo; i++) d[i] = (Math.random() * 2 - 1) * Math.pow(1 - i / largo, caida); }
      return buf;
    };
    function init() {
      try {
        if (!ctx) {
          const AC = window.AudioContext || window.webkitAudioContext; if (!AC) return null;
          ctx = new AC();
          const comp = ctx.createDynamicsCompressor(); comp.threshold.value = -18; comp.ratio.value = 4; comp.connect(ctx.destination);
          master = ctx.createGain(); master.gain.value = 0.9; master.connect(comp);
          const conv = ctx.createConvolver(); conv.buffer = impulso(ctx);
          reverb = ctx.createGain(); reverb.gain.value = 0.28; reverb.connect(conv); conv.connect(comp);
        }
        if (ctx.state === 'suspended') ctx.resume().catch(() => {});
        return ctx;
      } catch (e) { ctx = null; return null; }
    }
    const midi = n => 440 * Math.pow(2, (n - 69) / 12);
    const PENTA = [72, 74, 76, 79, 81, 84, 86, 88];               // todo lo que se toque al azar suena bien junto
    const MOTIVO = { solfeo: [72, 79], hanon: [74, 81], oido: [76, 84], thompson: [79, 86] };   // la "firma" de dos notas de cada área
    function nota(freq, en, dur, vol, voz) {
      const c = init(); if (!c) return;
      const parciales = voz === 'campana'
        ? [{ m: 1, g: 1, d: 1 }, { m: 2.76, g: 0.35, d: 0.7 }, { m: 5.4, g: 0.15, d: 0.4 }]
        : [{ m: 1, g: 1, d: 1 }, { m: 2, g: 0.42, d: 0.6 }, { m: 3, g: 0.18, d: 0.4 }, { m: 4.01, g: 0.08, d: 0.25 }];
      for (const p of parciales) {
        const o = c.createOscillator(), g = c.createGain(), t = c.currentTime + en;
        o.type = 'sine'; o.frequency.value = freq * p.m;
        g.gain.setValueAtTime(0.0001, t); g.gain.exponentialRampToValueAtTime(vol * p.g, t + 0.006); g.gain.exponentialRampToValueAtTime(0.0001, t + dur * p.d);
        o.connect(g); g.connect(master); g.connect(reverb); o.start(t); o.stop(t + dur * p.d + 0.05);
      }
    }
    function clic(freq, vol) {                                      // clic seco y corto, como un metrónomo de madera
      const c = init(); if (!c) return;
      const t = c.currentTime, o = c.createOscillator(), g = c.createGain();
      o.type = 'triangle'; o.frequency.setValueAtTime(freq * 1.6, t); o.frequency.exponentialRampToValueAtTime(freq, t + 0.03);
      g.gain.setValueAtTime(vol, t); g.gain.exponentialRampToValueAtTime(0.0001, t + 0.07);
      o.connect(g); g.connect(master); o.start(t); o.stop(t + 0.1);
    }
    return {
      init,
      silenciar() { if (!ctx) return; const c = ctx; ctx = master = reverb = null; c.close().catch(() => {}); },
      paso(step) { const i = Number.isFinite(step) ? Math.round(step) : 0; nota(midi(PENTA[acotar(i % PENTA.length, 0, PENTA.length - 1)]), 0, 0.5, 0.11); },
      tap() { clic(1400, 0.07); },
      mezcla() { Array.from({ length: 5 }, () => Math.floor(Math.random() * PENTA.length)).forEach((n, i) => nota(midi(PENTA[n]), i * 0.055, 0.35, 0.08)); },
      inicio() { [60, 67, 72, 76].forEach((n, i) => nota(midi(n), i * 0.09, 1.1, 0.16)); },
      bloque(area) { const [a, b] = MOTIVO[area] || MOTIVO.solfeo; nota(midi(a), 0, 0.9, 0.17); nota(midi(b), 0.14, 1.3, 0.17, 'campana'); },
      cuenta(n) { clic(900 + (4 - n) * 220, 0.1); },                // 3, 2, 1 con el tono que sube
      pausa() { nota(midi(79), 0, 0.5, 0.12); nota(midi(72), 0.1, 0.7, 0.12); },
      reanuda() { nota(midi(72), 0, 0.5, 0.12); nota(midi(79), 0.1, 0.7, 0.12); },
      fin() { [72, 76, 79, 84, 88].forEach((n, i) => nota(midi(n), i * 0.11, 1.8, 0.15, 'campana')); [60, 67, 76].forEach(n => nota(midi(n), 0.6, 2.6, 0.1)); },
      // Metrónomo 4/4 programado sobre el reloj de audio (no sobre setTimeout), así no se desfasa. Devuelve la función que lo detiene.
      metronomo(getBpm) {
        const c = init(); if (!c) return () => {};
        let tiempo = 0, siguiente = c.currentTime + 0.08;
        const id = setInterval(() => {
          while (ctx && siguiente < ctx.currentTime + 0.15) {
            const acento = tiempo % 4 === 0, t = siguiente, o = ctx.createOscillator(), g = ctx.createGain();
            o.type = 'triangle'; o.frequency.setValueAtTime(acento ? 1500 : 1000, t);
            g.gain.setValueAtTime(acento ? 0.5 : 0.32, t); g.gain.exponentialRampToValueAtTime(0.0001, t + 0.05);
            o.connect(g); g.connect(master); o.start(t); o.stop(t + 0.08);
            siguiente += 60 / acotar(getBpm(), BPM_MIN, BPM_MAX); tiempo++;
          }
        }, 25);
        return () => clearInterval(id);
      }
    };
  })();

  // ---------- lo guardado en este aparato ----------
  const PREF = 'repertorio-timerpiano-v1', SES = 'repertorio-timerpiano-ses', CLAVE_T = 'repertorio-timer-totales-v1', VIEJO = 'repertorio-temporizador-pref';
  let P = null;
  function cargarPref() {
    const g = leer(PREF, null), p = g && typeof g === 'object' && !Array.isArray(g) ? g : {};
    const v = leer(VIEJO, null), vm = v && typeof v === 'object' && v.minutos && !p.minutos ? v : null;     // lo que ya tenías en el temporizador anterior
    const m = T.limpiarMinutos(p.minutos || (vm && vm.minutos) || { solfeo: 10, hanon: 10, oido: 10, thompson: 10 });
    P = {
      minutos: T.totalMin(m) ? m : T.limpiarMinutos({ solfeo: 10, hanon: 10, oido: 10, thompson: 10 }),
      bloque: BLOQUES.includes(p.bloque) ? p.bloque : (vm && BLOQUES.includes(vm.bloque) ? vm.bloque : 5),
      sonido: p.sonido !== false, tema: p.tema === 'claro' ? 'claro' : 'noche',
      bpm: acotar(Math.round(Number(p.bpm)) || 80, BPM_MIN, BPM_MAX), meta: acotar(Math.round(Number(p.meta)) || 150, META_MIN, META_MAX),
      areas: limpiarAreas(p.areas)
    };
  }
  const guardarP = () => guardar(PREF, P);
  const areas = () => mezclarAreas(P.areas), area = id => areas()[IDX[id]];
  function hist() {
    let ses = [], base = null;
    try { const RT = raiz.RepertorioTimer; ses = RT.estado().ses; const t = RT.limpiarTotales(leer(CLAVE_T, null)); base = t && t.dias; } catch (e) { /* sin historial todavía */ }
    return historial(ses, base);
  }

  // ---------- la capa ----------
  const caja = el('div', { id: 'timer', hidden: true, tabIndex: -1, 'aria-modal': 'true', 'aria-label': 'TimerPiano' });
  document.body.append(caja);
  let vista = 'inicio', S = null, reloj = null, detenerMet = null, candado = null, tituloOriginal = document.title, origenFoco = null, R = {}, V = {};

  async function pedirPantalla() { try { if (navigator.wakeLock && !candado) { candado = await navigator.wakeLock.request('screen'); candado.addEventListener('release', () => { candado = null; }); } } catch (e) { candado = null; } }
  function soltarPantalla() { try { if (candado) candado.release(); } catch (e) { /* nada */ } candado = null; }

  /** Botón que suma una vez al tocar y repite rápido si lo mantienes apretado. */
  function botonRepetir(b, paso) {
    let t = null, r = null, sostenido = false;
    const parar = () => { clearTimeout(t); clearInterval(r); t = r = null; };
    b.addEventListener('pointerdown', () => { sostenido = false; parar(); t = setTimeout(() => { sostenido = true; paso(); r = setInterval(paso, 140); }, 420); });
    b.addEventListener('pointerup', () => { const s = sostenido; parar(); sostenido = false; if (!s) paso(); });
    for (const ev of ['pointercancel', 'pointerleave']) b.addEventListener(ev, () => { parar(); sostenido = false; });
    b.addEventListener('click', e => { if (e.detail === 0) paso(); });                       // con teclado
    b.addEventListener('contextmenu', e => e.preventDefault());
    return b;
  }
  const botonIcono = (trazos, etiqueta, alTocar, extra = '') => el('button', { type: 'button', className: 'tm-ib ' + extra, 'aria-label': etiqueta, onclick: alTocar }, icono(trazos));

  // ---------- INICIO ----------
  function pintarInicio() {
    vista = 'inicio'; parar(); S = null; R = {};
    caja.dataset.tm = P.tema; caja.classList.remove('tm-en-sesion');
    document.title = tituloOriginal;
    const AR = areas(), h = hist(), run = racha(h), sug = areaDescuidada(h);
    R.bloques = T.armarBloques(P.minutos, P.bloque);

    const cab = el('header', { className: 'tm-cab' },
      botonIcono(IC.atras, 'Volver', () => history.back()),
      el('h1', { className: 'tm-marca' }, 'TimerPiano'),
      el('div', { className: 'tm-iconos' },
        botonIcono(P.tema === 'claro' ? IC.luna : IC.sol, P.tema === 'claro' ? 'Cambiar a modo noche' : 'Cambiar a modo claro', () => { P.tema = P.tema === 'claro' ? 'noche' : 'claro'; guardarP(); pintarInicio(); }),
        botonIcono(P.sonido ? IC.sonido : IC.mudo, P.sonido ? 'Sonido activado' : 'Sonido desactivado', () => { P.sonido = !P.sonido; guardarP(); if (P.sonido) { A.init(); A.tap(); } pintarInicio(); }, '')));

    R.total = el('span', { className: 'tm-num' }, '0');
    const resumen = el('section', { className: 'tm-resumen' },
      el('div', {}, el('p', { className: 'tm-dim' }, 'Hoy practicas'), el('p', { className: 'tm-grande' }, R.total, el('span', { className: 'tm-min' }, 'min'))),
      run > 0 ? el('span', { className: 'tm-pildora tm-num' }, el('span', { 'aria-hidden': 'true' }, '🔥'), ' Racha ', el('b', {}, String(run))) : null);

    const aviso = sug ? (() => { const a = AR[IDX[sug]]; return el('div', { className: 'tm-aviso tm-vidrio' },
      el('p', {}, el('b', { style: `color: ${tinta(a.color)}` }, a.label), ' ', el('span', { className: 'tm-dim' }, 'va muy por debajo del resto esta semana.')),
      el('button', { type: 'button', className: 'tm-link', onclick: () => cambiar(sug, 10) }, '+10 min hoy')); })() : null;

    R.tarjetas = {};
    const tarjetas = el('section', { className: 'tm-areas', 'aria-label': 'Minutos por área' }, ...AR.map(a => {
      const pct = el('span', { className: 'tm-num' });
      const campo = el('input', { className: 'tm-campo tm-pozo tm-num', inputMode: 'numeric', pattern: '[0-9]*', 'aria-label': 'Minutos de ' + a.label, value: String(P.minutos[a.id]) });
      campo.addEventListener('focus', () => { requestAnimationFrame(() => { try { campo.select(); } catch (e) { /* nada */ } }); });
      campo.addEventListener('input', () => { campo.value = campo.value.replace(/\D/g, '').slice(0, 3); });
      const comprometer = () => { const n = parseInt(campo.value, 10); if (!Number.isNaN(n)) { P.minutos[a.id] = acotar(n, 0, MAX_MIN); guardarP(); vib(8); } campo.value = String(P.minutos[a.id]); refrescar(); };
      campo.addEventListener('blur', comprometer);
      campo.addEventListener('keydown', e => { if (e.key === 'Enter') campo.blur(); });
      const menos = botonRepetir(el('button', { type: 'button', className: 'tm-tecla tm-signo', 'aria-label': 'Menos minutos de ' + a.label }, '−'), () => cambiar(a.id, -PASO));
      const mas = botonRepetir(el('button', { type: 'button', className: 'tm-tecla tm-signo', 'aria-label': 'Más minutos de ' + a.label }, '+'), () => cambiar(a.id, PASO));
      const card = el('div', { className: 'tm-card tm-area' },
        el('span', { className: 'tm-barra', style: `background: ${a.color}` }),
        el('div', { className: 'tm-area-txt' },
          el('div', { className: 'tm-area-nom' }, el('p', { className: 'tm-serif' }, a.label), botonIcono(IC.lapiz, 'Editar ' + a.label, () => abrirHoja(a.id), 'tm-ib-s')),
          el('p', { className: 'tm-dim tm-chico' }, pct, a.hint)),
        el('div', { className: 'tm-ctrl' }, menos, el('div', { className: 'tm-campo-caja' }, campo, el('span', { className: 'tm-campo-min', 'aria-hidden': 'true' }, 'min')), mas));
      R.tarjetas[a.id] = { card, pct, campo, menos, mas, hint: a.hint };
      return card;
    }));

    const seg = el('div', { className: 'tm-seg tm-vidrio', rol: 'radiogroup' }, ...BLOQUES.map(n => el('button', { type: 'button', rol: 'radio', className: 'tm-num' + (P.bloque === n ? ' on' : ''), 'aria-checked': String(P.bloque === n),
      onclick: () => { if (P.bloque === n) return; vib(8); if (P.sonido) { A.init(); A.tap(); } P.bloque = n; guardarP(); R.bloques = T.armarBloques(P.minutos, P.bloque); refrescar(true); [...seg.children].forEach((b, k) => { b.classList.toggle('on', BLOQUES[k] === n); b.setAttribute('aria-checked', String(BLOQUES[k] === n)); }); } }, n + ' min')));
    R.barra = el('div', { className: 'tm-orden-barra', 'aria-hidden': 'true' });
    R.ordenTxt = el('p', { className: 'tm-dim tm-chico' });
    R.mezclar = el('button', { type: 'button', className: 'tm-link', onclick: () => { vib([10, 30, 10, 30, 10]); if (P.sonido) { A.init(); A.mezcla(); } R.bloques = T.armarBloques(P.minutos, P.bloque); pintarOrden(true); } }, 'Mezclar de nuevo');
    const orden = el('section', { className: 'tm-card tm-orden' },
      el('div', { className: 'tm-fila-entre' }, el('p', { className: 'tm-serif' }, 'Tu orden de hoy'), R.mezclar), R.barra, R.ordenTxt,
      el('details', { className: 'tm-dim tm-chico' }, el('summary', {}, '¿Por qué mezclar?'), el('p', {}, 'Mezclar se siente más difícil que repetir lo mismo. Es normal: esa dificultad es la que ayuda a recordarlo después.')));

    R.cta = el('button', { type: 'button', className: 'tm-cta tm-glow', onclick: iniciar }, 'Empezar');
    caja.replaceChildren(el('main', { className: 'tm-main' }, cab, resumen, aviso,
      tarjetas, el('section', { className: 'tm-bloque' }, el('p', { className: 'tm-et' }, 'Cambio de área cada'), seg), orden, metaCard(), progreso(h, AR), mapa(h)),
      el('div', { className: 'tm-pie' }, R.cta));
    refrescar(true); caja.scrollTop = 0;
  }
  const tinta = c => `color-mix(in srgb, ${c} var(--tm-mix, 100%), black)`;

  function cambiar(id, d) {
    const act = P.minutos[id], sig = acotar(act + d, 0, MAX_MIN); if (sig === act) return;
    P.minutos[id] = sig; guardarP(); vib(8);
    if (P.sonido) { A.init(); A.paso(sig / PASO); }
    R.bloques = T.armarBloques(P.minutos, P.bloque); refrescar();
  }
  /** Pone al día lo que depende de los minutos: el total, los %, los botones, la barra de orden y el botón de empezar. */
  function refrescar(todo) {
    const total = T.totalMin(P.minutos), AR = areas();
    R.total.textContent = String(total);
    for (const a of AR) {
      const t = R.tarjetas[a.id], m = P.minutos[a.id];
      t.card.classList.toggle('apagada', m <= 0);
      t.pct.textContent = m > 0 && total > 0 ? Math.round((m / total) * 100) + '% · ' : '';
      if (document.activeElement !== t.campo) t.campo.value = String(m);
      t.menos.classList.toggle('limite', m <= 0); t.mas.classList.toggle('limite', m >= MAX_MIN);
      t.menos.setAttribute('aria-disabled', String(m <= 0)); t.mas.setAttribute('aria-disabled', String(m >= MAX_MIN));
    }
    pintarOrden(!!todo);
    R.cta.textContent = 'Empezar · ' + total + ' min'; R.cta.disabled = R.bloques.length === 0;
  }
  /** La barra de bloques: un segmento por bloque, con el color de su área. Solo se anima lo que es nuevo (o todo al mezclar). */
  function pintarOrden(animarTodo) {
    const b = R.bloques, AR = areas(), hijos = [...R.barra.children];
    if (animarTodo) hijos.forEach(n => n.remove());
    const vivos = animarTodo ? [] : hijos;
    b.forEach((x, i) => {
      let n = vivos[i];
      if (!n) { n = el('div', { className: 'tm-seg-b' }); if (!reducido()) { n.classList.add('pop'); n.style.animationDelay = Math.min(i, 30) * 22 + 'ms'; } R.barra.append(n); }
      n.style.flexGrow = String(x.seg); n.style.background = AR[IDX[x.area]].color;
    });
    [...R.barra.children].slice(b.length).forEach(n => n.remove());
    R.ordenTxt.textContent = b.length ? b.length + (b.length === 1 ? ' bloque' : ' bloques') + ', sin repetir área seguida.' : 'Suma minutos a al menos un área.';
    R.mezclar.disabled = b.length < 2;
  }

  /** Meta de la semana (lunes a domingo): minutos hechos frente a la meta, con una barra que avanza. */
  function metaCard() {
    const hecho = Math.floor(segundosSemana(hist()) / 60);
    const num = el('p', { className: 'tm-meta-n tm-num' }), barra = el('div', { className: 'tm-fill' }), txt = el('p', { className: 'tm-dim tm-chico' });
    const pintar = () => {
      const pct = Math.min(1, hecho / P.meta);
      num.replaceChildren(String(hecho), el('span', { className: 'tm-dim' }, ' / ' + P.meta + ' min'));
      barra.style.transform = `scaleX(${pct})`;
      txt.textContent = hecho >= P.meta ? '¡Meta cumplida! Todo lo extra suma.' : `Te faltan ${P.meta - hecho} min. La semana empieza el lunes.`;
    };
    const mover = d => { P.meta = acotar(P.meta + d, META_MIN, META_MAX); guardarP(); vib(8); pintar(); };
    pintar();
    return el('section', { className: 'tm-card tm-meta', 'aria-label': 'Meta de la semana' },
      el('div', { className: 'tm-fila-entre' }, el('div', {}, el('p', { className: 'tm-et' }, 'Meta de la semana'), num),
        el('div', { className: 'tm-ctrl' }, el('button', { type: 'button', className: 'tm-tecla tm-signo', 'aria-label': 'Bajar la meta 30 minutos', onclick: () => mover(-PASO_META) }, '−'), el('button', { type: 'button', className: 'tm-tecla tm-signo', 'aria-label': 'Subir la meta 30 minutos', onclick: () => mover(PASO_META) }, '+'))),
      el('div', { className: 'tm-riel' }, barra), txt);
  }

  /** Tu semana: racha, minutos, días practicados, barras por día (apiladas por área) y minutos por área. */
  function progreso(h, AR) {
    const dias = ultimosDias(7), totales = dias.map(d => segDia(h, d.key)), maxSeg = Math.max(30 * 60, ...totales), semana = suma(totales);
    const porArea = AR.map((a, i) => ({ ...a, seg: dias.reduce((t, d) => t + ((h[d.key] || vacio())[i] || 0), 0) })), maxArea = Math.max(1, ...porArea.map(a => a.seg));
    const run = racha(h), activos = totales.filter(t => t >= 60).length, mejor = totales.reduce((bi, t, i) => (t > totales[bi] ? i : bi), 0);
    const titulo = el('h2', { className: 'tm-et tm-sec' }, 'Tu semana');
    if (semana === 0) {
      return el('section', { className: 'tm-prog', 'aria-label': 'Tu semana' }, titulo, el('div', { className: 'tm-vacio' },
        el('div', { className: 'tm-puntos-sem', 'aria-hidden': 'true' }, ...dias.map(d => el('div', {}, el('span', { className: 'tm-punto' + (d.hoy ? ' hoy' : '') }), el('span', { className: 'tm-dim tm-mini' + (d.hoy ? ' hoy' : '') }, d.label)))),
        el('p', { className: 'tm-fuerte' }, Object.keys(h).length ? 'Esta semana aún no practicas' : 'Completa tu primera sesión para empezar tu racha'),
        el('p', { className: 'tm-dim tm-chico' }, 'Aquí verás tus minutos por día y por área.')));
    }
    const stat = (n, t) => el('div', { className: 'tm-card tm-stat' }, el('p', { className: 'tm-stat-n tm-num' }, ...n), el('p', { className: 'tm-dim tm-chico' }, t));
    return el('section', { className: 'tm-prog', 'aria-label': 'Tu semana' }, titulo,
      el('div', { className: 'tm-trio' }, stat([run > 0 ? el('span', { 'aria-hidden': 'true' }, '🔥') : '', String(run)], run === 1 ? 'día de racha' : 'días de racha'), stat([dur(semana)], 'últimos 7 días'), stat([String(activos), el('span', { className: 'tm-dim tm-sub' }, '/7')], 'días practicados')),
      el('div', { className: 'tm-card tm-barras' },
        el('div', { className: 'tm-cols' }, ...dias.map((d, i) => {
          const col = h[d.key] ? AR.map((a, k) => ((h[d.key] || vacio())[k] > 0 ? el('div', { style: `flex-grow:${h[d.key][k]}; background:${a.color}` }) : null)) : [];
          return el('div', { className: 'tm-col' }, el('span', { className: 'tm-mini tm-num' + (i === mejor ? ' fuerte' : ' tm-dim') }, totales[i] > 0 ? String(mins(totales[i])) : ''),
            el('div', { className: 'tm-col-cuerpo' }, el('div', { className: 'tm-pila' + (d.hoy ? ' hoy' : ''), style: `height:${totales[i] > 0 ? Math.max((totales[i] / maxSeg) * 100, 6) + '%' : '4px'}`, 'aria-label': mins(totales[i]) + ' minutos' }, ...col)),
            el('span', { className: 'tm-mini' + (d.hoy ? ' hoy' : ' tm-dim') }, d.label));
        })),
        totales[mejor] > 0 ? el('p', { className: 'tm-dim tm-chico tm-mejor' }, 'Mejor día: ', el('b', {}, dias[mejor].hoy ? 'hoy' : dias[mejor].label), ' · ' + dur(totales[mejor])) : null),
      el('div', { className: 'tm-card tm-por-area' }, ...porArea.map(a => el('div', {},
        el('div', { className: 'tm-fila-entre tm-chico' }, el('span', { style: `color: ${tinta(a.color)}`, className: 'tm-fuerte' }, a.label), el('span', { className: 'tm-dim tm-num' }, el('b', { className: 'tm-fg' }, dur(a.seg)), ' · ' + Math.round((a.seg / semana) * 100) + '%')),
        el('div', { className: 'tm-riel' }, el('div', { className: 'tm-fill', style: `background:${a.color}; transform:scaleX(${a.seg / maxArea})` }))))));
  }

  /** Mapa de calor de los últimos 3 meses: un cuadro por día, más fuerte mientras más practicaste. */
  function mapa(h) {
    if (!Object.keys(h).length) return null;
    const dias = mapaDias(13), hechos = dias.filter(d => !d.futuro && segDia(h, d.key) >= 60).length, op = [0, 30, 50, 75, 100];
    const fondo = n => (n === 0 ? 'var(--tm-line)' : `color-mix(in srgb, var(--tm-gold) ${op[n]}%, transparent)`);
    return el('section', { className: 'tm-card tm-mapa', 'aria-label': 'Mapa de días practicados' },
      el('div', { className: 'tm-fila-entre' }, el('h2', { className: 'tm-et' }, 'Tus últimos 3 meses'), el('span', { className: 'tm-dim tm-chico tm-num' }, hechos + ' días')),
      el('div', { className: 'tm-rejilla', 'aria-hidden': 'true' }, ...dias.map(d => el('div', { title: d.futuro ? '' : `${d.key}: ${mins(segDia(h, d.key))} min`, style: `background:${d.futuro ? 'transparent' : fondo(nivelDia(segDia(h, d.key)))}; opacity:${d.futuro ? 0 : 1}` }))),
      el('div', { className: 'tm-leyenda tm-dim', 'aria-hidden': 'true' }, 'menos', ...[0, 1, 2, 3, 4].map(n => el('span', { style: `background:${fondo(n)}` })), 'más'));
  }

  /** Hoja de abajo para cambiar el nombre, la descripción y el color de un área. */
  function abrirHoja(id) {
    const a = area(id); let label = a.label, hint = a.hint;
    const cerrar = () => { guardarTextos(); fondo.classList.add('sale'); setTimeout(() => { fondo.remove(); pintarInicio(); }, 170); document.removeEventListener('keydown', tecla, true); };
    const tecla = e => { if (e.key === 'Escape') { e.preventDefault(); e.stopPropagation(); cerrar(); } };
    const poner = patch => { const act = { ...(P.areas[id] || {}) }; for (const [k, v] of Object.entries(patch)) { if (typeof v === 'string' && v.trim() === '') delete act[k]; else act[k] = v; } const l = limpiarArea(act); if (Object.keys(l).length) P.areas[id] = l; else delete P.areas[id]; guardarP(); };
    const guardarTextos = () => poner({ label, hint });
    const iN = el('input', { id: 'tm-nombre', className: 'tm-input', value: label, maxLength: MAX_NOMBRE }), iD = el('input', { id: 'tm-desc', className: 'tm-input', value: hint, maxLength: MAX_HINT });
    iN.addEventListener('input', () => { label = iN.value; }); iD.addEventListener('input', () => { hint = iD.value; });
    const COLORES = ['#2ef2e0', '#ff8a3d', '#ff3d81', '#a98bff', '#4ade80', '#facc15', '#60a5fa', '#f87171'];
    const marcar = () => { const c = area(id).color.toLowerCase(); [...muestras.children].forEach(b => { if (b.dataset.c) { b.setAttribute('aria-checked', String(b.dataset.c === c)); b.classList.toggle('on', b.dataset.c === c); } }); };
    const muestras = el('div', { className: 'tm-muestras', rol: 'radiogroup', 'aria-label': 'Color' }, ...COLORES.map(c => el('button', { type: 'button', rol: 'radio', className: 'tm-muestra', 'data-c': c, 'aria-label': 'Color ' + c, style: `background:${c}`, onclick: () => { poner({ color: c }); marcar(); } })));
    const otro = el('input', { type: 'color', className: 'tm-color', 'aria-label': 'Otro color', value: a.color }); otro.addEventListener('input', () => { poner({ color: otro.value }); marcar(); });
    muestras.append(otro); marcar();
    const hoja = el('div', { className: 'tm-hoja', rol: 'dialog', 'aria-modal': 'true', 'aria-label': 'Editar área' },
      el('div', { className: 'tm-fila-entre' }, el('h2', { className: 'tm-hoja-t' }, 'Editar área'), el('button', { type: 'button', className: 'tm-link', onclick: cerrar }, 'Listo')),
      el('label', { className: 'tm-et', for: 'tm-nombre' }, 'Nombre'), iN, el('label', { className: 'tm-et', for: 'tm-desc' }, 'Descripción'), iD, el('p', { className: 'tm-et' }, 'Color'), muestras,
      el('button', { type: 'button', className: 'tm-reset', onclick: () => { delete P.areas[id]; guardarP(); const f = BASE[IDX[id]]; label = f.label; hint = f.hint; iN.value = label; iD.value = hint; otro.value = f.color; marcar(); } }, 'Volver a los valores de fábrica'));
    hoja.addEventListener('click', e => e.stopPropagation());
    const fondo = el('div', { className: 'tm-fondo', onclick: cerrar }, hoja);
    caja.append(fondo); document.addEventListener('keydown', tecla, true); setTimeout(() => iN.focus({ preventScroll: true }), 60);
  }

  // ---------- SESIÓN ----------
  const restante = (now = Date.now()) => (S.estado === 'corre' && S.fin !== null ? Math.max(0, Math.ceil((S.fin - now) / 1000)) : S.resto);
  function parar() {
    clearInterval(reloj); reloj = null;
    if (S) { clearTimeout(S.tPre); clearTimeout(S.tDesc); }
    if (detenerMet) { detenerMet(); detenerMet = null; }
    soltarPantalla();
  }
  /** Lo que queda en este aparato por si se cierra la app a media sesión: al volver se retoma en pausa (el tiempo cerrado no cuenta). */
  let ultimoGuardado = 0;
  function guardarSesion() {
    if (!S) return;
    ultimoGuardado = Date.now();
    guardar(SES, { b: S.bloques, i: S.i, r: restante(), h: S.hechos, u: S.ultDescanso, t: ultimoGuardado });
  }
  const borrarSesion = () => guardar(SES, null);

  function iniciar() {
    const bloques = R.bloques; if (!bloques || !bloques.length) return;
    S = { bloques, i: 0, estado: 'pausa', fin: null, resto: bloques[0].seg, hechos: vacio(), pre: null, desc: null, foco: false, met: false, ultDescanso: 0, tPre: null, tDesc: null, confirmar: false };
    A.init(); if (P.sonido) A.inicio(); vib([30, 40, 30]);
    vistaSesion(); entrarBloque(true); pedirPantalla();
    clearInterval(reloj); reloj = setInterval(tic, 250);
  }
  function recuperar() {
    const g = leer(SES, null);
    if (!g || !Array.isArray(g.b) || !g.b.length || !(Date.now() - g.t < 12 * 3600 * 1000)) { if (g) borrarSesion(); return false; }
    const bloques = g.b.filter(x => x && IDS.includes(x.area) && Number.isFinite(x.seg) && x.seg > 0).map(x => ({ area: x.area, seg: Math.round(x.seg) }));
    const hechos = Array.isArray(g.h) && g.h.length === 4 ? g.h.map(n => Math.max(0, Number(n) || 0)) : null;
    if (bloques.length !== g.b.length || !hechos || !Number.isInteger(g.i) || g.i < 0 || g.i >= bloques.length) { borrarSesion(); return false; }
    const resto = acotar(Math.round(Number(g.r)) || 0, 1, bloques[g.i].seg);
    if (suma(hechos) === 0 && resto === bloques[g.i].seg) { borrarSesion(); return false; }       // no se llegó a practicar nada
    S = { bloques, i: g.i, estado: 'pausa', fin: null, resto, hechos, pre: null, desc: null, foco: false, met: false, ultDescanso: Number(g.u) || 0, tPre: null, tDesc: null, confirmar: false };
    vistaSesion(); ui(); pedirPantalla(); clearInterval(reloj); reloj = setInterval(tic, 250);
    return true;
  }
  /** Al empezar cada bloque el reloj espera: un descanso de estiramiento si ya llevas ~20 min practicados, y si no, la cuenta de 3. */
  function entrarBloque(primero, resto) {
    clearTimeout(S.tPre); clearTimeout(S.tDesc);
    S.estado = 'pausa'; S.fin = null; S.resto = resto != null ? Math.max(1, resto) : S.bloques[S.i].seg;
    if (!primero) { if (P.sonido) A.bloque(S.bloques[S.i].area); vib([60, 40, 60]); }
    if (!primero && suma(S.hechos) - S.ultDescanso >= PAUSA_CADA) { S.ultDescanso = suma(S.hechos); S.desc = DESCANSO; S.pre = null; pintarDescanso(); cuentaDescanso(); }
    else { S.pre = 3; S.desc = null; cuentaPre(); }
    sincronizarMet(); ui(); guardarSesion();
  }
  function cuentaPre() {
    clearTimeout(S.tPre); if (S.pre === null) return;
    if (P.sonido) A.cuenta(S.pre); vib(12); ui();
    S.tPre = setTimeout(() => { if (!S) return; if (S.pre <= 1) { S.pre = null; reanudar(); } else { S.pre--; cuentaPre(); } }, 1000);
  }
  function cuentaDescanso() {
    clearTimeout(S.tDesc); if (S.desc === null) return;
    if (V.descNum) V.descNum.textContent = String(S.desc);
    S.tDesc = setTimeout(() => { if (!S) return; if (S.desc <= 1) { S.desc = null; quitarDescanso(); S.pre = 3; cuentaPre(); } else { S.desc--; cuentaDescanso(); } }, 1000);
  }
  function reanudar() { S.estado = 'corre'; S.fin = Date.now() + S.resto * 1000; sincronizarMet(); ui(); guardarSesion(); }
  function sincronizarMet() {
    const suena = S && S.met && S.estado === 'corre' && S.pre === null && S.desc === null;
    if (suena && !detenerMet) detenerMet = A.metronomo(() => P.bpm);
    else if (!suena && detenerMet) { detenerMet(); detenerMet = null; }
  }
  function tic() {
    if (!S || S.estado !== 'corre') return;
    const ahora = Date.now();
    if (ahora >= S.fin) {                                         // el bloque terminó (o varios, si el teléfono estuvo bloqueado)
      let i = S.i, fin = S.fin; const h = S.hechos.slice();
      while (ahora >= fin) {
        const b = S.bloques[i]; h[IDX[b.area]] += b.seg;
        if (i === S.bloques.length - 1) { S.hechos = h; return terminar(); }
        i++; fin += S.bloques[i].seg * 1000;
      }
      S.hechos = h; S.i = i; S.fin = fin;
      vistaSesion(); entrarBloque(false, Math.ceil((fin - ahora) / 1000));
      return;
    }
    ui(ahora);
    if (ahora - ultimoGuardado > 10000) guardarSesion();
  }
  function alternar() {
    if (!S) return;
    if (S.pre !== null) { clearTimeout(S.tPre); S.pre = null; reanudar(); return; }       // durante la cuenta, tocar el anillo empieza ya
    if (S.desc !== null) return;
    if (S.estado === 'corre') { S.resto = restante(); S.estado = 'pausa'; S.fin = null; if (P.sonido) A.pausa(); vib(20); }
    else { reanudar(); if (P.sonido) A.reanuda(); vib([12, 30, 12]); }
    sincronizarMet(); ui(); guardarSesion();
  }
  function saltar() {
    if (!S) return;
    vib(15); const b = S.bloques[S.i]; S.hechos[IDX[b.area]] += Math.max(0, b.seg - restante());
    if (S.i === S.bloques.length - 1) return terminar();
    S.i++; vistaSesion(); entrarBloque(false);
  }
  function terminarAhora() { const b = S.bloques[S.i]; S.hechos[IDX[b.area]] += Math.max(0, b.seg - restante()); terminar(); }
  function terminar() {
    const hechos = S.hechos.map(n => Math.max(0, Math.round(n))), plan = planDe(S.bloques);
    parar(); S = null; borrarSesion();
    let guardado = false;
    try { guardado = suma(hechos) >= 1 && raiz.RepertorioTimer && raiz.RepertorioTimer.registrar ? raiz.RepertorioTimer.registrar(hechos) : false; } catch (e) { guardado = false; }
    if (P.sonido) A.fin(); vib([80, 60, 80, 60, 160]);
    vistaFin(hechos, plan, guardado);
  }

  // Pintar la sesión: se arma una vez por bloque y después solo se tocan el reloj, el anillo y las barras (nada de rehacer el DOM cada cuarto de segundo).
  const R_ANILLO = 46, C_ANILLO = 2 * Math.PI * R_ANILLO;
  function vistaSesion() {
    vista = 'sesion'; caja.classList.add('tm-en-sesion'); caja.dataset.tm = P.tema;
    const b = S.bloques[S.i], a = area(b.area), AR = areas(), prox = S.bloques[S.i + 1];
    V = { ultimo: {} };
    V.fills = S.bloques.map((x, i) => el('div', { className: 'tm-seg-fill', style: `background:${AR[IDX[x.area]].color}; transform:scaleX(${i < S.i ? 1 : 0})` }));
    V.prog = el('div', { className: 'tm-prog-seg', rol: 'progressbar', 'aria-valuemin': 0, 'aria-valuemax': S.bloques.length, 'aria-valuenow': S.i },
      ...S.bloques.map((x, i) => el('div', { className: 'tm-seg-track', style: `flex-grow:${x.seg}` }, V.fills[i])));
    V.fg = svgEl('circle', { cx: 50, cy: 50, r: R_ANILLO, fill: 'none', stroke: a.color, 'stroke-width': 3.5, 'stroke-linecap': 'round', 'stroke-dasharray': C_ANILLO.toFixed(2), 'stroke-dashoffset': C_ANILLO.toFixed(2), class: 'tm-fg-anillo' });
    V.num = el('span', { className: 'tm-reloj tm-num' }); V.sub = el('span', { className: 'tm-dim tm-chico tm-sub-reloj' });
    V.anillo = el('button', { type: 'button', className: 'tm-anillo', onclick: alternar },
      svgEl('svg', { viewBox: '0 0 100 100', class: 'tm-svg', 'aria-hidden': 'true' }, svgEl('circle', { cx: 50, cy: 50, r: R_ANILLO, fill: 'none', stroke: 'var(--tm-line)', 'stroke-width': 3.5 }), V.fg),
      el('div', { className: 'tm-hora' }, V.num, V.sub));
    V.pausa = el('button', { type: 'button', className: 'tm-cta tm-glow tm-pausa', onclick: alternar });
    V.sigue = el('div', { className: 'tm-sigue tm-dim' }, prox ? ['Sigue: ', el('b', { style: `color:${tinta(AR[IDX[prox.area]].color)}` }, AR[IDX[prox.area]].label), ' · ' + mins(prox.seg) + ' min'] : 'Este es el último bloque');
    V.bpm = el('button', { type: 'button', className: 'tm-bpm tm-num', 'aria-pressed': String(S.met), onclick: () => { A.init(); vib(8); S.met = !S.met; V.bpm.setAttribute('aria-pressed', String(S.met)); V.bpm.classList.toggle('on', S.met); sincronizarMet(); } }, '♩ ' + P.bpm + ' BPM');
    V.bpm.classList.toggle('on', S.met);
    const ajustar = d => { P.bpm = acotar(P.bpm + d, BPM_MIN, BPM_MAX); guardarP(); V.bpm.textContent = '♩ ' + P.bpm + ' BPM'; vib(6); };
    const met = el('div', { className: 'tm-met', rol: 'group', 'aria-label': 'Metrónomo' },
      el('button', { type: 'button', className: 'tm-cuadro', 'aria-label': 'Bajar el tempo', onclick: () => ajustar(-5) }, '−'), V.bpm,
      el('button', { type: 'button', className: 'tm-cuadro', 'aria-label': 'Subir el tempo', onclick: () => ajustar(5) }, '+'));
    V.fin = el('div', { className: 'tm-terminar' });
    V.raiz = el('main', { className: 'tm-ses' + (S.foco ? ' foco' : '') },
      el('div', { className: 'tm-luz tm-fade', 'aria-hidden': 'true', style: `background: radial-gradient(90% 70% at 50% 0%, color-mix(in srgb, ${a.color} 26%, transparent), transparent 75%)` }),
      V.prog,
      el('button', { type: 'button', className: 'tm-foco-b', 'aria-pressed': String(S.foco), 'aria-label': S.foco ? 'Salir del modo foco' : 'Modo foco', onclick: () => { S.foco = !S.foco; V.raiz.classList.toggle('foco', S.foco); V.foco.setAttribute('aria-pressed', String(S.foco)); } }, icono(IC.ojo)),
      el('div', { className: 'tm-centro' },
        el('p', { className: 'tm-sup' }, `Bloque ${S.i + 1} de ${S.bloques.length}`),
        el('h2', { className: 'tm-area-t tm-fade', style: `color:${tinta(a.color)}` }, a.label),
        el('p', { className: 'tm-dim tm-hint' }, a.hint), V.anillo, V.sigue, met),
      el('div', { className: 'tm-acciones' }, el('div', { className: 'tm-fila-botones' }, V.pausa, el('button', { type: 'button', className: 'tm-saltar tm-tecla', onclick: saltar }, 'Saltar')), V.fin));
    V.foco = V.raiz.querySelector('.tm-foco-b');
    caja.replaceChildren(V.raiz); caja.scrollTop = 0;
    pintarTerminar();
    if (S.desc !== null) pintarDescanso();
  }
  function pintarTerminar() {
    if (!V.fin) return;
    V.fin.replaceChildren(S.confirmar
      ? el('div', { className: 'tm-confirma' }, el('span', { className: 'tm-dim' }, '¿Terminar y guardar lo practicado?'), el('button', { type: 'button', className: 'tm-link', onclick: terminarAhora }, 'Sí'), el('button', { type: 'button', className: 'tm-link tm-dim', onclick: () => { S.confirmar = false; pintarTerminar(); } }, 'No'))
      : el('button', { type: 'button', className: 'tm-link tm-dim', onclick: () => { S.confirmar = true; pintarTerminar(); } }, 'Terminar sesión'));
  }
  /** Pone al día lo que se ve y cambia: el tiempo, el anillo, las barras y los textos. Solo escribe lo que cambió. */
  function ui(ahora = Date.now()) {
    if (!S || vista !== 'sesion' || !V.num) return;
    const b = S.bloques[S.i], corre = S.estado === 'corre', secs = restante(ahora), prog = 1 - secs / b.seg, u = V.ultimo;
    const num = S.pre !== null ? String(S.pre) : mmss(secs); if (u.num !== num) { V.num.textContent = num; u.num = num; }
    const sub = S.pre !== null ? 'Prepárate · toca para empezar' : corre ? 'Toca para pausar' : 'En pausa · toca para seguir'; if (u.sub !== sub) { V.sub.textContent = sub; u.sub = sub; }
    const off = (C_ANILLO * (1 - prog)).toFixed(2); if (u.off !== off) { V.fg.style.strokeDashoffset = off; u.off = off; }
    const estado = (corre ? 'c' : 'p') + (S.pre !== null ? 'x' : '') + (corre && secs <= 10 ? 'u' : '');
    if (u.estado !== estado) {
      u.estado = estado; V.anillo.classList.toggle('quieto', !corre); V.anillo.classList.toggle('pulso', corre && secs <= 10); V.anillo.classList.toggle('respira', corre && S.pre === null && secs > 10);
      V.pausa.textContent = corre ? 'Pausar' : 'Seguir'; V.anillo.setAttribute('aria-label', corre ? 'Pausar' : 'Seguir');
    }
    const p = Math.max(0, Math.min(1, prog)).toFixed(3); if (u.prog !== p) { V.fills[S.i].style.transform = `scaleX(${p})`; u.prog = p; }
    const t = num + ' · ' + area(b.area).label; if (u.t !== t) { document.title = t; u.t = t; }
  }
  function pintarDescanso() {
    quitarDescanso();
    V.descNum = el('p', { className: 'tm-desc-num tm-num' }, String(S.desc));
    V.descanso = el('div', { className: 'tm-descanso tm-fade', rol: 'dialog', 'aria-label': 'Descanso' },
      el('p', { className: 'tm-sup' }, 'Descanso'), V.descNum,
      el('ul', {}, el('li', {}, '🖐 Abre y cierra las manos, 10 veces'), el('li', {}, '🔄 Gira las muñecas en los dos sentidos'), el('li', {}, '🧍 Estira la espalda y los hombros')),
      el('button', { type: 'button', className: 'tm-cta tm-glow tm-ya', onclick: () => { clearTimeout(S.tDesc); S.desc = null; quitarDescanso(); S.pre = 3; cuentaPre(); } }, 'Seguir ya'));
    caja.append(V.descanso);
  }
  function quitarDescanso() { if (V.descanso) { V.descanso.remove(); V.descanso = null; V.descNum = null; } }

  // ---------- FIN ----------
  function vistaFin(hechos, plan, guardado) {
    vista = 'fin'; caja.classList.remove('tm-en-sesion'); caja.dataset.tm = P.tema; document.title = tituloOriginal;
    const AR = areas(), h = hist(), run = racha(h), hoyS = segDia(h, clave()), sem = suma(ultimosDias(7).map(d => segDia(h, d.key)));
    const total = suma(hechos), planeado = suma(plan), pct = planeado > 0 ? Math.min(100, Math.round((total / planeado) * 100)) : 0, msg = mensajeFin(pct, total, run);
    const filas = AR.filter((a, i) => plan[i] > 0 || hechos[i] > 0);
    const stat = (n, t) => el('div', { className: 'tm-card tm-stat' }, el('p', { className: 'tm-stat-n tm-num' }, ...n), el('p', { className: 'tm-dim tm-chico' }, t));
    const arcs = arcos(hechos, plan).map(c => svgEl('circle', { cx: 50, cy: 50, r: R_ANILLO, fill: 'none', stroke: AR[IDX[c.id]].color, 'stroke-width': 5, 'stroke-linecap': 'round', 'stroke-dasharray': `${c.len} ${c.C}`, 'stroke-dashoffset': c.off, class: 'tm-arco', style: `filter: drop-shadow(0 0 3px ${AR[IDX[c.id]].color})` }));
    caja.replaceChildren(el('main', { className: 'tm-fin' },
      el('div', { className: 'tm-luz-fin tm-fade', 'aria-hidden': 'true' }),
      el('div', { className: 'tm-fin-centro' },
        el('p', { className: 'tm-sup tm-gold tm-fade' }, total > 0 ? 'Sesión guardada' : 'Sesión terminada'),
        el('h1', { className: 'tm-fin-t tm-fade' }, msg.titulo), el('p', { className: 'tm-dim tm-fin-p tm-fade' }, msg.texto),
        el('div', { className: 'tm-anillo-fin', rol: 'img', 'aria-label': `${mins(total)} minutos practicados de ${mins(planeado)} planeados` },
          svgEl('svg', { viewBox: '0 0 100 100', class: 'tm-svg', 'aria-hidden': 'true' }, svgEl('circle', { cx: 50, cy: 50, r: R_ANILLO, fill: 'none', stroke: 'var(--tm-line)', 'stroke-width': 5 }), ...arcs),
          el('div', { className: 'tm-hora' }, el('p', { className: 'tm-fin-n tm-num' }, String(mins(total))), el('p', { className: 'tm-dim tm-chico' }, 'min practicados'), planeado > 0 ? el('p', { className: 'tm-dim tm-mini tm-num' }, pct + '% de lo planeado') : null)),
        el('div', { className: 'tm-trio' }, stat([run > 0 ? el('span', { 'aria-hidden': 'true' }, '🔥') : '', String(run)], run === 1 ? 'día de racha' : 'días de racha'), stat([dur(hoyS)], 'hoy'), stat([dur(sem)], 'últimos 7 días')),
        el('div', { className: 'tm-card tm-por-area' }, ...filas.map(a => { const i = IDX[a.id], hecho = hechos[i], meta = plan[i], ok = meta > 0 && hecho >= meta * 0.9;
          return el('div', {}, el('div', { className: 'tm-fila-entre tm-chico' }, el('span', { className: 'tm-fuerte', style: `color:${tinta(a.color)}` }, a.label),
            el('span', { className: 'tm-dim tm-num' }, ok ? el('b', { className: 'tm-ok', style: `color:${tinta(a.color)}`, 'aria-label': 'completado' }, '✓ ') : '', mins(hecho) + (meta > 0 ? ' / ' + mins(meta) : '') + ' min')),
            el('div', { className: 'tm-riel' }, el('div', { className: 'tm-fill tm-grow', style: `background:${a.color}; transform:scaleX(${Math.min(1, hecho / Math.max(meta, hecho, 1))})` }))); }),
          total === 0 ? el('p', { className: 'tm-dim tm-chico' }, 'No alcanzaste a practicar nada esta vez.') : null),
        guardado ? el('p', { className: 'tm-dim tm-chico tm-centrado' }, 'Guardada en tu historial de Practicar.') : null),
      el('div', { className: 'tm-pie tm-pie-fin' }, el('button', { type: 'button', className: 'tm-cta tm-glow', onclick: () => { A.silenciar(); pintarInicio(); } }, 'Volver al inicio'))));
    caja.scrollTop = 0;
  }

  // ---------- abrir, cerrar y el botón de atrás ----------
  function abrir() {
    cargarPref(); origenFoco = $('timer-btn'); tituloOriginal = document.title;
    history.pushState({ timer: true }, '');
    caja.hidden = false; document.body.classList.add('fija'); caja.focus({ preventScroll: true });
    if (!recuperar()) pintarInicio();
  }
  function cerrar() {
    parar(); if (S) guardarSesion(); S = null; A.silenciar();
    caja.hidden = true; document.body.classList.remove('fija'); document.title = tituloOriginal;
    const o = origenFoco && origenFoco.isConnected ? origenFoco : $('timer-btn');
    if (o) setTimeout(() => o.focus({ preventScroll: true }), 0);
    origenFoco = null;
  }
  // Atrás: con una hoja abierta la cierra; en plena sesión la pausa y pregunta si terminar; en el inicio o el resumen sale.
  window.addEventListener('popstate', () => {
    if (caja.hidden) return;
    const Ap = raiz.RepertorioApp; if (Ap && performance.now() - (Ap.cerroCancionEn || -1e9) < 300) return;
    const hoja = caja.querySelector('.tm-fondo');
    if (hoja) { history.pushState({ timer: true }, ''); hoja.click(); return; }
    if (S && vista === 'sesion') { history.pushState({ timer: true }, ''); if (S.estado === 'corre') alternar(); S.confirmar = true; pintarTerminar(); return; }
    cerrar();
  });
  caja.addEventListener('keydown', e => {
    if (vista === 'sesion' && S && e.key === ' ' && !/^(INPUT|TEXTAREA|SELECT|BUTTON)$/.test(e.target.tagName)) { e.preventDefault(); alternar(); }
  });
  document.addEventListener('visibilitychange', () => {
    if (document.hidden) { guardarSesion(); return; }
    if (S && S.estado === 'corre') { tic(); pedirPantalla(); }
  });
  window.addEventListener('pagehide', () => guardarSesion());
  const btn = $('timer-btn'); if (btn) btn.addEventListener('click', abrir);
  api.abrir = abrir;
})(typeof window !== 'undefined' ? window : globalThis);
