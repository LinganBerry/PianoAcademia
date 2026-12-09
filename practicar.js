// Pantalla "Practicar": ejercicios de lectura de notas (pentagrama y teclado).
// La lógica pura (preguntas, dibujo, estadísticas) está en notacion.js. Aquí: pantallas y teclado.
// El progreso se guarda solo en este dispositivo (respaldo por archivo .json).
(() => {
  'use strict';
  const N = window.Notacion;
  if (!N) return;
  const $ = id => document.getElementById(id);
  const el = (tag, props = {}, ...kids) => {
    const n = document.createElement(tag);
    for (const [k, v] of Object.entries(props)) k === 'rol' ? n.setAttribute('role', v) : k.includes('-') ? n.setAttribute(k, v) : (n[k] = v);
    n.append(...kids.flat().filter(k => k != null && k !== false));
    return n;
  };
  // Texto SVG de notacion.js (hecho solo con números y símbolos propios) -> nodo, sin innerHTML.
  const nodoSvg = texto => document.importNode(new DOMParser().parseFromString(texto, 'image/svg+xml').documentElement, true);

  const CFG = { pausa: 650, minutos: 15 };                                     // ms antes de pasar sola a la siguiente tras un acierto
  const GUARDADO = 'repertorio-practica-v1', PREF = 'repertorio-practica-pref';
  const { leer, guardar } = window.RepertorioLocal;
  const nuevoId = () => { try { return crypto.randomUUID().replace(/-/g, '').slice(0, 16); } catch (e) { return Array.from({ length: 16 }, () => Math.floor(Math.random() * 16).toString(16)).join(''); } };
  const hoy = () => new Date().toLocaleDateString('en-CA');       // AAAA-MM-DD en tu zona horaria

  // --- estado y sincronización ---
  // servidor: lo último que se sabe del servidor; pend: sesiones hechas aquí que el servidor aún no confirmó.
  // apartadas: sesiones que el servidor rechazó por no ser válidas; se guardan aquí (no se pierden) pero ya no bloquean el envío.
  // Lo guardado puede venir dañado o de una versión vieja: se acepta solo lo que tiene la forma esperada y lo demás se descarta.
  const esSesion = s => !!s && typeof s === 'object' && typeof s.id === 'string' && typeof s.t === 'string' && Array.isArray(s.q);
  const crudo = leer(GUARDADO, null), datos = { servidor: [], pend: [], apartadas: [] };
  if (crudo && typeof crudo === 'object') {
    if (Array.isArray(crudo.servidor)) datos.servidor = crudo.servidor.filter(esSesion);
    if (Array.isArray(crudo.pend)) datos.pend = crudo.pend.filter(esSesion);
    if (Array.isArray(crudo.apartadas)) datos.apartadas = crudo.apartadas.filter(s => !!s && typeof s === 'object');
  }
  const persistir = () => guardar(GUARDADO, { servidor: datos.servidor.slice(-500), pend: datos.pend.slice(-200), apartadas: datos.apartadas.slice(-50) });
  const todas = () => { const m = new Map(); for (const s of [...datos.servidor, ...datos.pend]) m.set(s.id, s); return [...m.values()]; };

  // --- pantalla ---
  const caja = el('div', { id: 'practica', hidden: true, tabIndex: -1, 'aria-modal': 'true', 'aria-label': 'Practicar' });
  caja.setAttribute('role', 'dialog');
  document.body.append(caja);
  let ses = null, origenFoco = null, temporizador = null, mod = 0, pantalla = 'inicio', modRetos = null;   // modRetos: Retos o Progresiones, el que esté abierto
  let volverHoy = false;    // Oído se abrió desde «Hoy en el piano»: su flecha vuelve ahí
  let volverOido = false;   // la sesión se empezó desde Oído: Salir y "Otro ejercicio" vuelven a Oído, no al menú de Practicar
  const alMenu = () => ((volverOido && (pantalla === 'sesion' || pantalla === 'resultado')) ? pintarOido : pintarInicio)();
  let yInicio = 0;   // hasta dónde habías bajado en el menú; al volver de una sesión, lección o estadísticas regresas ahí
  const dejarInicio = () => { if (pantalla === 'inicio') yInicio = caja.scrollTop; };
  // Nivel elegido en cada tema. Se lee con cuidado (puede venir dañado) y, si es de antes de quitar los niveles muy fáciles
  // (Clave de sol 1-3 e Intervalos nivel 1), se baja en esa cantidad para que siga siendo el mismo ejercicio.
  const VERSION_NIVELES = 2, QUITADOS = { sol: 3, 'int-asc': 1, 'int-desc': 1, 'int-arm': 1 };
  const pref = (() => {
    const g = leer(PREF, null), p = { v: VERSION_NIVELES, nivel: {} };
    if (!g || typeof g !== 'object' || !g.nivel || typeof g.nivel !== 'object' || Array.isArray(g.nivel)) return p;
    for (const [t, v] of Object.entries(g.nivel)) {
      const T = N.TEMAS[t];
      if (!T || !Number.isInteger(v)) continue;
      const nv = Math.max(1, v - (g.v === VERSION_NIVELES ? 0 : QUITADOS[t] || 0));
      p.nivel[t] = T.niveles.some(x => x.id === nv) ? nv : T.niveles[T.niveles.length - 1].id;      // si ya no existe, el más alto
    }
    if (g.v !== VERSION_NIVELES) guardar(PREF, p);
    return p;
  })();
  const nivelDe = t => { const T = N.TEMAS[t], v = pref.nivel[t]; return T && T.niveles.some(x => x.id === v) ? v : 1; };
  const pct = x => (x == null ? '—' : Math.round(x * 100) + '%');
  const mmss = ms => { const s = Math.round(ms / 1000); return Math.floor(s / 60) + ':' + String(s % 60).padStart(2, '0'); };
  const barra = (izq, centro) => el('div', { className: 'cbarra' }, izq, el('span', { className: 'ctitulo' }, centro));

  let temasAbiertos = false;
  function pintarInicio() {
    const yVuelta = pantalla === 'inicio' ? caja.scrollTop : yInicio;
    clearTimeout(temporizador); ses = null; mod = 0; pantalla = 'inicio'; volverOido = false; volverHoy = false; window.RepertorioAudio?.detener();
    const est = N.estadisticas(todas()), lista = todas();
    const hoyN = lista.filter(s => s.f === hoy()).reduce((x, s) => x + s.n, 0) + (diasHechos()[hoy()] || 0), racha = rachaTotal(lista);
    const hoyMinTimer = (() => { try { return window.RepertorioTimer.minutos(window.RepertorioTimer.resumenActual().hoy); } catch (e) { return 0; } })();
    const sinPracticarHoy = hoyN === 0 && hoyMinTimer === 0 && new Date().getHours() >= 12;
    // Repetición espaciada: lo que toca repasar hoy (fallado antes y ya cerca de olvidarse), lo más atrasado primero.
    const debiles = window.Repaso ? window.Repaso.pendientes(window.Repaso.calcular(lista, hoy()), { max: 3, filtro: k => /^(sol|fa|ia|id|ih|ac|as|af|an|eg):/.test(k) }) : [];
    const estado = el('div', { className: 'parte', id: 'pr-diaria' },
      el('p', { className: 'pr-datos' }, el('b', {}, 'Hoy: '), hoyN + ' preguntas · ', hoyMinTimer + ' min · ', el('b', {}, 'Racha: '), racha + (racha === 1 ? ' día' : ' días'), sinPracticarHoy ? el('span', { className: 'aviso-a' }, ' · aún no practicas hoy') : null),
      puntosSemana(lista));
    const repaso = debiles.length ? el('div', { className: 'pr-repaso' }, el('b', {}, 'Repasar'),
      el('div', { className: 'chips' }, ...debiles.map(([item, i]) => el('span', { className: 'chip' }, el('b', {}, N.rotulo(item)), el('i', { className: 'rom' }, i.atraso > 0 ? 'hace ' + i.atraso + ' d' : 'hoy'))))) : null;
    const grupos = {};
    for (const [id, T] of Object.entries(N.TEMAS)) (grupos[T.grupo] || (grupos[T.grupo] = [])).push([id, T]);
    delete grupos['Oído'];   // el oído tiene su propia pantalla (Retos → Oído)
    const tarjetas = Object.entries(grupos).map(([g, temas]) => el('section', {}, el('h2', { className: 'pr-grupo' }, g),
      ...temas.map(([id, T]) => {
        const nv = nivelDe(id);
        return el('div', { className: 'parte pr-tema', 'data-tema': id },
          el('h3', {}, T.nombre),
          el('div', { className: 'tg', rol: 'group', 'aria-label': 'Nivel de ' + T.nombre },
            ...T.niveles.map(n => el('button', { type: 'button', 'aria-pressed': String(n.id === nv), title: n.nombre, onclick: () => { pref.nivel[id] = n.id; guardar(PREF, pref); pintarInicio(); $('practica').querySelector(`[data-tema="${id}"] [aria-pressed="true"]`)?.focus(); } },
              n.id + ' · ' + n.nombre, el('small', { className: 'pr-pct' }, ' ' + pct(N.precision(est, id, n.id)))))),
          el('p', { className: 'pr-acc' }, el('button', { type: 'button', className: 'primario', onclick: () => empezar(id, nv, 10) }, 'Empezar · 10'), ' ', el('button', { type: 'button', onclick: () => empezar(id, nv, 20) }, 'Empezar · 20'),
            window.Lecciones && window.Lecciones.dePorTema(id) ? [' ', el('button', { type: 'button', className: 'b-leccion', onclick: () => pintarLeccion(id) }, '📖 Lección')] : null));
      })));
    // Una fila compacta: título, una línea y un botón. Los retos y las herramientas viven en una sola tarjeta cada grupo.
    const fila = (id, titulo, linea, textoBtn, idBtn, fn) => el('div', { className: 'pr-fila', id, onclick: e => { if (!e.target.closest('button')) fn(); } },
      el('div', { className: 'pr-fila-txt' }, el('b', {}, titulo), el('span', { className: 'a' }, linea)),
      el('button', { type: 'button', className: 'pr-ir', id: idBtn, 'aria-label': textoBtn + ' ' + titulo, onclick: fn }, '›'));
    const filasRetos = [
      fila('pr-oido', 'Oído', 'Intervalos, acordes y progresiones.', 'Abrir', 'pr-oido-ir', pintarOido),
      window.Progresiones && window.Progresiones.abrir ? fila('pr-progs', 'Progresiones', 'Tus canciones en cualquier tono, con voice leading.', 'Abrir', 'pr-progs-ir', pintarProgresiones) : null
    ].filter(Boolean);
    const filasHerr = [
      window.MetronomoPro && window.MetronomoPro.abrir ? fila('pr-metro', 'Metrónomo', 'Compás, subdivisión, acentos, swing y tempo que sube solo.', 'Abrir', 'pr-metro-ir', pintarMetronomo) : null,
      window.Digitacion && window.Digitacion.abrir ? fila('pr-dig', 'Digitación de escalas', 'Los dedos de cada mano, nota por nota.', 'Abrir', 'pr-dig-ir', pintarDigitacion) : null,
      window.Rearmonizar && window.Rearmonizar.abrir ? fila('pr-rearm', 'Rearmonizar', 'Ideas para adornar tus canciones.', 'Abrir', 'pr-rearm-ir', pintarRearmonizar) : null
    ].filter(Boolean);
    // Los temas sueltos (lectura, oído, armaduras) van plegados: la sesión diaria ya los mezcla. Se recuerda si los dejaste abiertos.
    const temas = el('details', { className: 'pr-temas', id: 'pr-g-temas', open: temasAbiertos }, el('summary', {}, 'Ejercicios por tema'), ...tarjetas);
    temas.addEventListener('toggle', () => { temasAbiertos = temas.open; });
    const grupo = (titulo, id, filas, nota) => filas.length ? el('section', { id }, el('h2', { className: 'pr-grupo' }, titulo),
      nota ? el('p', { className: 'a' }, nota) : null, el('div', { className: 'parte pr-filas' }, ...filas)) : null;
    const diaria = el('div', { className: 'pr-diaria-acc' },
      el('p', { className: 'pr-botones' }, el('button', { type: 'button', className: 'primario', id: 'pr-hoy-ir', title: 'Oído, una progresión y una escala en la tonalidad que toca trabajar.', onclick: () => pintarHoy() }, 'Hoy en el piano'), ' ',
        el('button', { type: 'button', id: 'pr-stats-ir', onclick: () => pintarEstadisticas() }, 'Estadísticas')));
    estado.append(diaria);   // Hoy y Sesión diaria en una sola tarjeta
    if (repaso) estado.append(repaso);
    caja.replaceChildren(barra(el('button', { type: 'button', title: 'Volver (Esc)', onclick: () => history.back() }, '← Volver'), 'Practicar'),
      el('div', { className: 'ccuerpo' }, el('section', { id: 'pr-hoy' }, estado),
        grupo('Retos', 'pr-g-retos', filasRetos), grupo('Herramientas', 'pr-g-herr', filasHerr),
        temas));
    caja.scrollTop = yVuelta;
  }

  // --- estadísticas ---
  function pintarDigitacion() {
    dejarInicio();
    clearTimeout(temporizador); ses = null; mod = 0; pantalla = 'retos'; modRetos = window.Digitacion;
    window.Digitacion.abrir(caja, pintarInicio);
  }
  function pintarMetronomo() {
    dejarInicio();
    clearTimeout(temporizador); ses = null; mod = 0; pantalla = 'retos'; modRetos = window.MetronomoPro;
    window.MetronomoPro.abrir(caja, pintarInicio);
  }
  function pintarRearmonizar() {
    dejarInicio();
    clearTimeout(temporizador); ses = null; mod = 0; pantalla = 'retos'; modRetos = window.Rearmonizar;
    window.Rearmonizar.abrir(caja, pintarInicio);
  }
  function pintarRitmo(volver) {
    dejarInicio();
    clearTimeout(temporizador); ses = null; mod = 0; pantalla = 'retos'; modRetos = window.Ritmo;
    window.RepertorioAudio?.detener();
    window.Ritmo.abrir(caja, typeof volver === 'function' ? volver : pintarInicio, typeof volver === 'function' ? '← Oído' : undefined);
  }
  // --- Oído: intervalos, acordes, progresiones y ritmo en una sola pantalla ---
  const OIDO_K = 'repertorio-oido-sel';
  const TIPOS_OIDO = [['int', 'Intervalos'], ['acorde', 'Acordes'], ['prog', 'Progresiones']];
  const MODOS_INT = [['int-asc', 'Suben'], ['int-desc', 'Bajan'], ['int-arm', 'A la vez']];
  const temaOido = sel => (sel.tipo === 'int' ? sel.modo : sel.tipo === 'acorde' ? 'acordes' : sel.tipo === 'prog' ? 'prog-oido' : null);
  function pintarOido() {
    dejarInicio();
    clearTimeout(temporizador); ses = null; mod = 0; pantalla = 'oido'; modRetos = null; window.RepertorioAudio?.detener();
    const g = leer(OIDO_K, null);
    let sel = { tipo: 'int', modo: 'int-asc', ...(g && typeof g === 'object' && !Array.isArray(g) ? g : {}) };
    if (!TIPOS_OIDO.some(t => t[0] === sel.tipo)) sel.tipo = 'int';
    if (!MODOS_INT.some(m => m[0] === sel.modo)) sel.modo = 'int-asc';
    const est = N.estadisticas(todas());
    const elegir = (c, grupo) => { sel = { ...sel, ...c }; guardar(OIDO_K, { tipo: sel.tipo, modo: sel.modo }); window.RepertorioAudio?.detener(); dibujar(); caja.querySelector(`[data-g="${grupo}"][aria-pressed="true"]`)?.focus({ preventScroll: true }); };
    const seg = (grupo, etiqueta, lista, actual, fn) => el('div', { className: 'tg', rol: 'group', 'aria-label': etiqueta },
      ...lista.map(([v, t]) => el('button', { type: 'button', 'data-g': grupo, 'data-sel': v, 'aria-pressed': String(v === actual), onclick: () => fn(v) }, t)));
    function dibujar() {
      const id = temaOido(sel), partes = [];
      partes.push(el('div', { className: 'parte' }, el('h3', {}, 'Qué quieres entrenar'), seg('tipo', 'Tipo de ejercicio', TIPOS_OIDO, sel.tipo, v => elegir({ tipo: v }, 'tipo'))));
      if (sel.tipo === 'int') partes.push(el('div', { className: 'parte' }, el('h3', {}, 'Cómo suena'), seg('modo', 'Cómo suena', MODOS_INT, sel.modo, v => elegir({ modo: v }, 'modo'))));
      if (id) {
        const T = N.TEMAS[id], nv = nivelDe(id);
        partes.push(el('div', { className: 'parte pr-tema', 'data-tema': id },
          el('h3', {}, 'Nivel'),
          el('div', { className: 'tg', rol: 'group', 'aria-label': 'Nivel de ' + T.nombre },
            ...T.niveles.map(n => el('button', { type: 'button', 'data-g': 'nivel', 'aria-pressed': String(n.id === nv), title: n.nombre, onclick: () => { pref.nivel[id] = n.id; guardar(PREF, pref); dibujar(); caja.querySelector('[data-g="nivel"][aria-pressed="true"]')?.focus({ preventScroll: true }); } },
              n.id + ' · ' + n.nombre, el('small', { className: 'pr-pct' }, ' ' + pct(N.precision(est, id, n.id)))))),
          el('p', { className: 'pr-acc' }, el('button', { type: 'button', className: 'primario', id: 'pr-oido-empezar', onclick: () => { volverOido = true; empezar(id, nv, 10); } }, 'Empezar · 10'), ' ', el('button', { type: 'button', onclick: () => { volverOido = true; empezar(id, nv, 20); } }, 'Empezar · 20'),
            window.Lecciones && window.Lecciones.dePorTema(id) ? [' ', el('button', { type: 'button', className: 'b-leccion', onclick: () => pintarLeccion(id) }, '📖 Lección')] : null)));
      } else {
        partes.push(el('div', { className: 'parte' }, el('h3', {}, 'Dictado rítmico'), el('p', { className: 'a' }, 'Escuchas un compás y eliges el ritmo escrito con figuras.'),
          el('p', {}, el('button', { type: 'button', className: 'primario', id: 'pr-oido-ritmo', onclick: () => pintarRitmo(pintarOido) }, window.Ritmo && window.Ritmo.abrir ? 'Abrir dictado rítmico' : 'No disponible'))));
      }
      caja.replaceChildren(barra(el('button', { type: 'button', title: volverHoy ? 'Volver a Hoy' : 'Volver a Practicar', onclick: () => (volverHoy ? pintarHoy() : pintarInicio()) }, volverHoy ? '← Hoy' : '← Practicar'), 'Oído'),
        el('div', { className: 'ccuerpo', 'data-oido': '1' }, el('h2', {}, 'Oído'), el('p', { className: 'a' }, 'Escucha y responde. Lo que fallas vuelve a salir más adelante.'), ...partes));
    }
    dibujar(); caja.focus({ preventScroll: true });
  }
  function pintarProgresiones() {
    dejarInicio();
    clearTimeout(temporizador); ses = null; mod = 0; pantalla = 'retos'; modRetos = window.Progresiones;
    window.RepertorioAudio?.detener();
    window.Progresiones.abrir(caja, pintarInicio);
  }
  // Tarjeta con el tiempo practicado que llegó desde el temporizador (solo si ya llegó alguna sesión).
  function tiempoTimer() {
    const T = window.RepertorioTimer, r = T && T.resumenActual();
    if (!r || !r.registros) return null;
    return el('div', { className: 'parte', id: 'pr-timer-stats' }, el('h3', {}, 'Tiempo de práctica (temporizador)'),
      el('p', { className: 'pr-datos' }, el('b', {}, 'Hoy: '), T.minutos(r.hoy) + ' min · ', el('b', {}, '7 días: '), T.minutos(r.semana) + ' min · ', el('b', {}, 'Racha: '), r.racha + (r.racha === 1 ? ' día' : ' días')),
      el('div', { className: 'chips' }, ...T.AREAS.filter(a => r.areas[a] > 0).map(a => el('span', { className: 'chip' }, el('b', {}, T.NOMBRES[a]), el('i', { className: 'rom' }, T.minutos(r.areas[a]) + ' min')))));
  }
  // --- estadísticas: tarjetas, barras de los últimos 7 días y una barra de acierto por tema ---
  const colorPct = p => (p == null ? 'var(--line)' : p >= 0.85 ? '#3f9b4a' : p >= 0.6 ? '#d9a400' : 'var(--peligro)');
  const diaCorto = f => new Date(f + 'T12:00:00').toLocaleDateString('es', { weekday: 'short' }).replace('.', '');
  const tarjeta = (valor, rotulo) => el('div', { className: 'est-tarjeta' }, el('b', {}, String(valor)), el('span', {}, rotulo));
  function barrasSemana(semana) {
    const max = Math.max(1, ...semana.map(d => d.n));
    return el('div', { className: 'est-barras', rol: 'img', 'aria-label': 'Preguntas por día: ' + semana.map(d => diaCorto(d.f) + ' ' + d.n).join(', ') },
      ...semana.map((d, i) => el('div', { className: 'est-col' + (i === semana.length - 1 ? ' hoy' : '') },
        el('i', {}, d.n ? String(d.n) : ''),
        el('div', { className: 'est-pila' }, el('span', { className: 'est-barra', style: 'height:' + (d.n ? Math.max(6, Math.round(d.n / max * 100)) : 2) + '%;background:' + (d.n ? colorPct(d.a / d.n) : 'var(--line)') })),
        el('small', {}, diaCorto(d.f)))));
  }
  function medidorTema(x, est) {
    const p = N.precision(est, x.tema, x.nivel);
    return el('div', { className: 'est-tema' },
      el('div', { className: 'est-tema-cab' }, el('b', {}, N.TEMAS[x.tema].nombre + ' · nivel ' + x.nivel), el('span', {}, pct(p) + ' · ' + x.t.n + ' preguntas')),
      el('div', { className: 'est-medidor', rol: 'img', 'aria-label': 'Acierto reciente ' + pct(p) }, el('span', { style: 'width:' + Math.round((p || 0) * 100) + '%;background:' + colorPct(p) })));
  }
  // Empezar el historial de cero: sesiones (servidor y este dispositivo) y estadísticas locales de Reconocer, Progresiones, Escalas y Retos. No se puede deshacer.
  // Respuestas de Reconocer acordes, Progresiones y Escalas (conteo por día, aparte de las sesiones de leer notas).
  const diasHechos = () => { try { return window.RepertorioLocal.diasContados ? window.RepertorioLocal.diasContados() : {}; } catch (e) { return {}; } };   // si local.js es viejo, Practicar abre igual
  const diasTimer = () => { try { return window.RepertorioTimer.diasSemanaActual ? window.RepertorioTimer.diasSemanaActual() : {}; } catch (e) { return {}; } };   // últimos 7 días; si es viejo, Practicar abre igual
  const rachaTotal = lista => N.racha([...lista, ...Object.keys(diasHechos()).map(f => ({ f })), ...Object.entries(diasTimer()).filter(([, s]) => s > 0).map(([f]) => ({ f }))], hoy());
  // Puntos de los últimos 7 días: relleno si ese día se practicó algo (notas, acordes/progresiones/escalas o el temporizador).
  function puntosSemana(lista) {
    const porDia = {}; for (const s of lista) porDia[s.f] = (porDia[s.f] || 0) + s.n;
    const dh = diasHechos(), dt = diasTimer(), hoyF = hoy(), dias = [];
    for (let i = 6; i >= 0; i--) { const d = new Date(); d.setDate(d.getDate() - i); const f = d.toLocaleDateString('en-CA'); dias.push(f); }
    return el('p', { className: 'pr-datos', 'aria-label': 'Práctica de los últimos 7 días' },
      ...dias.map(f => el('span', {
        title: f, style: 'display:inline-block;width:.6rem;height:.6rem;margin-right:.3rem;border-radius:99px;' +
          ((porDia[f] > 0 || dh[f] > 0 || dt[f] > 0) ? 'background:var(--accent)' : 'background:var(--line)') + (f === hoyF ? ';outline:1.5px solid var(--ink)' : '')
      })));
  }
  function tarjetaOtros() {
    const d = diasHechos();
    let sem = 0;
    for (let i = 0; i < 7; i++) { const x = new Date(); x.setDate(x.getDate() - i); sem += d[x.toLocaleDateString('en-CA')] || 0; }
    if (!sem) return null;
    return el('div', { className: 'parte' }, el('h3', {}, 'Acordes, progresiones y escalas'),
      el('p', { className: 'pr-datos' }, el('b', {}, 'Hoy: '), (d[hoy()] || 0) + ' preguntas · ', el('b', {}, '7 días: '), sem + ' preguntas'));
  }
  // Mapa de calor: un cuadro por intervalo o acorde; verde = lo dominas, amarillo = regular, rojo = lo que más fallas, gris = sin datos.
  function mapaCalorUI(est) {
    const filas = N.mapaCalor(est).filter(f => f.celdas.some(c => c.v > 0));
    if (!filas.length) return null;
    return el('div', { className: 'parte', id: 'pr-mapa' }, el('h3', {}, 'Mapa de calor'),
      ...filas.map(f => el('div', { className: 'mc-fila' }, el('p', { className: 'mc-titulo' }, f.titulo),
        el('div', { className: 'mc-celdas', style: 'grid-template-columns:repeat(' + f.celdas.length + ',minmax(0,1fr))' }, ...f.celdas.map(c =>
          el('div', { className: 'mc-celda', title: c.rotulo + ': ' + (c.v ? pct(c.acierto) + ' en ' + c.v + ' intentos' : 'sin datos'), 'aria-label': c.rotulo + ': ' + (c.v ? pct(c.acierto) : 'sin datos') },
            el('span', { className: 'mc-cuadro', style: 'background:' + colorPct(c.acierto) + (c.v ? '' : ';opacity:.5') }), el('span', { className: 'mc-rot' }, c.corta)))))),
      el('p', { className: 'a' }, 'Verde: lo dominas · amarillo: regular · rojo: lo que más fallas · gris: aún sin datos.'));
  }
  // Copia del progreso: un archivo .json con tus sesiones y estadísticas de este dispositivo. Importar solo suma lo que falte.
  let avisoCopia = '';
  function descargarProgreso() {
    const L = window.RepertorioLocal; if (!L.copiaProgreso) return;
    const copia = L.copiaProgreso(), nombre = 'pianoacademia-progreso-' + hoy() + '.json';
    const url = URL.createObjectURL(new Blob([JSON.stringify(copia, null, 2)], { type: 'application/json' }));
    const a = el('a', { href: url, download: nombre }); document.body.append(a); a.click(); a.remove(); setTimeout(() => URL.revokeObjectURL(url), 2000);
    const m = document.getElementById('pr-copia-msg'); if (m) m.textContent = 'Listo: ' + nombre;
  }
  async function importarProgreso(archivo) {
    const L = window.RepertorioLocal;
    try {
      const r = L.leerCopiaProgreso(await archivo.text());
      if (!r.ok) avisoCopia = r.motivo;
      else {
        const res = L.restaurarProgreso(r.datos), c = leer(GUARDADO);
        if (c && typeof c === 'object') {
          datos.servidor = Array.isArray(c.servidor) ? c.servidor.filter(esSesion) : datos.servidor;
          datos.pend = Array.isArray(c.pend) ? c.pend.filter(esSesion) : datos.pend;
        }
        avisoCopia = res.puso.length ? `Importado: ${res.sesionesNuevas} sesiones nuevas y ${res.puso.length} conjuntos de datos actualizados.` : 'No había nada nuevo que sumar: ya lo tenías todo.';
      }
    } catch (e) { avisoCopia = 'No se pudo leer ese archivo.'; }
    pintarEstadisticas();
  }
  function tarjetaCopia() {
    const L = window.RepertorioLocal; if (!L.copiaProgreso) return null;
    const archivo = el('input', { type: 'file', accept: 'application/json,.json', hidden: true, onchange: e => { const f = e.target.files[0]; e.target.value = ''; if (f) importarProgreso(f); } });
    const nota = avisoCopia; avisoCopia = '';
    const sinc = window.Sincronizar && window.Sincronizar.tarjeta ? window.Sincronizar.tarjeta() : null;
    return el('div', { className: 'parte', id: 'pr-copia' }, sinc, el('h3', {}, 'Copia de tu progreso'),
      el('p', { className: 'a' }, 'Un archivo con tus sesiones y estadísticas de este dispositivo. Importar suma lo que falte y no borra nada.'),
      el('p', {}, el('button', { type: 'button', id: 'pr-copia-bajar', onclick: descargarProgreso }, 'Descargar copia'), ' ',
        el('button', { type: 'button', id: 'pr-copia-subir', onclick: () => archivo.click() }, 'Importar copia'), archivo),
      el('p', { className: 'a', id: 'pr-copia-msg', 'aria-live': 'polite' }, nota));
  }
  // Secciones que se abren y cierran: la pantalla queda corta y ves el resumen de cada una antes de abrirla.
  const plegable = (titulo, resumen, ...cont) => {
    const hijos = cont.filter(Boolean); if (!hijos.length) return null;
    return el('details', { className: 'est-plegable' }, el('summary', {}, el('span', { className: 'est-t' }, titulo), resumen ? el('small', {}, resumen) : null, el('span', { className: 'est-flecha', 'aria-hidden': 'true' }, '⌄')), ...hijos);
  };
  // --- tus 24 tonalidades y la ruta «Hoy en el piano» ---
  const TONOS_K = 'repertorio-tonos-v1', HOY_K = 'repertorio-hoy-v1', FECHA_D = /^\d{4}-\d{2}-\d{2}$/;
  const tonosGuardados = () => (window.Progresiones ? window.Progresiones.limpiarTonos(leer(TONOS_K, null)) : {});
  const largoTono = t => (t.endsWith('m') ? t.slice(0, -1) + ' menor' : t + ' mayor');
  const pcDe = t => { const r = t.replace(/m$/, ''); return ({ C: 0, D: 2, E: 4, F: 5, G: 7, A: 9, B: 11 }[r[0]] + (r[1] === '#' ? 1 : r[1] === 'b' ? -1 : 0) + 12) % 12; };
  const diasDesde = f => (f ? Math.max(0, Math.round((new Date(hoy() + 'T00:00') - new Date(f + 'T00:00')) / 864e5)) : null);
  const haceTxt = f => { const d = diasDesde(f); return d === null ? '' : d === 0 ? 'hoy' : d === 1 ? 'ayer' : 'hace ' + d + ' días'; };
  const poolProgs = () => { const app = window.RepertorioApp; try { return app && app.data && app.compases && app.romano && window.Progresiones ? window.Progresiones.progresiones(app.data.canciones, app) : []; } catch (e) { return []; } };
  function irAProgresion(t, volver) {
    dejarInicio(); clearTimeout(temporizador); ses = null; mod = 0; pantalla = 'retos'; modRetos = window.Progresiones; window.RepertorioAudio?.detener();
    window.Progresiones.abrir(caja, volver, { fijo: t });
  }
  function mapaTonalidades() {
    const P = window.Progresiones; if (!P) return null;
    const tonos = tonosGuardados(), dom = P.TODAS.filter(t => P.estadoTono(tonos[t]) === 'dominada').length;
    const detalle = el('p', { className: 'a tn-detalle', id: 'tn-detalle', 'aria-live': 'polite' }, dom + ' de 24 dominadas · toca una para ver el detalle');
    const celda = t => el('button', { type: 'button', className: 'tn tn-' + P.estadoTono(tonos[t]), 'aria-label': largoTono(t), onclick: () => {
      const r = tonos[t];
      detalle.replaceChildren(el('b', {}, largoTono(t)), r ? ` · ${r.a} de ${r.n} bien · ${haceTxt(r.f)} ` : ' · aún sin tocar ',
        el('button', { type: 'button', className: 'tn-ir', onclick: () => irAProgresion(t, pintarEstadisticas) }, 'Practicar'));
    } }, t.replace(/m$/, ''));
    return el('div', { className: 'parte tn-mapa' }, el('h3', {}, 'Tus 24 tonalidades'),
      el('div', { className: 'tn-fila' }, el('span', { className: 'tn-et' }, 'Mayores'), el('div', { className: 'tn-rejilla' }, ...P.TONOS.M.map(celda))),
      el('div', { className: 'tn-fila' }, el('span', { className: 'tn-et' }, 'Menores'), el('div', { className: 'tn-rejilla' }, ...P.TONOS.m.map(celda))),
      el('p', { className: 'tn-leyenda a' }, el('i', { className: 'tn-p tn-nuevo' }), ' sin tocar  ', el('i', { className: 'tn-p tn-proceso' }), ' en proceso  ', el('i', { className: 'tn-p tn-dominada' }), ' dominada (4 bien y 80 %)'),
      detalle);
  }
  const rachaDias = dias => { let k = 0; const d = new Date(hoy() + 'T00:00'); if (!dias.includes(hoy())) d.setDate(d.getDate() - 1); while (dias.includes(d.toLocaleDateString('en-CA'))) { k++; d.setDate(d.getDate() - 1); } return k; };
  function pintarHoy() {
    dejarInicio(); clearTimeout(temporizador); ses = null; mod = 0; pantalla = 'hoy'; volverOido = false; volverHoy = false; modRetos = null; window.RepertorioAudio?.detener();
    const P = window.Progresiones, tonos = tonosGuardados(), lista = todas();
    let h = leer(HOY_K, null); h = h && typeof h === 'object' && !Array.isArray(h) ? h : {};
    const dias = Array.isArray(h.dias) ? h.dias.filter(d => typeof d === 'string' && FECHA_D.test(d)).slice(-90) : [];
    const guardarHoy = () => guardar(HOY_K, h);
    const elegir = () => { const cals = [...new Set(poolProgs().map(x => x.cal))]; return P ? P.siguienteTono(tonos, Math.random, cals.length ? cals : ['M', 'm']) : 'C'; };
    if (h.f !== hoy() || !(P && P.TODAS.includes(h.tono))) h = { f: hoy(), tono: elegir(), pasos: [false, false, false], dias };
    h.dias = dias; if (!Array.isArray(h.pasos) || h.pasos.length !== 3) h.pasos = [false, false, false];
    const t = h.tono, rec = tonos[t];
    // Oído y la progresión se marcan solos; la escala la marcas tú al terminarla.
    const oidoHoy = lista.filter(s => s.f === hoy() && N.TEMAS[s.t] && N.TEMAS[s.t].grupo === 'Oído').reduce((x, s) => x + s.n, 0);
    if (oidoHoy >= 10) h.pasos[0] = true;
    if (rec && rec.f === hoy()) h.pasos[1] = true;
    const completa = h.pasos.every(Boolean);
    if (completa && !h.dias.includes(hoy())) h.dias.push(hoy());
    guardarHoy();
    const paso = (i, titulo, linea, boton, ir, manual) => el('div', { className: 'hoy-paso' + (h.pasos[i] ? ' hecho' : ''), 'data-paso': String(i) },
      manual ? el('button', { type: 'button', className: 'hoy-check', 'aria-pressed': String(h.pasos[i]), 'aria-label': 'Marcar hecho: ' + titulo, onclick: () => { h.pasos[i] = !h.pasos[i]; guardarHoy(); pintarHoy(); } }, h.pasos[i] ? '✓' : String(i + 1))
        : el('span', { className: 'hoy-check auto', 'aria-hidden': 'true' }, h.pasos[i] ? '✓' : String(i + 1)),
      el('div', { className: 'hoy-txt' }, el('b', {}, titulo), el('span', { className: 'a' }, linea)),
      el('button', { type: 'button', className: h.pasos[i] ? 'hoy-ir' : 'primario hoy-ir', id: 'hoy-ir-' + i, onclick: ir }, boton));
    const progOk = poolProgs().some(x => x.cal === (t.endsWith('m') ? 'm' : 'M'));
    const racha = rachaDias(h.dias);
    caja.replaceChildren(barra(el('button', { type: 'button', title: 'Volver a Practicar', onclick: () => pintarInicio() }, '← Practicar'), 'Hoy en el piano'),
      el('div', { className: 'ccuerpo hoy' },
        el('div', { className: 'hoy-cab' }, el('span', { className: 'tn-et' }, 'Tonalidad de hoy'), el('h2', { id: 'hoy-tono' }, largoTono(t)),
          el('p', { className: 'a' }, rec ? `${rec.a} de ${rec.n} bien · ${haceTxt(rec.f)}` : 'Aún no la has tocado en un reto'),
          el('button', { type: 'button', className: 'hoy-otra', id: 'hoy-otra', onclick: () => { const cals = [...new Set(poolProgs().map(x => x.cal))], otras = P.TODAS.filter(x => x !== t && (!cals.length || cals.includes(x.endsWith('m') ? 'm' : 'M'))); h.tono = otras.length ? otras[Math.floor(Math.random() * otras.length)] : t; h.pasos = [false, false, false]; guardarHoy(); pintarHoy(); } }, 'Cambiar tonalidad')),
        paso(0, 'Oído · 10 preguntas', oidoHoy >= 10 ? 'Hecho hoy.' : (oidoHoy ? oidoHoy + ' de 10 hoy.' : 'Intervalos, acordes o progresiones.'), 'Ir', () => { volverHoy = true; pintarOido(); }),
        paso(1, 'Progresión en ' + t, progOk ? 'Una progresión de tus canciones, tocada en ' + t + '.' : 'No hay canciones de esa calidad en tu repertorio.', 'Ir', () => (progOk ? irAProgresion(t, pintarHoy) : null)),
        paso(2, 'Escala de ' + largoTono(t), 'Los dedos de cada mano, en el piano.', 'Ir', () => { dejarInicio(); clearTimeout(temporizador); ses = null; mod = 0; pantalla = 'retos'; modRetos = window.Digitacion; window.Digitacion.abrir(caja, pintarHoy, { pc: pcDe(t), modo: t.endsWith('m') ? 'menor' : 'mayor' }); }, true),
        completa ? el('p', { className: 'hoy-listo', id: 'hoy-listo' }, 'Ruta completa. Ve a tocar.' + (racha > 1 ? ' ' + racha + ' días seguidos.' : '')) : (racha ? el('p', { className: 'a hoy-racha' }, racha + (racha === 1 ? ' día' : ' días') + ' completando la ruta') : null)));
    caja.scrollTop = 0;
  }
  function pintarEstadisticas() {
    dejarInicio();
    clearTimeout(temporizador); ses = null; pantalla = 'estadisticas'; window.RepertorioAudio?.detener();
    const lista = todas(), est = N.estadisticas(lista), semana = N.resumenSemana(lista, hoy()), deb = N.debiles(est, 8), len = N.lentos(est, 5);
    const total = lista.reduce((x, s) => x + s.n, 0), aciertos = lista.reduce((x, s) => x + s.a, 0);
    const sumaSemana = semana.reduce((x, d) => x + d.n, 0), seguidos = rachaTotal(lista);
    const filas = Object.entries(est.temas).map(([k, t]) => { const i = k.lastIndexOf(':'), tema = k.slice(0, i), nivel = Number(k.slice(i + 1)); return { tema, nivel, t }; })
      .filter(x => N.TEMAS[x.tema] && N.TEMAS[x.tema].niveles.some(v => v.id === x.nivel)).sort((a, b) => Object.keys(N.TEMAS).indexOf(a.tema) - Object.keys(N.TEMAS).indexOf(b.tema) || a.nivel - b.nivel);
    caja.replaceChildren(barra(el('button', { type: 'button', title: 'Volver a Practicar', onclick: () => pintarInicio() }, '← Practicar'), 'Estadísticas'),
      el('div', { className: 'ccuerpo est' },
        el('h2', { id: 'pr-stats', tabIndex: -1 }, total ? `${total} preguntas · ${pct(aciertos / total)}` : 'Aún no hay práctica'),
        !total && el('p', { className: 'a' }, 'Haz una sesión y aquí verás tu progreso.'),
        mapaTonalidades(),
        total ? el('div', { className: 'est-resumen' }, tarjeta(semana[semana.length - 1].n, 'hoy'), tarjeta(sumaSemana, '7 días'), tarjeta(pct(aciertos / total), 'aciertos'), tarjeta(seguidos, seguidos === 1 ? 'día seguido' : 'días seguidos')) : null,
        total ? el('div', { className: 'parte' }, el('h3', {}, 'Últimos 7 días'), barrasSemana(semana)) : null,
        deb.length ? el('div', { className: 'parte' }, el('h3', {}, 'Para repasar ahora'), el('div', { className: 'chips' }, ...deb.slice(0, 4).map(d => el('span', { className: 'chip' }, el('b', {}, d.rotulo), el('i', { className: 'rom' }, pct(d.acierto)))))) : null,
        el('div', { className: 'est-mas' },
          plegable('Tiempo practicado', 'sesiones y áreas', tiempoTimer()),
          plegable('Por tema', filas.length ? filas.length + (filas.length === 1 ? ' tema' : ' temas') : '', filas.length ? el('div', { className: 'parte' }, ...filas.map(x => medidorTema(x, est))) : null),
          plegable('Mapa de aciertos', 'dónde fallas', mapaCalorUI(est)),
          plegable('Puntos débiles y lentos', (deb.length + len.length) + ' señales', deb.length ? el('div', { className: 'parte' }, el('h3', {}, 'Puntos débiles'), el('div', { className: 'chips' }, ...deb.map(d => el('span', { className: 'chip' }, el('b', {}, d.rotulo), el('i', { className: 'rom' }, pct(d.acierto) + ' · ' + d.intentos + ' int.'))))) : null, len.length ? el('div', { className: 'parte' }, el('h3', {}, 'Los más lentos'), el('div', { className: 'chips' }, ...len.map(d => el('span', { className: 'chip' }, el('b', {}, d.rotulo), el('i', { className: 'rom' }, d.seg + ' s'))))) : null),
          plegable('Otros ejercicios', 'ritmo, escalas…', tarjetaOtros()),
          plegable('Copia y sincronización', 'respaldo y dispositivos', tarjetaCopia())),
        el('p', { className: 'est-dock' }, el('button', { type: 'button', className: 'primario', onclick: () => pintarHoy() }, 'Hoy en el piano'))));
    $('pr-stats').focus(); caja.scrollTop = 0;
  }

  // --- lecciones ---
  function pintarLeccion(tema) {
    const L = window.Lecciones && window.Lecciones.dePorTema(tema);
    if (!L) return pintarInicio();
    dejarInicio();
    clearTimeout(temporizador); ses = null; pantalla = 'leccion';
    const dibujo = v => v.tipo === 'pentagrama' ? N.svgPentagrama(v.clave, N.nota(...v.nota)) : v.tipo === 'armadura' ? N.svgArmadura(v.clave, v.f) : N.svgTeclado({ marcar: v.marcar });
    const pasos = L.temas.map((t, i) => el('button', { type: 'button', className: i === 0 || L.temas.length === 1 ? 'primario' : '', 'data-practicar': t, onclick: () => empezar(t, nivelDe(t), 10) }, 'Practicar: ' + N.TEMAS[t].nombre + ' · 10'));
    caja.replaceChildren(barra(el('button', { type: 'button', title: 'Volver a Practicar', onclick: () => pintarInicio() }, '← Practicar'), 'Lección'),
      el('div', { className: 'ccuerpo leccion' },
        el('h2', { id: 'pr-leccion', tabIndex: -1 }, L.titulo),
        el('ul', { className: 'pr-puntos' }, ...L.puntos.map(x => el('li', {}, x))),
        el('div', { className: 'pr-visuales' }, ...L.visuales.map(v => el('div', { className: 'pr-visual' }, nodoSvg(dibujo(v))))),
        el('div', { className: 'pr-pasos' }, ...pasos.flatMap(b => [el('p', {}, b)]))));
    $('pr-leccion').focus(); caja.scrollTop = 0;
  }

  // --- sonido (oído) ---
  const PREGUNTA_OIDO = { asc: 'Suenan dos notas, una y luego otra más aguda. ¿Qué intervalo es?', desc: 'Suenan dos notas, una y luego otra más grave. ¿Qué intervalo es?', arm: 'Suenan dos notas al mismo tiempo. ¿Qué intervalo es?', acorde: '¿Qué acorde suena?', prog: '¿Qué progresión suena? (en números romanos)' };
  let audioTexto = '';
  const marcarAudio = t => { audioTexto = t; const n = $('pr-audio'); if (n) n.textContent = t; };
  async function reproducir() {
    const p = ses && ses.preg;
    if (!p || p.tipo !== 'oido') return;
    const A = window.RepertorioAudio;
    try {
      if (!A) throw new Error('sin audio');
      if (!A.esPiano()) marcarAudio('Cargando el piano…');
      await A.tocar(p.pasos);
      marcarAudio('');
    } catch (e) { marcarAudio('No se pudo cargar el sonido (la primera vez necesita internet). Toca “Escuchar otra vez” para reintentar.'); }
  }

  // --- sesión ---
  function empezar(tema, nivel, total) {
    dejarInicio();
    ses = { tema, nivel, total, i: 0, hechas: [], t0: performance.now(), fase: 'pregunta', previa: null, est: N.estadisticas(todas()), errores: [] };
    mod = 0; pantalla = 'sesion'; siguiente(true);
  }
  function empezarDiaria() {
    dejarInicio();
    ses = { diaria: true, tema: null, nivel: 1, total: Infinity, i: 0, hechas: [], marcas: [], t0: performance.now(), fase: 'pregunta', previa: null, previaTema: null, est: N.estadisticas(todas()), errores: [] };
    mod = 0; pantalla = 'sesion'; siguiente(true);
  }
  const restante = () => Math.max(0, CFG.minutos * 60000 - (performance.now() - ses.t0));
  function siguiente(primera) {
    if (!ses) return;
    if (!primera && ses.fase !== 'feedback') return;
    clearTimeout(temporizador);
    // Repaso espaciado: qué toca repasar, contando también lo que ya contestaste en esta sesión.
    if (window.Repaso) ses.est.repaso = window.Repaso.calcular([...todas(), { f: hoy(), q: ses.hechas }], hoy());
    if (ses.diaria) {
      if (!primera && restante() <= 0) return terminar();
      const sel = N.elegirTemaDiario(ses.est, todas(), hoy(), nivelDe, Math.random, ses.previaTema);
      ses.tema = sel.tema; ses.nivel = sel.nivel; ses.previaTema = sel.tema;
    } else if (ses.i >= ses.total) return terminar();
    ses.preg = N.crearPregunta(ses.tema, ses.nivel, ses.est, Math.random, ses.previa);
    ses.previa = ses.preg.item; ses.fase = 'pregunta'; ses.tq = performance.now(); mod = 0;
    pintarPregunta();
  }
  function pintarPregunta(feedback) {
    const T = N.TEMAS[ses.tema], p = ses.preg, niv = T.niveles.find(n => n.id === ses.nivel), b = N.botones(ses.tema, ses.nivel);
    const hechas = ses.hechas.length, aciertos = ses.hechas.filter(h => h[1]).length;
    let visual;
    if (p.tipo === 'pentagrama') visual = nodoSvg(N.svgPentagrama(p.clave, p.nota));
    else if (p.tipo === 'armadura') visual = nodoSvg(N.svgArmadura(p.clave, p.f));
    else if (p.tipo === 'cuantas' || p.tipo === 'escala') visual = null;
    else if (p.tipo === 'oido') visual = el('div', { className: 'pr-oido' },
      el('p', { className: 'pr-pedido' }, PREGUNTA_OIDO[N.TEMAS[ses.tema].modo]),
      el('button', { type: 'button', className: 'primario pr-oir', id: 'pr-oir', onclick: () => reproducir() }, '🔊 Escuchar otra vez (R)'),
      el('p', { className: 'a', id: 'pr-audio', 'aria-live': 'polite' }, audioTexto));
    const pedido = p.pedido ? el('p', { className: 'pr-pedido', 'aria-live': 'polite' }, p.pedido) : null;
    const area = el('div', { className: 'pr-visual' }, pedido, visual);
    let respuestas = null;
    if (b.tipo === 'letras') {
      respuestas = el('div', { className: 'pr-resp' },
        b.alteraciones && el('div', { className: 'tg pr-mod', rol: 'group', 'aria-label': 'Alteración' },
          ...[['-1', '♭ bemol'], ['0', '♮ natural'], ['1', '♯ sostenido']].map(([v, t]) => el('button', { type: 'button', 'data-mod': v, 'aria-pressed': String(String(mod) === v), onclick: () => { mod = Number(v); refrescarMod(); } }, t))),
        el('div', { className: 'pr-letras' }, ...b.letras.map(l => el('button', { type: 'button', 'data-letra': l, disabled: !!feedback, onclick: () => responder({ l, a: b.alteraciones ? mod : 0 }) }, l))));
    } else if (b.tipo === 'opciones') {
      respuestas = el('div', { className: 'pr-resp' }, el('div', { className: 'pr-letras pr-opciones' }, ...b.opciones.map((o, i) =>
        el('button', { type: 'button', 'data-op': o.id, title: o.titulo, disabled: !!feedback, onclick: () => responder({ id: o.id }) }, i < 9 ? el('small', { className: 'pr-n' }, (i + 1) + ' ') : null, o.texto, o.sub ? el('small', { className: 'pr-sub' }, o.sub) : null))));
    }
    const cierre = feedback && el('div', { className: 'pr-feedback ' + (feedback.ok ? 'ok' : 'mal'), rol: 'status' },
      el('p', {}, feedback.ok ? '✓ Correcto' : '✗ ' + feedback.texto),
      !feedback.ok && el('p', {}, el('button', { type: 'button', className: 'primario', id: 'pr-sig', onclick: () => siguiente() }, ses.i >= ses.total ? 'Ver resultado' : 'Siguiente')));
    caja.replaceChildren(
      barra(el('button', { type: 'button', title: 'Salir (Esc)', onclick: () => history.back() }, '← Salir'), ses.diaria ? `Diaria · ${mmss(restante())} · ${hechas}` : `${Math.min(hechas + (feedback ? 0 : 1), ses.total)} / ${ses.total}`),
      el('div', { className: 'ccuerpo pr-sesion' },
        el('p', { className: 'a' }, T.nombre + ' · nivel ' + niv.id + ' · ' + niv.nombre + ' · ' + pct(hechas ? aciertos / hechas : null)),
        area, respuestas, cierre));
    if (feedback && !feedback.ok) $('pr-sig')?.focus();
    if (p.tipo === 'oido' && (!feedback || !feedback.ok)) reproducir();
  }
  const refrescarMod = () => caja.querySelectorAll('[data-mod]').forEach(b => b.setAttribute('aria-pressed', String(b.getAttribute('data-mod') === String(mod))));

  function responder(resp) {
    if (!ses || ses.fase !== 'pregunta') return;
    const p = ses.preg, ok = N.comprobar(p, resp), ms = Math.min(120000, Math.max(0, Math.round(performance.now() - ses.tq)));
    ses.fase = 'feedback'; ses.i++; ses.hechas.push([p.item, ok ? 1 : 0, ms]);
    if (ses.diaria) {
      ses.marcas.push([ses.tema, ses.nivel]);
      const it = ses.est.items[p.item] || (ses.est.items[p.item] = { v: 0, a: 0, ms: 0 }); it.v++; it.a += ok ? 1 : 0; it.ms += ms;   // la sesión se adapta sobre la marcha
    }
    const T = N.TEMAS[ses.tema];
    const dicho = p.tipo === 'oido' ? T.datos.find(d => d.id === resp.id).nombre : (p.tipo === 'armadura' || p.tipo === 'cuantas') ? N.botones(ses.tema, ses.nivel).opciones.find(o => o.id === resp.id).texto : (p.tipo === 'pentagrama' || p.tipo === 'escala') ? N.bonito({ l: resp.l, a: resp.a || 0 }) : N.NOMBRES_PC[((resp.pc % 12) + 12) % 12].replace(/#/g, '♯').replace(/b/g, '♭');
    const era = p.tipo === 'pentagrama' ? N.bonito(p.nota) : p.etiqueta.replace(/#/g, '♯').replace(/b/g, '♭');
    if (!ok) ses.errores.push({ item: p.item, era: p.contexto ? p.contexto + ': ' + era : era, dicho });
    const detalle = p.tipo === 'oido' && p.detalle ? ' ' + p.detalle : p.tipo === 'oido' ? ' (' + p.notas.map(N.nombreMidi).join(T.modo === 'asc' || T.modo === 'desc' ? ' → ' : ' + ').replace(/#/g, '♯') + ')' : p.detalle ? ' ' + p.detalle : '';
    pintarPregunta({ ok, texto: 'Era ' + era + detalle + ' · dijiste ' + dicho });
    if (ok) temporizador = setTimeout(() => siguiente(), CFG.pausa);
  }

  // Sesión diaria: se guarda una sesión normal por cada tema y nivel que salió (así las estadísticas no cambian).
  // Guardar a medias (al ocultar la app) y otra vez al terminar no duplica: la sesión conserva su id y reemplaza lo pendiente.
  const ponerPend = s => { const i = datos.pend.findIndex(x => x.id === s.id); if (i >= 0) datos.pend[i] = s; else datos.pend.push(s); };
  function guardarDiaria(parcial) {
    const grupos = new Map();
    ses.hechas.forEach((h, i) => { const [t, l] = ses.marcas[i], k = t + ':' + l; if (!grupos.has(k)) grupos.set(k, { tema: t, nivel: l, q: [] }); grupos.get(k).q.push(h); });
    const total = { a: 0, n: 0, ms: 0, grupos: [] };
    for (const g of grupos.values()) {
      const q = g.q.slice(0, 100), a = q.filter(h => h[1]).length, ms = Math.min(3600000, q.reduce((x, h) => x + h[2], 0));
      const k = g.tema + ':' + g.nivel, ids = ses.ids || (ses.ids = {});
      ponerPend({ id: ids[k] || (ids[k] = nuevoId()), t: g.tema, l: g.nivel, f: hoy(), n: q.length, a, ms, q });
      total.a += a; total.n += q.length; total.ms += ms; total.grupos.push({ tema: g.tema, nivel: g.nivel, a, n: q.length });
    }
    persistir();
    return total;
  }
  function guardarSesion(parcial) {
    if (!ses || !ses.hechas.length) return null;
    if (ses.diaria) return guardarDiaria(parcial);
    const n = Math.min(100, ses.hechas.length), q = ses.hechas.slice(0, n);
    const s = { id: ses.idGuardado || (ses.idGuardado = nuevoId()), t: ses.tema, l: ses.nivel, f: hoy(), n, a: q.filter(h => h[1]).length, ms: Math.min(3600000, q.reduce((x, h) => x + h[2], 0)), q };
    ponerPend(s); persistir();
    return s;
  }
  function terminar() {
    clearTimeout(temporizador);
    window.RepertorioAudio?.detener();
    const s = guardarSesion(), cfg = ses;
    ses = null; pantalla = 'resultado';
    const est = N.estadisticas(todas());
    const prefijos = new Set(cfg.hechas.map(h => h[0].split(':')[0]));
    const repasar = Object.entries(est.items).filter(([k]) => prefijos.has(k.split(':')[0])).filter(([, i]) => i.v >= 2 && i.a / i.v < 0.8).sort((a, b) => a[1].a / a[1].v - b[1].a / b[1].v).slice(0, 3);
    caja.replaceChildren(barra(el('button', { type: 'button', onclick: () => history.back() }, '← Salir'), 'Resultado'),
      el('div', { className: 'ccuerpo pr-sesion' },
        el('h2', { id: 'pr-resultado', tabIndex: -1 }, s ? `${s.a} de ${s.n} · ${pct(s.a / s.n)}` : 'Sin respuestas'),
        s && el('p', { className: 'a' }, `Tiempo: ${mmss(s.ms)} · ${Math.round(s.ms / s.n / 100) / 10} s por pregunta`),
        s && s.grupos ? el('div', { className: 'parte' }, el('h3', {}, 'Por tema'), el('div', { className: 'chips' }, ...s.grupos.map(g => el('span', { className: 'chip' }, el('b', {}, N.TEMAS[g.tema].nombre), el('i', { className: 'rom' }, g.a + '/' + g.n))))) : null,
        cfg.errores.length ? el('div', { className: 'parte' }, el('h3', {}, 'Fallos de esta sesión'), el('div', { className: 'chips' }, ...cfg.errores.map(e => el('span', { className: 'chip' }, el('b', {}, e.era), el('i', { className: 'rom' }, 'dijiste ' + e.dicho))))) : el('p', {}, 'Sin fallos. 👏'),
        repasar.length ? el('div', { className: 'parte' }, el('h3', {}, 'Para repasar'), el('div', { className: 'chips' }, ...repasar.map(([k, i]) => el('span', { className: 'chip' }, el('b', {}, N.rotulo(k)), el('i', { className: 'rom' }, pct(i.a / i.v)))))) : null,
        el('p', {}, el('button', { type: 'button', className: 'primario', id: 'pr-repetir', onclick: () => (cfg.diaria ? empezarDiaria() : empezar(cfg.tema, cfg.nivel, cfg.total)) }, cfg.diaria ? 'Otra sesión diaria' : 'Repetir'), ' ',
          el('button', { type: 'button', onclick: () => { alMenu(); } }, 'Otro ejercicio'))));
    $('pr-resultado').focus();
  }

  // --- teclado del ordenador / tablet con teclado ---
  document.addEventListener('keydown', e => {
    if (caja.hidden || !ses || e.ctrlKey || e.metaKey || e.altKey || e.defaultPrevented) return;
    if (/^(INPUT|TEXTAREA|SELECT)$/.test(e.target.tagName)) return;
    if (ses.fase === 'feedback' && (e.key === 'Enter' || e.key === ' ')) { e.preventDefault(); siguiente(); return; }
    if (ses.fase !== 'pregunta') return;
    const b = N.botones(ses.tema, ses.nivel);
    if (b.tipo === 'opciones') {
      if (e.key.toLowerCase() === 'r') { e.preventDefault(); reproducir(); }
      else if (/^[1-9]$/.test(e.key) && b.opciones[Number(e.key) - 1]) { e.preventDefault(); responder({ id: b.opciones[Number(e.key) - 1].id }); }
      return;
    }
    if (b.tipo === 'ninguno') return;
    if (e.key === '#' || e.key === '+') { mod = 1; refrescarMod(); return; }
    if (e.key === '-') { mod = -1; refrescarMod(); return; }
    if (e.key === '0' || e.key === '=') { mod = 0; refrescarMod(); return; }
    const k = e.key.toUpperCase();
    if (!/^[A-G]$/.test(k)) return;
    e.preventDefault();
    if (b.tipo === 'letras') return responder({ l: k, a: b.alteraciones ? mod : 0 });
    const pc = (N.PC[k] + mod + 12) % 12;
    if (b.pcs.some(x => x.pc === pc)) responder({ pc });
  });

  // --- abrir y cerrar ---
  function abrir() {
    origenFoco = $('practica-btn');
    history.pushState({ practica: true }, '');
    pantalla = 'inicio'; yInicio = 0;
    caja.hidden = false; document.body.classList.add('fija');
    pintarInicio(); caja.focus({ preventScroll: true }); caja.scrollTop = 0;
  }
  function cerrar() {
    window.RepertorioAudio?.detener();
    if (ses && ses.hechas.length >= 1) guardarSesion();        // una sesión a medias se conserva si respondiste al menos 1
    clearTimeout(temporizador); ses = null;
    caja.hidden = true; document.body.classList.remove('fija');
    const o = origenFoco && origenFoco.isConnected ? origenFoco : $('practica-btn');
    if (o) setTimeout(() => o.focus({ preventScroll: true }), 0);
    origenFoco = null;
  }
  // Si cierras la app o bloqueas el teléfono a mitad de una sesión, lo respondido (aunque sea una sola) queda guardado en el aparato y se sube después.
  const guardarAlOcultar = () => { if (ses && ses.hechas.length >= 1) guardarSesion(true); };
  document.addEventListener('visibilitychange', () => { if (document.hidden) guardarAlOcultar(); });
  window.addEventListener('pagehide', guardarAlOcultar);
  // Atrás dentro de Practicar (sesión, resultado, lección, estadísticas) vuelve al menú de Practicar; solo desde el menú se sale.
  window.addEventListener('popstate', () => {
    if (caja.hidden) return;
    const A = window.RepertorioApp;
    if (A && performance.now() - A.cerroCancionEn < 300) return;   // ese atrás cerró la canción que abriste desde aquí
    if (pantalla === 'inicio') return cerrar();
    if (pantalla === 'retos' && modRetos && modRetos.atras()) { history.pushState({ practica: true }, ''); return; }
    if (ses && ses.hechas.length >= 1) guardarSesion();        // igual que al salir: una sesión a medias se conserva
    history.pushState({ practica: true }, '');
    alMenu();
    caja.focus({ preventScroll: true });
  });
  $('practica-btn').addEventListener('click', abrir);
  window.RepertorioPractica = { CFG, datos, todas, empezar, responder: r => responder(r), estadoSesion: () => ses };
})();
