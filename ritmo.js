// Dictado rítmico: suena un compás de cuenta y luego un ritmo de un compás (4/4); eliges entre 4 ritmos escritos con figuras musicales cuál escuchaste.
// Las opciones se parecen entre sí (cambian uno o dos pulsos), como en un dictado de verdad. Un ritmo que fallas vuelve a salir 3 preguntas después (una vez).
// Las figuras (negras, corcheas, semicorcheas, puntillos y silencios) se dibujan con la fuente musical Bravura (vendor/atril-ritmo.woff2, licencia OFL).
// La lógica (crear ritmos y opciones, calendario de sonidos, dibujo) no usa el audio y se prueba en test/. La pantalla se abre desde Practicar.
(function (raiz) {
  'use strict';
  const TIEMPOS = 4;
  // Cada celda es lo que ocupa UN pulso (negra): lista de [duración en semicorcheas, es silencio]. Siempre suman 4.
  const CELDAS = {
    Q: { items: [[4, 0]], texto: 'negra' },
    R: { items: [[4, 1]], texto: 'silencio de negra' },
    EE: { items: [[2, 0], [2, 0]], texto: 'dos corcheas' },
    ER: { items: [[2, 0], [2, 1]], texto: 'corchea y silencio de corchea' },
    RE: { items: [[2, 1], [2, 0]], texto: 'silencio de corchea y corchea' },
    SSSS: { items: [[1, 0], [1, 0], [1, 0], [1, 0]], texto: 'cuatro semicorcheas' },
    ESS: { items: [[2, 0], [1, 0], [1, 0]], texto: 'corchea y dos semicorcheas' },
    SSE: { items: [[1, 0], [1, 0], [2, 0]], texto: 'dos semicorcheas y corchea' },
    DOT: { items: [[3, 0], [1, 0]], texto: 'corchea con puntillo y semicorchea' },
    SES: { items: [[1, 0], [2, 0], [1, 0]], texto: 'semicorchea, corchea y semicorchea' }
  };
  const NIVELES = [
    { id: 1, nombre: 'Negras y silencios', nuevas: ['Q', 'R'] },
    { id: 2, nombre: 'Corcheas', nuevas: ['EE', 'ER', 'RE'] },
    { id: 3, nombre: 'Semicorcheas', nuevas: ['SSSS', 'ESS', 'SSE'] },
    { id: 4, nombre: 'Puntillos y síncopas', nuevas: ['DOT', 'SES'] }
  ];
  const nivelDe = id => NIVELES.find(n => n.id === id) || NIVELES[0];
  const pool = nivel => NIVELES.filter(n => n.id <= nivelDe(nivel).id).flatMap(n => n.nuevas);
  const sinSilencioAlInicio = k => !CELDAS[k].items[0][1];
  const elegir = (lista, azar) => lista[Math.min(lista.length - 1, Math.floor(azar() * lista.length))];

  /** Una malla de 16 semicorchas (1 = suena un golpe) para el calendario de sonidos. */
  function malla(beats) {
    const m = Array(TIEMPOS * 4).fill(0);
    beats.forEach((k, b) => { let u = 0; for (const [dur, silencio] of CELDAS[k].items) { if (!silencio) m[b * 4 + u] = 1; u += dur; } });
    return m;
  }
  const hacer = (nivel, beats) => ({ nivel, beats, clave: beats.join('|'), celdas: malla(beats), porTiempo: 4, compases: 1 });
  const golpes = beats => beats.reduce((n, k) => n + CELDAS[k].items.filter(x => !x[1]).length, 0);
  const describir = patron => patron.beats.map(k => CELDAS[k].texto).join(', ');

  /** Un ritmo al azar: empieza con sonido, tiene al menos 3 golpes, no es el mismo pulso cuatro veces y trae algo del nivel actual. */
  function crearPatron(nivel, azar = Math.random, evitar = null) {
    const N = nivelDe(nivel), pl = pool(N.id);
    for (let intento = 0; intento < 80; intento++) {
      const b = Array.from({ length: TIEMPOS }, (_, i) => elegir(i === 0 ? pl.filter(sinSilencioAlInicio) : pl, azar));
      if (N.id > 1 && !b.some(k => N.nuevas.includes(k))) continue;
      if (b.every(k => k === b[0]) || golpes(b) < 3 || b.join('|') === evitar) continue;
      return hacer(N.id, b);
    }
    return hacer(N.id, ['Q', 'Q', 'R', 'Q']);
  }
  const barajar = (lista, azar) => { const a = lista.slice(); for (let i = a.length - 1; i > 0; i--) { const j = Math.floor(azar() * (i + 1)); [a[i], a[j]] = [a[j], a[i]]; } return a; };

  /** La pregunta: el ritmo que suena y 4 opciones (la correcta y 3 que cambian uno o dos pulsos). correcta = posición de la buena en opciones. */
  function crearPregunta(nivel, azar = Math.random, evitar = null) {
    const buena = crearPatron(nivel, azar, evitar), pl = pool(nivel), vistos = new Set([buena.clave]), ops = [buena];
    for (let intento = 0; ops.length < 4 && intento < 300; intento++) {
      const b = buena.beats.slice(), cambios = 1 + (azar() < 0.4 ? 1 : 0);
      for (let c = 0; c < cambios; c++) {
        const i = Math.min(TIEMPOS - 1, Math.floor(azar() * TIEMPOS));
        const otras = pl.filter(k => k !== b[i] && (i > 0 || sinSilencioAlInicio(k)));
        if (otras.length) b[i] = elegir(otras, azar);
      }
      const clave = b.join('|');
      if (vistos.has(clave) || golpes(b) < 3) continue;
      vistos.add(clave); ops.push(hacer(buena.nivel, b));
    }
    const opciones = barajar(ops, azar);
    return { nivel: buena.nivel, patron: buena, opciones, correcta: opciones.indexOf(buena) };
  }
  /** Pulsos (empezando en 1) en que dos ritmos son distintos. */
  const diferencias = (a, b) => a.beats.map((k, i) => (k !== b.beats[i] ? i + 1 : 0)).filter(Boolean);

  /** Qué suena y cuándo (segundos desde el inicio): un compás de cuenta, luego el ritmo, con un pulso suave opcional. */
  function horario(patron, bpm, conPulso) {
    const tiempo = 60 / bpm, celda = tiempo / patron.porTiempo, eventos = [];
    for (let b = 0; b < TIEMPOS; b++) eventos.push({ t: b * tiempo, tipo: 'entrada', acento: b === 0 });
    const ini = TIEMPOS * tiempo, total = patron.compases * TIEMPOS;
    if (conPulso) for (let b = 0; b < total; b++) eventos.push({ t: ini + b * tiempo, tipo: 'pulso', acento: b % TIEMPOS === 0 });
    patron.celdas.forEach((g, i) => { if (g) eventos.push({ t: ini + i * celda, tipo: 'golpe', acento: false }); });
    return { eventos: eventos.sort((a, b) => a.t - b.t), duracion: ini + total * tiempo };
  }

  /** La siguiente pregunta. ses = { nivel, i (preguntas hechas), pendientes: [{ pregunta, desde }], previo }. Lo fallado vuelve 3 preguntas después. */
  function siguiente(ses, azar = Math.random) {
    const p = ses.pendientes[0];
    if (p && ses.i - p.desde >= 3) { ses.pendientes.shift(); return { pregunta: p.pregunta, repetido: true }; }
    return { pregunta: crearPregunta(ses.nivel, azar, ses.previo), repetido: false };
  }

  /** El compás dibujado como SVG (usa color actual del texto). Figuras con la fuente "Atril Ritmo": cabeza E0A4, silencios E4E5/E4E6/E4E7, corchetes E240/E242, puntillo E1E7. */
  function svgPatron(patron) {
    const sp = 10.5, fs = sp * 4, x0 = 8, y = 52, top = y - 3.5 * sp, headW = 1.18 * sp, stemW = 0.12 * sp;
    // Los pulsos con semicorcheas llevan más espacio para que las cabezas no se amontonen.
    const anchoDe = k => (CELDAS[k].items.some(x => x[0] === 1) ? 88 : 58);
    const xs = []; let acum = x0; for (const k of patron.beats) { xs.push(acum); acum += anchoDe(k); }
    const fin = acum, ancho = fin + x0;
    const f = n => Math.round(n * 100) / 100;
    const glifo = (cp, x, yy) => '<text class="rd-g" x="' + f(x) + '" y="' + f(yy) + '" font-size="' + f(fs) + '">&#x' + cp.toString(16).toUpperCase() + ';</text>';
    const rect = (x, yy, w, h) => '<rect x="' + f(x) + '" y="' + f(yy) + '" width="' + f(w) + '" height="' + f(h) + '"/>';
    const viga = (xa, xb, yy) => '<polygon points="' + [xa, yy, xb, yy, xb, yy + 0.5 * sp, xa, yy + 0.5 * sp].map(f).join(' ') + '"/>';
    let s = '<svg class="rd-pauta" viewBox="0 0 ' + ancho + ' 92" focusable="false" aria-hidden="true">';
    s += '<line x1="' + x0 + '" y1="' + y + '" x2="' + fin + '" y2="' + y + '" stroke="currentColor" stroke-width="1.3"/>';
    for (const bx of [x0, fin]) s += '<line x1="' + bx + '" y1="' + f(y - 1.6 * sp) + '" x2="' + bx + '" y2="' + f(y + 1.6 * sp) + '" stroke="currentColor" stroke-width="1.6"/>';
    s += '<g fill="currentColor">';
    patron.beats.forEach((k, b) => {
      let pos = 0; const notas = [];
      for (const [dur, silencio] of CELDAS[k].items) {
        const w = anchoDe(k), nx = xs[b] + 0.22 * w + (pos / 4) * w * 0.66;
        if (silencio) s += glifo({ 4: 0xE4E5, 2: 0xE4E6, 1: 0xE4E7 }[dur], nx, y);
        else {
          const sx = nx + headW - stemW;
          s += glifo(0xE0A4, nx, y) + rect(sx, top, stemW, y - 0.17 * sp - top);
          if (dur === 3) s += glifo(0xE1E7, nx + headW + 0.45 * sp, y - 0.5 * sp);
          notas.push({ sx, dur });
        }
        pos += dur;
      }
      const unidas = notas.filter(n => n.dur < 4);
      if (unidas.length >= 2) {
        s += viga(unidas[0].sx, unidas[unidas.length - 1].sx + stemW, top);
        unidas.forEach((n, i) => {
          if (n.dur !== 1) return;
          const sig = unidas[i + 1], prv = unidas[i - 1], y2 = top + 0.75 * sp;
          if (sig && sig.dur === 1) s += viga(n.sx, sig.sx + stemW, y2);
          else if (!(prv && prv.dur === 1)) s += prv ? viga(n.sx - 1.1 * sp, n.sx + stemW, y2) : viga(n.sx, n.sx + 1.1 * sp, y2);
        });
      } else if (unidas.length === 1) s += glifo(unidas[0].dur >= 2 ? 0xE240 : 0xE242, unidas[0].sx, top);
    });
    return s + '</g></svg>';
  }

  // --- estadísticas (solo para este ejercicio): una línea por sesión ---
  const FECHA = /^\d{4}-\d{2}-\d{2}$/;
  const entero = (v, a, b) => Number.isInteger(v) && v >= a && v <= b;
  function limpiar(x) {
    const sesiones = [];
    for (const s of x && Array.isArray(x.sesiones) ? x.sesiones : []) {
      if (s && typeof s.f === 'string' && FECHA.test(s.f) && entero(s.nivel, 1, NIVELES.length) && entero(s.n, 1, 1000) && entero(s.a, 0, s.n)) sesiones.push({ f: s.f, nivel: s.nivel, n: s.n, a: s.a });
    }
    return { sesiones: sesiones.slice(-120) };
  }
  function registrar(est, s) { est.sesiones.push({ f: s.f, nivel: s.nivel, n: s.n, a: s.a }); est.sesiones = est.sesiones.slice(-120); return est; }
  function resumen(est) {
    const por = {}; let n = 0, a = 0;
    for (const s of est.sesiones) { n += s.n; a += s.a; const p = por[s.nivel] || (por[s.nivel] = { n: 0, a: 0 }); p.n += s.n; p.a += s.a; }
    return { sesiones: est.sesiones.length, n, a, por };
  }

  const api = { TIEMPOS, CELDAS, NIVELES, nivelDe, pool, crearPatron, crearPregunta, diferencias, describir, horario, siguiente, svgPatron, limpiar, registrar, resumen };
  raiz.Ritmo = api;
  if (typeof document === 'undefined' || !raiz.RepertorioLocal) return;

  // --- pantalla (dentro de la capa de Practicar) ---
  const el = (tag, props = {}, ...kids) => {
    const n = document.createElement(tag);
    for (const [k, v] of Object.entries(props)) k === 'rol' ? n.setAttribute('role', v) : k.includes('-') ? n.setAttribute(k, v) : (n[k] = v);
    n.append(...kids.flat().filter(k => k != null && k !== false));
    return n;
  };
  const PREF = 'repertorio-ritmo-pref', EST = 'repertorio-ritmo-v1', GUARDIA = 350;
  const { leer, guardar } = raiz.RepertorioLocal;
  const hoy = () => new Date().toLocaleDateString('en-CA');
  const PREF0 = { nivel: 1, bpm: 80, pulso: true };
  let caja = null, volverFn = null, etiquetaVolver = '← Practicar', vista = 'menu', ses = null, pref = { ...PREF0 }, est = limpiar(null);

  // Audio propio y mínimo: un "toc" de madera para los golpes y clics suaves para la cuenta y el pulso.
  let ctx = null, bus = null, fin = null;
  function audio() {
    if (!ctx) { const AC = raiz.AudioContext || raiz.webkitAudioContext; if (!AC) return null; try { ctx = new AC(); } catch (e) { return null; } }
    try { if (ctx.state === 'suspended') ctx.resume(); } catch (e) { /* nada */ }
    return ctx;
  }
  // Cuatro luces: la cuenta (4 pulsos) y luego el compás que debes reconocer, al ritmo real del audio.
  let luces = [];
  function apagarLuces() { luces.forEach(clearTimeout); luces = []; document.querySelectorAll('.rd-luz').forEach(x => { x.className = 'rd-luz'; }); }
  function encenderLuces(patron, bpm) {
    apagarLuces();
    const t = 60 / bpm * 1000, total = TIEMPOS * (1 + patron.compases);
    for (let k = 0; k < total; k++) luces.push(setTimeout(() => {
      const l = [...document.querySelectorAll('.rd-luz')]; l.forEach(x => { x.className = 'rd-luz'; });
      if (l[k % TIEMPOS]) l[k % TIEMPOS].className = 'rd-luz ' + (k < TIEMPOS ? 'cuenta' : 'toca');
      const m = document.getElementById('rd-fase'); if (m) m.textContent = k < TIEMPOS ? 'Cuenta…' : 'Escucha el ritmo';
    }, 120 + k * t));
    luces.push(setTimeout(() => { apagarLuces(); const m = document.getElementById('rd-fase'); if (m) m.textContent = ''; }, 120 + total * t));
  }
  function parar() {
    apagarLuces();
    if (fin) { clearTimeout(fin); fin = null; }
    if (bus) { try { bus.gain.cancelScheduledValues(0); bus.gain.value = 0; bus.disconnect(); } catch (e) { /* nada */ } bus = null; }
  }
  function sonido(t, tipo, acento) {
    const o = ctx.createOscillator(), g = ctx.createGain(), golpe = tipo === 'golpe';
    o.type = golpe ? 'triangle' : 'sine';
    o.frequency.value = golpe ? 660 : acento ? 1500 : 1000;
    const vol = golpe ? 0.7 : tipo === 'entrada' ? 0.35 : 0.13;
    g.gain.setValueAtTime(0.0001, t); g.gain.exponentialRampToValueAtTime(vol, t + 0.003); g.gain.exponentialRampToValueAtTime(0.0001, t + (golpe ? 0.16 : 0.05));
    o.connect(g); g.connect(bus); o.start(t); o.stop(t + 0.2);
  }
  function reproducir(patron, bpm, pulso, alFinal) {
    parar();
    const c = audio(); if (!c) return false;
    bus = c.createGain(); bus.gain.value = 1; bus.connect(c.destination);
    const h = horario(patron, bpm, pulso), t0 = c.currentTime + 0.12;
    for (const e of h.eventos) sonido(t0 + e.t, e.tipo, e.acento);
    fin = setTimeout(() => { fin = null; if (alFinal) alFinal(); }, (h.duracion + 0.3) * 1000);
    return true;
  }
  addEventListener('visibilitychange', () => { if (document.hidden) parar(); });

  const barra = (izq, centro) => el('div', { className: 'cbarra' }, izq, el('span', { className: 'ctitulo visto' }, centro));
  const atrasBtn = (texto, titulo = 'Salir') => el('button', { type: 'button', title: titulo, onclick: () => history.back() }, texto);
  const poner = (...hijos) => { caja.replaceChildren(...hijos); caja.scrollTop = 0; };
  const segmentos = s => el('div', { className: 'rt-avance' },
    el('div', { className: 'rt-seg', 'aria-hidden': 'true' }, ...Array.from({ length: s.total }, (_, k) => el('i', { className: k < s.hechas.length ? (s.hechas[k].bien ? 'ok' : 'mal') : k === s.i - 1 ? 'ahora' : '' }))));

  function menu() {
    parar(); vista = 'menu'; ses = null;
    const opcion = (campo, valor, texto, pct) => el('button', {
      type: 'button', 'data-op': campo + ':' + valor, 'aria-pressed': String(pref[campo] === valor),
      onclick: () => { pref[campo] = valor; guardar(PREF, pref); menu(); const b = caja.querySelector(`[data-op="${campo}:${valor}"]`); if (b) b.focus({ preventScroll: true }); }
    }, texto, pct ? el('small', { className: 'pr-pct' }, ' ' + pct) : null);
    const r = resumen(est);
    poner(
      barra(el('button', { type: 'button', title: 'Volver', onclick: () => { vista = 'fuera'; volverFn(); } }, etiquetaVolver), 'Dictado rítmico'),
      el('div', { className: 'ccuerpo', 'data-ritmo': '1' },
        el('h2', {}, 'Dictado rítmico'),
        el('p', { className: 'a' }, 'Escuchas un compás de cuenta y luego un ritmo. Eliges cuál de los cuatro escritos era. Necesita sonido.'),
        el('div', { className: 'parte' }, el('h3', {}, 'Nivel'),
          el('div', { className: 'tg', rol: 'group', 'aria-label': 'Nivel' }, ...NIVELES.map(n => { const p = r.por[n.id]; return opcion('nivel', n.id, n.id + ' · ' + n.nombre, p ? Math.round((p.a / p.n) * 100) + '%' : '—'); }))),
        el('div', { className: 'parte' }, el('h3', {}, 'Tempo (pulsaciones por minuto)'),
          el('div', { className: 'tg', rol: 'group', 'aria-label': 'Tempo' }, opcion('bpm', 60, '60'), opcion('bpm', 80, '80'), opcion('bpm', 100, '100'))),
        el('div', { className: 'parte' }, el('h3', {}, 'Pulso suave mientras suena'),
          el('div', { className: 'tg', rol: 'group', 'aria-label': 'Pulso suave' }, opcion('pulso', true, 'Sí'), opcion('pulso', false, 'No'))),
        el('p', {}, el('button', { type: 'button', className: 'primario', id: 'rd-empezar-10', onclick: () => empezar(10) }, 'Empezar · 10'), ' ',
          el('button', { type: 'button', id: 'rd-empezar-20', onclick: () => empezar(20) }, 'Empezar · 20')),
        el('div', { className: 'parte', id: 'rd-progreso' }, el('h3', {}, 'Tu progreso'),
          r.n ? el('p', {}, `${r.n} ritmos · ${Math.round((r.a / r.n) * 100)}% bien`) : el('p', {}, 'Aún no has hecho este ejercicio.'))));
  }

  function empezar(total) {
    ses = { total, i: 0, hechas: [], pendientes: [], previo: null, q: null, fase: 'pregunta', elegida: -1, tRevela: 0, repetido: false };
    siguientePregunta();
  }
  function siguientePregunta() {
    if (ses.i >= ses.total) return resultado();
    const s = siguiente({ nivel: pref.nivel, i: ses.i, pendientes: ses.pendientes, previo: ses.previo });
    ses.q = s.pregunta; ses.repetido = s.repetido; ses.previo = s.pregunta.patron.clave; ses.i++;
    ses.fase = 'pregunta'; ses.elegida = -1; vista = 'sesion';
    pintar(); escuchar(ses.q.patron);
  }
  function escuchar(patron) {
    if (!ses || !ses.q) return;
    const b = document.getElementById('rd-oir');
    const ok = reproducir(patron || ses.q.patron, pref.bpm, pref.pulso, () => { const x = document.getElementById('rd-oir'); if (x) { x.disabled = false; x.textContent = ses.fase === 'pregunta' ? '▶ Otra vez' : '▶ Oír el correcto'; } });
    if (!ok) { const a = document.getElementById('rd-aviso'); if (a) a.textContent = 'Este navegador no puede reproducir sonido.'; return; }
    if (b) { b.disabled = true; b.textContent = 'Sonando…'; }
    encenderLuces(patron || ses.q.patron, pref.bpm);
  }
  function elegir_(i) {
    if (!ses || ses.fase !== 'pregunta') return;
    ses.elegida = i;
    caja.querySelectorAll('.rd-op').forEach((b, k) => { b.setAttribute('aria-checked', String(k === i)); b.classList.toggle('sel', k === i); });
    const c = document.getElementById('rd-comprobar'); if (c) c.disabled = false;
  }
  function revisar() {
    if (!ses || ses.fase !== 'pregunta' || ses.elegida < 0) return;
    parar();
    const bien = ses.elegida === ses.q.correcta;
    ses.fase = 'revisado'; ses.tRevela = performance.now();
    ses.hechas.push({ clave: ses.q.patron.clave, bien, repetido: ses.repetido });
    if (!bien && !ses.repetido) ses.pendientes.push({ pregunta: ses.q, desde: ses.i });
    if (raiz.RepertorioLocal.contarHoy) raiz.RepertorioLocal.contarHoy();
    pintar();
  }
  function avanzar() { if (!ses || ses.fase !== 'revisado' || performance.now() - ses.tRevela < GUARDIA) return; siguientePregunta(); }

  function pintar() {
    const q = ses.q, rev = ses.fase === 'revisado', ultimo = ses.i >= ses.total, bien = rev && ses.elegida === q.correcta;
    const letra = i => 'ABCD'[i];
    const opciones = q.opciones.map((o, i) => {
      let estado = '';
      if (!rev) estado = i === ses.elegida ? ' sel' : '';
      else estado = i === q.correcta ? ' ok' : i === ses.elegida ? ' bad' : ' dim';
      const b = el('button', { type: 'button', className: 'rd-op' + estado, rol: 'radio', 'aria-checked': String(!rev && i === ses.elegida), 'aria-label': 'Opción ' + letra(i) + ': ' + describir(o), disabled: rev, onclick: () => elegir_(i) },
        el('span', { className: 'rd-letra', 'aria-hidden': 'true' }, letra(i)), el('span', { className: 'rd-pauta-caja' }), rev && estado.trim() === 'ok' ? el('span', { className: 'rd-tag' }, 'Sonó este') : null, rev && estado.trim() === 'bad' ? el('span', { className: 'rd-tag' }, 'Tu elección') : null);
      b.querySelector('.rd-pauta-caja').innerHTML = svgPatron(o);
      return b;
    });
    let pie;
    if (!rev) pie = [el('p', { className: 'a', id: 'rd-aviso', 'aria-live': 'polite' }), el('p', {}, el('button', { type: 'button', className: 'primario rd-grande', id: 'rd-comprobar', disabled: ses.elegida < 0, onclick: revisar }, 'Comprobar'))];
    else {
      const dif = diferencias(q.opciones[ses.elegida], q.patron);
      pie = [el('div', { className: 'rd-res', id: 'rd-res', 'aria-live': 'polite' },
        el('p', { className: 'rc-veredicto ' + (bien ? 'bien' : 'mal'), id: 'rd-veredicto' }, bien ? 'Bien' : 'No era ese'),
        bien ? null : el('p', { className: 'a' }, 'La diferencia está en el ' + (dif.length === 1 ? 'pulso ' + dif[0] : 'pulso ' + dif.slice(0, -1).join(', ') + ' y ' + dif[dif.length - 1]) + '.')),
        el('div', { className: 'rt-botones' }, el('button', { type: 'button', id: 'rd-oir', onclick: () => escuchar(q.patron) }, '▶ Oír el correcto'),
          bien ? null : el('button', { type: 'button', id: 'rd-oir-tuya', onclick: () => escuchar(q.opciones[ses.elegida]) }, 'Oír la tuya')),
        el('p', {}, el('button', { type: 'button', className: 'primario rd-grande', id: 'rd-sig', onclick: avanzar }, ultimo ? 'Ver resultado' : 'Siguiente'))];
    }
    poner(barra(atrasBtn('← Salir', 'Salir (Esc)'), `${ses.i} / ${ses.total}`),
      el('div', { className: 'ccuerpo pr-sesion rd', 'data-ritmo': '1' }, segmentos(ses),
        el('h2', {}, ses.repetido && !rev ? 'Este lo fallaste antes' : '¿Cuál ritmo escuchaste?'),
        el('div', { className: 'rd-cuenta', 'aria-hidden': 'true' }, ...[1, 2, 3, 4].map(n => el('span', { className: 'rd-luz' }, String(n)))),
        el('p', { className: 'a rd-fase', id: 'rd-fase', 'aria-live': 'polite' }, 'Compás de 4/4 · primero la cuenta y luego el ritmo'),
        !rev && el('p', {}, el('button', { type: 'button', className: 'rd-oir', id: 'rd-oir', disabled: true, onclick: () => escuchar(), 'aria-label': 'Escuchar otra vez' }, 'Sonando…')),
        el('div', { className: 'rd-ops', rol: 'radiogroup', 'aria-label': 'Ritmos posibles' }, ...opciones), ...pie));
    const primero = caja.querySelector(rev ? '#rd-sig' : '.rd-op'); if (primero) primero.focus({ preventScroll: true });
  }

  function resultado() {
    parar(); vista = 'resultado';
    const h = ses.hechas, a = h.filter(x => x.bien).length, total = ses.total;
    registrar(est, { f: hoy(), nivel: pref.nivel, n: total, a }); guardar(EST, est);
    poner(barra(atrasBtn('← Salir', 'Salir (Esc)'), 'Resultado'),
      el('div', { className: 'ccuerpo pr-sesion', 'data-ritmo': '1' },
        el('h2', { id: 'rd-resultado', tabIndex: -1 }, `${a} de ${total} bien · ${Math.round((a / total) * 100)}%`),
        el('p', {}, a === total ? '¡Perfecto! Ni un fallo.' : a / total >= 0.7 ? 'Muy bien. Los que fallaste volvieron a salir en la sesión.' : 'Cada intento afina el oído. Prueba con más calma, o baja el tempo.'),
        el('p', {}, el('button', { type: 'button', className: 'primario', id: 'rd-repetir', onclick: () => empezar(total) }, 'Repetir'), ' ',
          el('button', { type: 'button', id: 'rd-opciones', onclick: () => menu() }, 'Opciones'))));
    const t = document.getElementById('rd-resultado'); if (t) t.focus({ preventScroll: true });
  }

  api.abrir = (cajaPracticar, volver, etiqueta) => {
    caja = cajaPracticar; volverFn = volver; etiquetaVolver = etiqueta || '← Practicar'; ses = null;
    const g = leer(PREF) || {};
    pref = { ...PREF0, ...(typeof g === 'object' && !Array.isArray(g) ? g : {}) };
    if (!NIVELES.some(n => n.id === pref.nivel)) pref.nivel = 1;
    if (![60, 80, 100].includes(pref.bpm)) pref.bpm = 80;
    if (typeof pref.pulso !== 'boolean') pref.pulso = true;
    est = limpiar(leer(EST));
    menu(); caja.focus({ preventScroll: true });
  };
  api.atras = () => {
    parar();
    if (vista === 'sesion' || vista === 'resultado') { menu(); return true; }
    return false;
  };
})(typeof window !== 'undefined' ? window : globalThis);
