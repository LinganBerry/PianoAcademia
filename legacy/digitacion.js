// Digitación de escalas: qué dedo va en cada nota de las 24 escalas (12 mayores y 12 menores), mano derecha, izquierda o las dos, en una o dos octavas.
// Se ve sobre un teclado, nota por nota o sonando a tu tempo. Los dedos son los estándar de conservatorio (1 = pulgar … 5 = meñique).
// La lógica (escalas, dedos, avisos de cruce) no usa el DOM ni el audio y se prueba en test/; la pantalla se abre desde Practicar.
(function (raiz) {
  'use strict';
  const MODOS = {
    mayor: { nombre: 'Mayor', grados: [0, 2, 4, 5, 7, 9, 11], familia: 'M' },
    menor: { nombre: 'Menor natural', grados: [0, 2, 3, 5, 7, 8, 10], familia: 'm' },
    armonica: { nombre: 'Menor armónica', grados: [0, 2, 3, 5, 7, 8, 11], familia: 'm' },
    melodica: { nombre: 'Menor melódica', grados: [0, 2, 3, 5, 7, 9, 11], familia: 'm' },   // subiendo; los dedos son los de la menor natural
    // Modos: mismas notas que una mayor (rot = en qué grado de ella empiezan). Cada nota lleva el dedo que tiene en esa mayor.
    dorica: { nombre: 'Dórica', grados: [0, 2, 3, 5, 7, 9, 10], familia: 'M', rot: 1 },
    frigia: { nombre: 'Frigia', grados: [0, 1, 3, 5, 7, 8, 10], familia: 'M', rot: 2 },
    lidia: { nombre: 'Lidia', grados: [0, 2, 4, 6, 7, 9, 11], familia: 'M', rot: 3 },
    mixolidia: { nombre: 'Mixolidia', grados: [0, 2, 4, 5, 7, 9, 10], familia: 'M', rot: 4 },
    locria: { nombre: 'Locria', grados: [0, 1, 3, 5, 6, 8, 10], familia: 'M', rot: 6 },
    cromatica: { nombre: 'Cromática', grados: [0, 1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11], familia: 'M', cromatica: true }
  };
  const NOMBRES = {
    M: ['Do', 'Re♭', 'Re', 'Mi♭', 'Mi', 'Fa', 'Fa♯', 'Sol', 'La♭', 'La', 'Si♭', 'Si'],
    m: ['Do', 'Do♯', 'Re', 'Mi♭', 'Mi', 'Fa', 'Fa♯', 'Sol', 'Sol♯', 'La', 'Si♭', 'Si']
  };
  // Dedos de UNA octava subiendo, por nota de la tónica (0 = Do … 11 = Si): [mano derecha, mano izquierda]. Las menores natural y armónica comparten dedos.
  const DEDOS = {
    M: {
      0: ['12312345', '54321321'], 1: ['23123412', '32143213'], 2: ['12312345', '54321321'], 3: ['31234123', '32143213'],
      4: ['12312345', '54321321'], 5: ['12341234', '54321321'], 6: ['23412312', '43213214'], 7: ['12312345', '54321321'],
      8: ['34123123', '32143213'], 9: ['12312345', '54321321'], 10: ['41231234', '32143213'], 11: ['12312345', '43214321']
    },
    m: {
      0: ['12312345', '54321321'], 1: ['34123123', '32143213'], 2: ['12312345', '54321321'], 3: ['31234123', '21432132'],
      4: ['12312345', '54321321'], 5: ['12341234', '54321321'], 6: ['34123123', '43213214'], 7: ['12312345', '54321321'],
      8: ['34123123', '32132143'], 9: ['12312345', '54321321'], 10: ['41231234', '21321432'], 11: ['12312345', '43213214']
    }
  };
  // En la menor armónica la 7.ª sube medio tono y a veces cambia dónde cae el pulgar: estas tónicas llevan dedos propios.
  // Melódica subiendo: en estas tónicas el La♯/Re♯ sube y el pulgar de la menor natural caería en negra, así que el dedo 4 pasa por esa nota.
  const MELODICA = { 1: ['34123412', null], 6: ['34123412', null], 11: [null, '43214321'] };
  const ARMONICA = { 11: ['12312345', '43214321'] };   // Si menor armónica, izquierda: el pulgar no puede caer en el La♯
  const NEGRAS = [1, 3, 6, 8, 10];
  const esNegra = midi => NEGRAS.includes(((midi % 12) + 12) % 12);
  const nombre = (modo, pc) => NOMBRES[MODOS[modo].familia][pc];

  /** Cromática: pulgar (1) en las teclas blancas y dedo 3 en las negras; entre dos blancas seguidas (Mi–Fa, Si–Do) van dos pulgares.
   *  Se termina en el dedo 3 si la nota anterior fue pulgar. Sirve igual para las dos manos y desde cualquier nota. */
  function cromatica(pc, mano, octavas) {
    const n = octavas === 2 ? 2 : 1, base = (mano === 'd' ? 60 : 48) + pc;
    const notas = Array.from({ length: 12 * n + 1 }, (_, i) => ({ midi: base + i, dedo: esNegra(base + i) ? 3 : 1 }));
    const ult = notas[notas.length - 1], pen = notas[notas.length - 2];
    if (ult.dedo === 1 && pen.dedo === 1) ult.dedo = 3;
    return notas;
  }
  /** Notas de la escala subiendo, con su dedo. mano: 'd' | 'i'. La derecha empieza en la octava 4 y la izquierda en la 3. */
  function escala(modo, pc, mano, octavas) {
    const M = MODOS[modo]; if (!M) return [];
    if (M.cromatica) return cromatica(pc, mano, octavas);
    const MAYOR = [0, 2, 4, 5, 7, 9, 11];
    const padre = M.rot ? (pc - MAYOR[M.rot] + 12) % 12 : pc;
    const par = (modo === 'armonica' && ARMONICA[pc]) || (M.rot ? DEDOS.M[padre] : DEDOS[M.familia][pc]);
    const sobre = modo === 'melodica' && MELODICA[pc] && MELODICA[pc][mano === 'd' ? 0 : 1];
    const patron = (sobre || par[mano === 'd' ? 0 : 1]).split('').map(Number);
    const n = octavas === 2 ? 2 : 1;
    const base = (mano === 'd' ? 60 : 48) + pc;
    const semis = [];
    for (let o = 0; o < n; o++) for (const g of M.grados) semis.push(g + 12 * o);
    semis.push(12 * n);
    let dedos = patron;
    if (n === 2) dedos = [...patron.slice(0, 7), mano === 'd' ? patron[0] : patron[7], ...patron.slice(1)];
    if (n === 2 && modo === 'melodica' && sobre && mano === 'd') dedos = [3, 4, 1, 2, 3, 4, 1, 2, 3, 1, 2, 3, 4, 1, 2];
    if (M.rot) {   // el ciclo de la mayor, empezando en el grado `rot`
      const dedoDe = d => { const r = d % 7; return d < 7 ? patron[d] : r === 0 ? (mano === 'd' ? patron[0] : patron[7]) : patron[r]; };
      dedos = semis.map((_, i) => dedoDe(M.rot + i));
    }
    return semis.map((s, i) => ({ midi: base + s, dedo: dedos[i] }));
  }
  /** Aviso cuando hay cruce entre dos notas seguidas (según el orden en que se tocan): pulgar por debajo, o dedo por encima del pulgar. */
  function aviso(antes, ahora) {
    if (!antes || !ahora) return '';
    if (ahora === 1 && antes >= 3) return 'El pulgar pasa por debajo del dedo ' + antes + '.';
    if (antes === 1 && ahora >= 3) return 'El dedo ' + ahora + ' pasa por encima del pulgar.';
    return '';
  }
  /** Orden en que se tocan los pasos: 'sube' 0..n-1, 'baja' n-1..0, 'ida' sube y baja sin repetir la nota de arriba. */
  function camino(n, dir) {
    const sube = Array.from({ length: n }, (_, i) => i);
    if (dir === 'baja') return sube.reverse();
    if (dir === 'ida') return [...sube, ...sube.slice(0, -1).reverse()];
    return sube;
  }
  /** Reto: una escala al azar (tipo, tónica y mano). Sale el nombre y los dedos quedan tapados hasta que los pidas. `rnd` se puede inyectar para probarlo. */
  function retoAzar(rnd = Math.random) {
    const modos = Object.keys(MODOS);
    return { modo: modos[Math.floor(rnd() * modos.length)], pc: Math.floor(rnd() * 12), mano: rnd() < 0.5 ? 'd' : 'i' };
  }
  const api = { MODOS, NOMBRES, DEDOS, esNegra, nombre, escala, aviso, camino, retoAzar };
  raiz.Digitacion = api;
  if (typeof document === 'undefined' || !raiz.RepertorioLocal) return;

  // ---------- pantalla (dentro de la capa de Practicar) ----------
  const el = (tag, props = {}, ...kids) => {
    const n = document.createElement(tag);
    for (const [k, v] of Object.entries(props)) k === 'rol' ? n.setAttribute('role', v) : k.includes('-') ? n.setAttribute(k, v) : (n[k] = v);
    n.append(...kids.flat().filter(k => k != null && k !== false));
    return n;
  };
  const { leer, guardar } = raiz.RepertorioLocal, PREF = 'repertorio-digitacion-pref';
  const PREF0 = { modo: 'mayor', pc: 0, mano: 'ambas', octavas: 1, dir: 'ida', bpm: 60 };
  let caja = null, volverFn = null, pref = { ...PREF0 }, paso = 0, reloj = null, vista = 'menu', reto = null;   // reto: null o { oculto }

  const tonos = () => { const h = pref.mano !== 'i' ? escala(pref.modo, pref.pc, 'd', pref.octavas) : [], l = pref.mano !== 'd' ? escala(pref.modo, pref.pc, 'i', pref.octavas) : []; return { d: h, i: l }; };
  const largo = () => (pref.modo === 'cromatica' ? 12 * pref.octavas + 1 : pref.octavas === 2 ? 15 : 8);
  const ruta = () => camino(largo(), pref.dir);

  /** Teclado SVG con el número de dedo sobre cada nota. Tiene el rango de las notas que se tocan. */
  function teclado(notas, activo, sinDedos) {
    const todas = [...notas.d, ...notas.i].map(x => x.midi);
    let ini = Math.min(...todas), fin = Math.max(...todas);
    while (esNegra(ini)) ini--; while (esNegra(fin)) fin++;
    const blancas = []; for (let m = ini; m <= fin; m++) if (!esNegra(m)) blancas.push(m);
    const W = 24, H = 150, ancho = blancas.length * W, X = new Map();
    blancas.forEach((m, k) => X.set(m, k * W + W / 2));
    const negras = []; for (let m = ini; m <= fin; m++) if (esNegra(m) && X.has(m - 1) && X.has(m + 1)) { X.set(m, (X.get(m - 1) + X.get(m + 1)) / 2); negras.push(m); }
    const dos = notas.d.length && notas.i.length;
    const act = new Set(activo.map(a => a.midi));
    let s = '<svg class="dg-teclado" viewBox="0 0 ' + ancho + ' ' + (H + 18) + '" role="img" aria-label="Teclado con los dedos de la escala">';
    blancas.forEach(m => { s += '<rect class="dg-b' + (act.has(m) ? ' act' : '') + '" x="' + (X.get(m) - W / 2 + .5) + '" y="0" width="' + (W - 1) + '" height="' + H + '" rx="3"/>'; });
    negras.forEach(m => { s += '<rect class="dg-n' + (act.has(m) ? ' act' : '') + '" x="' + (X.get(m) - 7.5) + '" y="0" width="15" height="92" rx="2.5"/>'; });
    const pon = (lista, cls, yB, yN) => lista.forEach(({ midi, dedo }) => {
      const y = esNegra(midi) ? yN : yB;
      s += '<g class="' + cls + (act.has(midi) ? ' act' : '') + '"><circle cx="' + X.get(midi) + '" cy="' + y + '" r="10"/><text x="' + X.get(midi) + '" y="' + (y + 4.5) + '" text-anchor="middle">' + dedo + '</text></g>';
    });
    if (!sinDedos) { pon(notas.d, 'dg-d', dos ? 100 : 114, dos ? 36 : 68); pon(notas.i, 'dg-i', dos ? 128 : 114, dos ? 62 : 68); }
    blancas.forEach(m => { if (m % 12 === 0) s += '<text class="dg-et" x="' + X.get(m) + '" y="' + (H + 14) + '" text-anchor="middle">Do' + (Math.floor(m / 12) - 1) + '</text>'; });
    return s + '</svg>';
  }

  function parar() { if (reloj) { clearTimeout(reloj); reloj = null; } if (raiz.RepertorioAudio) raiz.RepertorioAudio.detener(); }
  function sonarPaso() {
    const n = tonos(), idx = ruta()[paso], midis = [];
    if (n.d[idx]) midis.push(n.d[idx].midi);
    if (n.i[idx]) midis.push(n.i[idx].midi);
    if (raiz.RepertorioAudio) raiz.RepertorioAudio.tocar([{ midis, en: 0, dur: 1.1 }]).catch(() => {});
  }
  function reproducir() {
    if (reloj) { parar(); return pintar(true); }
    paso = 0; pintar(true); sonarPaso();
    const siguiente = () => {
      reloj = setTimeout(() => {
        if (paso >= ruta().length - 1) { reloj = null; return pintar(true); }
        paso++; pintar(true); sonarPaso(); siguiente();
      }, 30000 / pref.bpm);
    };
    siguiente();
  }
  const ir = d => { parar(); paso = Math.max(0, Math.min(ruta().length - 1, paso + d)); pintar(true); sonarPaso(); };
  const cambiar = c => { const sonaba = !!reloj; parar(); reto = null; Object.assign(pref, c); if (pref.octavas === 2 && pref.mano === 'ambas') pref.mano = 'd'; paso = 0; guardar(PREF, pref); pintar(); if (sonaba) reproducir(); };

  function nuevoReto() {
    parar();
    const r = retoAzar();
    Object.assign(pref, { modo: r.modo, pc: r.pc, mano: r.mano, octavas: 1 });
    reto = { oculto: true }; paso = 0; guardar(PREF, pref); pintar();
  }
  // parcial: mientras suena la escala solo se redibujan las piezas que cambian (teclado, dedos, aviso, mandos); así las filas de tonos y modos no se interrumpen al deslizarlas.
  function pintar(parcial) {
    vista = 'menu';
    const n = tonos(), r = ruta(), idx = r[Math.min(paso, r.length - 1)], hay = !!reloj;
    const activo = [n.d[idx], n.i[idx]].filter(Boolean);
    const previo = r[paso - 1];
    const avisos = [['Derecha', n.d], ['Izquierda', n.i]].filter(([, l]) => l.length).map(([t, l]) => ({ t, txt: paso > 0 ? aviso(l[previo].dedo, l[idx].dedo) : '' })).filter(x => x.txt);
    const seg = (campo, opciones, etiqueta) => el('div', { className: 'tg', rol: 'group', 'aria-label': etiqueta }, ...opciones.map(([v, t, off]) =>
      el('button', { type: 'button', 'data-op': campo + ':' + v, 'aria-pressed': String(pref[campo] === v), disabled: !!off, onclick: () => cambiar({ [campo]: v }) }, t)));
    const filaDedos = (titulo, lista, cls) => lista.length ? el('div', { className: 'dg-fila' }, el('span', { className: 'dg-tit ' + cls }, titulo),
      el('div', { className: 'dg-nums' }, ...lista.map((x, k) => el('span', { className: 'dg-num' + (k === idx ? ' ahora ' + cls : '') }, String(x.dedo))))) : null;
    const titulo = nombre(pref.modo, pref.pc) + ' ' + MODOS[pref.modo].nombre.toLowerCase();
    const oculto = !!(reto && reto.oculto), manoTxt = pref.mano === 'd' ? 'derecha' : pref.mano === 'i' ? 'izquierda' : 'ambas manos';
    const nota = pref.modo === 'cromatica' ? 'Pulgar en blancas, dedo 3 en negras; dos pulgares entre Mi–Fa y Si–Do.' : pref.octavas === 2 ? 'Con dos octavas se toca una mano a la vez.' : '';
    const caja2 = el('div', { className: 'ccuerpo dg', 'data-digitacion': '1' },
      el('div', { className: 'dg-cab' },
        el('div', { className: 'dg-tt' }, el('h2', {}, titulo), el('span', { className: 'a' }, oculto ? 'Reto: tócala y luego mira los dedos' : (pref.mano === 'ambas' ? 'Ambas manos' : 'Mano ' + manoTxt) + ' · 1 pulgar … 5 meñique')),
        el('button', { type: 'button', id: 'dg-reto-ir', className: 'dg-dado', 'aria-label': 'Reto al azar', title: 'Reto al azar', onclick: nuevoReto }, '🎲')),
      el('div', { className: 'dg-tonos', rol: 'group', 'aria-label': 'Tonalidad' }, ...NOMBRES[MODOS[pref.modo].familia].map((t, pc) =>
        el('button', { type: 'button', 'data-pc': String(pc), 'aria-pressed': String(pref.pc === pc), onclick: () => cambiar({ pc }) }, t))),
      el('div', { className: 'dg-tonos dg-modos', rol: 'group', 'aria-label': 'Tipo de escala' }, ...Object.entries(MODOS).map(([k, m]) =>
        el('button', { type: 'button', 'data-modo': k, 'aria-pressed': String(pref.modo === k), onclick: () => cambiar({ modo: k }) }, m.nombre.replace('Menor ', 'Men. ').replace('natural', 'nat.')))),
      el('div', { className: 'dg-doble' },
        seg('mano', [['d', 'Der.'], ['i', 'Izq.'], ['ambas', 'Ambas', pref.octavas === 2]], 'Mano'),
        seg('octavas', [[1, '1 oct.'], [2, '2 oct.']], 'Octavas')),
      el('div', { className: 'dg-tec', id: 'dg-tec' }),
      oculto
        ? el('div', { className: 'dg-reto', id: 'dg-reto' }, el('button', { type: 'button', className: 'primario', id: 'dg-ver', onclick: () => { reto.oculto = false; pintar(); } }, 'Ver los dedos'))
        : el('div', { className: 'dg-dedos' }, filaDedos('Der.', n.d, 'd'), filaDedos('Izq.', n.i, 'i')),
      el('div', { className: 'dg-aviso', 'aria-live': 'polite', id: 'dg-aviso' }, el('b', {}, 'Paso ' + (paso + 1) + '/' + r.length + (hay ? ' · sonando' : '')),
        avisos.length ? avisos.map(a => el('span', {}, ' ' + (n.d.length && n.i.length ? a.t + ': ' : '') + a.txt)) : (nota ? el('span', { className: 'a' }, ' ' + nota) : null)),
      el('div', { className: 'dg-dock' },
        el('div', { className: 'dg-mandos' },
          el('button', { type: 'button', id: 'dg-ant', 'aria-label': 'Nota anterior', disabled: paso === 0, onclick: () => ir(-1) }, '‹'),
          el('button', { type: 'button', className: 'primario', id: 'dg-play', onclick: reproducir }, hay ? 'Parar' : 'Reproducir'),
          el('button', { type: 'button', id: 'dg-sig', 'aria-label': 'Nota siguiente', disabled: paso >= r.length - 1, onclick: () => ir(1) }, '›')),
        el('div', { className: 'dg-tempo' }, seg('dir', [['sube', '↑'], ['baja', '↓'], ['ida', '↕']], 'Dirección'),
          el('div', { className: 'paso', rol: 'group', 'aria-label': 'Tempo: 2 notas por pulso' },
            el('button', { type: 'button', id: 'dg-menos', 'aria-label': 'Más lento', onclick: () => cambiar({ bpm: Math.max(30, pref.bpm - 5) }) }, '−'),
            el('span', { className: 'dg-bpm', id: 'dg-bpm' }, String(pref.bpm)),
            el('button', { type: 'button', id: 'dg-mas', 'aria-label': 'Más rápido', onclick: () => cambiar({ bpm: Math.min(160, pref.bpm + 5) }) }, '+')))));
    caja2.querySelector('#dg-tec').innerHTML = teclado(n, activo, !!(reto && reto.oculto));
    const barra = el('div', { className: 'cbarra' }, el('button', { type: 'button', title: 'Volver a Practicar', onclick: () => { parar(); vista = 'fuera'; volverFn(); } }, '← Practicar'), el('span', { className: 'ctitulo visto' }, 'Digitación'));
    const actual = parcial && caja.querySelector('[data-digitacion]');
    if (actual) {
      for (const sel of ['.dg-tt', '#dg-tec', '.dg-dedos', '.dg-reto', '#dg-aviso', '.dg-mandos']) { const v = actual.querySelector(sel), nu = caja2.querySelector(sel); if (v && nu) v.replaceWith(nu); }
      return;
    }
    const y = caja.scrollTop;
    caja.replaceChildren(barra, caja2); caja.scrollTop = y;
  }

  api.abrir = (cajaPracticar, volver, inicio) => {
    caja = cajaPracticar; volverFn = volver; paso = 0; reloj = null; reto = null;
    const g = leer(PREF) || {};
    pref = { ...PREF0, ...(typeof g === 'object' && !Array.isArray(g) ? g : {}) };
    if (!MODOS[pref.modo]) pref.modo = 'mayor';
    if (!Number.isInteger(pref.pc) || pref.pc < 0 || pref.pc > 11) pref.pc = 0;
    if (!['d', 'i', 'ambas'].includes(pref.mano)) pref.mano = 'ambas';
    if (pref.octavas !== 2) pref.octavas = 1;
    if (pref.octavas === 2 && pref.mano === 'ambas') pref.mano = 'd';
    if (!['sube', 'baja', 'ida'].includes(pref.dir)) pref.dir = 'ida';
    if (!Number.isInteger(pref.bpm) || pref.bpm < 30 || pref.bpm > 160) pref.bpm = 60;
    if (inicio && Number.isInteger(inicio.pc) && inicio.pc >= 0 && inicio.pc <= 11 && MODOS[inicio.modo]) { pref.pc = inicio.pc; pref.modo = inicio.modo; paso = 0; guardar(PREF, pref); }
    pintar(); caja.focus({ preventScroll: true });
  };
  api.atras = () => { parar(); return false; };
  document.addEventListener('visibilitychange', () => { if (document.hidden) parar(); });
})(typeof window !== 'undefined' ? window : globalThis);
