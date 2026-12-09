// Pantalla "Teoría": escalas, modos, diccionario de acordes, tonalidades (armadura, relativos y funciones) y círculo de quintas.
// La teoría la calcula la librería Tonal (https://github.com/tonaljs/tonal, licencia MIT),
// incluida tal cual en vendor/tonal.min.js. Aquí solo se dibuja. Nada de esto toca el servidor.
(() => {
  'use strict';
  const $ = id => document.getElementById(id);
  const SVG = 'http://www.w3.org/2000/svg';
  const el = (tag, props = {}, ...kids) => {
    const n = document.createElement(tag);
    for (const [k, v] of Object.entries(props)) k.includes('-') ? n.setAttribute(k, v) : (n[k] = v);
    n.append(...kids.flat().filter(k => k != null && k !== false));
    return n;
  };
  const sv = (tag, attrs = {}, ...kids) => {
    const n = document.createElementNS(SVG, tag);
    for (const [k, v] of Object.entries(attrs)) n.setAttribute(k, v);
    n.append(...kids);
    return n;
  };

  // Una tónica por tono, con el nombre que se usa en la práctica (Db, Eb, F#, Ab, Bb), igual que en los retos.
  const TONICAS = ['C', 'Db', 'D', 'Eb', 'E', 'F', 'F#', 'G', 'Ab', 'A', 'Bb', 'B'];
  // Botón de la tónica elegida: si viene de otro lado con otro nombre (G# del círculo), se marca la del mismo tono.
  const tonicaMarcada = () => TONICAS.find(t => T.Note.chroma(t) === T.Note.chroma(est.tonica)) || est.tonica;
  // Las otras escalas que de verdad se usan al piano: las pentatónicas y el blues (pop, gospel), y la menor armónica y melódica (clásico y jazz).
  const OTRAS = [['major pentatonic', 'Pentatónica mayor'], ['minor pentatonic', 'Pentatónica menor'], ['blues', 'Blues'], ['harmonic minor', 'Menor armónica'], ['melodic minor', 'Menor melódica']];
  // Suma de alteraciones: un doble sostenido o doble bemol pesa mucho más, así que se evita.
  const pesoAlt = notas => notas.reduce((s, n) => { const a = /^[A-G]([#b]*)/.exec(n)[1].length; return s + (a > 1 ? 100 : a); }, 0);
  const bonitoNombre = n => n.replace('b', '♭').replace('#', '♯');
  const MODOS = [['ionian', 'Jónico', 'mayor'], ['mixolydian', 'Mixolidio'], ['aeolian', 'Eólico', 'menor natural']];
  const TIPOS = [['', 'Mayor'], ['m', 'Menor'], ['dim', 'Disminuido'], ['aug', 'Aumentado'], ['sus2', 'Sus2'], ['sus4', 'Sus4'],
    ['maj7', 'Mayor 7'], ['7', 'Dominante 7'], ['m7', 'Menor 7'], ['m7b5', 'Semidisminuido'], ['dim7', 'Disminuido 7'], ['mMaj7', 'Menor con 7ª mayor'],
    ['6', 'Sexta'], ['m6', 'Menor 6'], ['add9', 'Add9'], ['9', 'Novena'], ['maj9', 'Mayor 9'], ['m9', 'Menor 9']];
  // Los pocos acordes extra que se usan de verdad (gospel, pop, jazz); los demás tipos de la librería sobraban.
  const MAS_ACORDES = ['7sus4', '69', '11', 'm11', '13', 'maj13', '7b9', '7#9', '7#11', '7#5'];
  const ROM = ['I', 'II', 'III', 'IV', 'V', 'VI', 'VII'];
  const CALIDAD = { P: 'justa', M: 'mayor', m: 'menor', d: 'disminuida', A: 'aumentada', dd: 'doble disminuida', AA: 'doble aumentada' };

  const est = { tab: 'escalas', tonica: 'C', modo: 'ionian', otra: '', tipo: 'maj7', cual: 'mayor' };
  let T = null, cargando = null;
  const caja = el('div', { id: 'teoria', hidden: true, tabIndex: -1, 'aria-modal': 'true', 'aria-label': 'Teoría' });
  caja.setAttribute('role', 'dialog');
  document.body.append(caja);
  const VOLUMEN_PIANO = -2; // dB; medido: un acorde de 6 notas llega a 0.82 de 1.0 sin esto, así que queda margen
  let notas_en_cola = [];

  // --- intervalos → grados (♭3, ♯4…) respecto a la escala mayor ---
  const partir = code => { const m = /^(\d+)([PMmdA]+)$/.exec(code); return m && { n: Number(m[1]), q: m[2] }; };
  function alteracion({ n, q }) {
    const s = ((n - 1) % 7) + 1, justo = s === 1 || s === 4 || s === 5;
    if (justo) return q === 'P' ? 0 : q[0] === 'd' ? -q.length : q.length;
    return q === 'M' ? 0 : q === 'm' ? -1 : q[0] === 'd' ? -(q.length + 1) : q.length;
  }
  const signo = a => (a < 0 ? '♭'.repeat(-a) : '♯'.repeat(a));
  const grado = code => { const p = partir(code); return p ? signo(alteracion(p)) + p.n : code; };
  function nombreIntervalo(code) {
    const p = partir(code);
    if (!p) return code;
    if (p.n === 1 && p.q === 'P') return 'fundamental';
    if (p.n === 8 && p.q === 'P') return 'octava';
    return p.n + 'ª ' + (CALIDAD[p.q] || p.q);
  }
  const limpiarSimbolo = s => s.replace('Maj7', 'maj7');

  // --- teclado de 2 octavas: se marcan las notas (con su nombre bien escrito, F# o Gb) ---
  function teclado(notas, raiz) {
    const W = 24, H = 132, NEG = 80, BW = 16;
    const por = new Map();
    notas.forEach(n => { const c = T.Note.chroma(n); if (!por.has(c)) por.set(c, n); });
    const cRaiz = T.Note.chroma(raiz);
    const clase = (c, base) => base + (por.has(c) ? ' on' : '') + (c === cRaiz ? ' raiz' : '');
    const blancas = [0, 2, 4, 5, 7, 9, 11], negras = [[1, 0], [3, 1], [6, 3], [8, 4], [10, 5]];
    const svg = sv('svg', { viewBox: `0 0 ${W * 14} ${H}`, class: 'teclado', role: 'img', 'aria-label': 'Teclado con las notas ' + notas.join(' ') + '. Para oírlas usa los botones de sonido.' });
    const etiquetas = [];
    for (let o = 0; o < 2; o++) {
      blancas.forEach((c, i) => {
        const x = (o * 7 + i) * W;
        svg.append(sv('rect', { x, y: 0, width: W, height: H, class: clase(c, 'tk-b'), 'data-midi': 60 + o * 12 + c }));
        if (por.has(c)) etiquetas.push(sv('text', { x: x + W / 2, y: H - 8, class: 'tk-t' }, por.get(c)));
      });
    }
    for (let o = 0; o < 2; o++) {
      negras.forEach(([c, izq]) => {
        const x = (o * 7 + izq + 1) * W - BW / 2;
        svg.append(sv('rect', { x, y: 0, width: BW, height: NEG, class: clase(c, 'tk-n'), 'data-midi': 60 + o * 12 + c }));
        if (por.has(c)) etiquetas.push(sv('text', { x: x + BW / 2, y: NEG - 8, class: 'tk-t' }, por.get(c)));
      });
    }
    svg.append(...etiquetas);
    svg.addEventListener('pointerdown', e => { const m = Number(e.target.getAttribute && e.target.getAttribute('data-midi')); if (m) { e.preventDefault(); tocarTecla(m); } });
    return svg;
  }

  // --- sonido: Tone.js (https://github.com/Tonejs/Tone.js, MIT) + piano de cola Salamander Grand de Alexander Holm (CC BY 3.0),
  // muestras en vendor/piano/ (de https://github.com/Tonejs/audio). Si el piano no carga, suena un sintetizador simple. ---
  const PIANO = { A0: 'A0.mp3', C8: 'C8.mp3' };
  for (let o = 1; o <= 7; o++) Object.assign(PIANO, { ['C' + o]: `C${o}.mp3`, ['D#' + o]: `Ds${o}.mp3`, ['F#' + o]: `Fs${o}.mp3`, ['A' + o]: `A${o}.mp3` });
  let piano = null, pianoListo = false, pianoFallo = false, respaldo = null;
  const estadoPiano = () => (pianoListo ? 'Toca las teclas para oírlas.' : pianoFallo ? 'No se pudo cargar el piano: suena un sintetizador simple.' : 'Cargando piano…');
  const avisar = () => document.querySelectorAll('.estado-piano').forEach(n => { n.textContent = estadoPiano(); });
  function crearPiano() {
    if (piano || !window.Tone) return;
    piano = new Tone.Sampler({ urls: PIANO, baseUrl: '/vendor/piano/', release: 1,
      onload: () => { pianoListo = true; avisar(); }, onerror: () => { pianoFallo = true; avisar(); } });
    piano.volume.value = VOLUMEN_PIANO;
    // Un poco de sala para que no suene seco; si falla, el piano suena directo.
    try { piano.connect(new Tone.Reverb({ decay: 2.2, wet: 0.18 }).toDestination()); } catch (e) { piano.toDestination(); }
  }
  function instrumento() {
    if (pianoListo) return piano;
    if (!respaldo) {
      respaldo = new Tone.PolySynth(Tone.Synth, { oscillator: { type: 'triangle' }, envelope: { attack: 0.01, decay: 0.25, sustain: 0.25, release: 0.9 } }).toDestination();
      respaldo.volume.value = -14;
    }
    return respaldo;
  }
  // Notas con octava, siempre hacia arriba desde la tónica (octava 4). Una escala termina en la octava de la tónica.
  function alturas(notas, cerrar) {
    const out = [];
    for (const n of notas) {
      let m = T.Note.midi(n + '4');
      if (m == null) continue;
      while (out.length && m <= out[out.length - 1]) m += 12;
      out.push(m);
    }
    if (cerrar && out.length) out.push(out[0] + 12);
    return out;
  }
  function parar() {
    notas_en_cola.forEach(clearTimeout);
    notas_en_cola = [];
    if (piano && pianoListo) piano.releaseAll();
    if (respaldo) respaldo.releaseAll();
  }
  // Ilumina un momento la tecla (si el sonido sale de las 2 octavas dibujadas, usa la misma nota en ellas).
  function pulsar(m, ms) {
    const k = 60 + (((m - 60) % 24) + 24) % 24;
    document.querySelectorAll(`#teoria .teclado [data-midi="${k}"]`).forEach(r => { r.classList.add('pulsa'); setTimeout(() => r.classList.remove('pulsa'), ms); });
  }
  // Tocar una tecla del teclado dibujado: suena con el piano y se ilumina al instante.
  function tocarTecla(m) {
    pulsar(m, 280);
    if (!window.Tone) { cargarTone().then(crearPiano).catch(() => {}); return; }
    Tone.start().then(() => instrumento().triggerAttackRelease(Tone.Frequency(m, 'midi').toFrequency(), 1.8, undefined, 0.8));
  }
  function escuchar(midis, junto) {
    if (!window.Tone) { cargarTone().then(crearPiano).catch(() => {}); return; } // aún cargando: se precarga al abrir Teoría
    Tone.start().then(() => {
      parar();
      const inst = instrumento(), f = m => Tone.Frequency(m, 'midi').toFrequency();
      if (junto) { inst.triggerAttackRelease(midis.map(f), 2.2, undefined, 0.8); midis.forEach(m => pulsar(m, 700)); }
      else midis.forEach((m, i) => notas_en_cola.push(setTimeout(() => { inst.triggerAttackRelease(f(m), 0.6, undefined, 0.8); pulsar(m, 380); }, i * 420)));
    });
  }
  function escucharAcordes(lista) {
    if (!window.Tone) { cargarTone().then(crearPiano).catch(() => {}); return; }
    Tone.start().then(() => {
      parar();
      const inst = instrumento(), f = m => Tone.Frequency(m, 'midi').toFrequency();
      lista.forEach((midis, i) => notas_en_cola.push(setTimeout(() => { inst.triggerAttackRelease(midis.map(f), 1.5, undefined, 0.8); midis.forEach(m => pulsar(m, 850)); }, i * 1000)));
    });
  }
  const sonarAcordes = (etiqueta, lista) => el('button', { type: 'button', onclick: () => escucharAcordes(lista) }, etiqueta);
  const sonar = (etiqueta, midis, junto) => el('button', { type: 'button', onclick: () => escuchar(midis, junto) }, etiqueta);

  // --- piezas de interfaz ---
  const grupo = (opciones, activo, alElegir, etiqueta) =>
    el('div', { className: 'tg', ...(etiqueta ? { rol: 'group', 'aria-label': etiqueta } : {}) }, ...opciones.map(([v, texto]) =>
      el('button', { type: 'button', 'aria-pressed': String(v === activo), onclick: () => alElegir(v) }, texto)));
  function selector(etiqueta, opciones, valor, alElegir) {
    const hay = opciones.some(([v]) => v === valor);   // si el valor actual no está en la lista, que no quede en blanco
    const s = el('select', { 'aria-label': etiqueta, onchange: e => alElegir(e.target.value) },
      ...(hay ? [] : [el('option', { value: '', disabled: true }, etiqueta + '…')]),
      ...opciones.map(([v, t]) => el('option', { value: v }, t)));
    s.value = hay ? valor : '';
    return s;
  }
  const fichas = (notas, grados) => el('div', { className: 'chips' },
    ...notas.map((n, i) => el('span', { className: 'chip' }, el('b', {}, n), el('i', { className: 'rom' }, grados[i]))));
  const nota = txt => el('p', { className: 'a' }, txt);

  // --- Escalas y modos ---
  function escalas() {
    const { Scale, Mode, Chord } = T;
    const otraES = OTRAS.find(o => o[0] === est.otra);
    if (!otraES) est.otra = '';
    const nombre = est.otra || est.modo;
    // Si el otro nombre del mismo tono deja la escala con menos alteraciones (G♯ eólico en vez de A♭ eólico), se usa ese.
    let tonica = est.tonica, sc = Scale.get(`${tonica} ${nombre}`);
    const otro = T.Note.enharmonic(est.tonica), sc2 = otro && otro !== est.tonica ? Scale.get(`${otro} ${nombre}`) : null;
    const cambio = !!sc2 && !sc2.empty && !sc.empty && pesoAlt(sc2.notes) < pesoAlt(sc.notes);
    if (cambio) { tonica = otro; sc = sc2; }
    const modoES = MODOS.find(m => m[0] === est.modo);
    const titulo = est.otra ? `${tonica} ${otraES[1].toLowerCase()}` : `${tonica} ${modoES[1].toLowerCase()}`;
    const controles = [
      grupo(TONICAS.map(t => [t, t]), tonicaMarcada(), v => { est.tonica = v; dibujar(); }, 'Tónica'),
      el('div', { className: 'teo-doble' },   // modos y otras escalas en una sola fila deslizable
        grupo(MODOS.map(m => [m[0], m[1]]), est.otra ? '' : est.modo, v => { est.modo = v; est.otra = ''; dibujar(); }, 'Modo'),
        grupo(OTRAS, est.otra, v => { est.otra = v; dibujar(); }, 'Otras escalas'))
    ];
    if (sc.empty) return { controles, detalles: [el('p', { className: 'vacio' }, 'No se pudo calcular esa escala.')] };
    const grados = sc.intervals.map(grado), detalles = [];
    if (cambio) detalles.push(nota('Se escribe ' + bonitoNombre(tonica) + ' y no ' + bonitoNombre(est.tonica) + ' porque así la escala lleva menos alteraciones.'));
    if (!est.otra && modoES[2]) detalles.push(nota('Es la escala ' + modoES[2] + '.'));
    detalles.push(fichas(sc.notes, grados));   // los grados ya salen bajo cada nota: no se repiten en una línea de "Fórmula"
    if (sc.intervals.length === 7) {
      const dif = grados.filter(g => /^[♭♯]/.test(g));
      if (dif.length || est.otra || !(modoES && modoES[2] === 'mayor')) detalles.push(nota(dif.length ? 'Diferencia con la mayor: ' + dif.join(' · ') : 'Es igual a la escala mayor.'));   // en Jónico ya se dijo arriba
    }
    if (!est.otra) {
      const tri = Mode.triads(est.modo, tonica).map(limpiarSimbolo);
      const sep = Mode.seventhChords(est.modo, tonica).map(limpiarSimbolo);
      const rom = tri.map((s, i) => {
        const q = Chord.get(s).quality, base = ROM[i], p = partir(sc.intervals[i]);
        const menor = q === 'Minor' || q === 'Diminished';
        return (p ? signo(alteracion(p)) : '') + (menor ? base.toLowerCase() : base) + (q === 'Diminished' ? '°' : q === 'Augmented' ? '+' : '');
      });
      detalles.push(el('div', { className: 'parte' }, el('h3', { title: 'Números romanos respecto a la escala mayor de la misma tónica (♭ y ♯ = grados alterados)' }, 'Tríadas del modo'), fichas(tri, rom), el('h3', {}, 'Séptimas del modo'), fichas(sep, rom)));
    }
    return { titulo, notas: sc.notes, raiz: sc.notes[0], botones: [sonar('▶ Escala', alturas(sc.notes, true), false)], controles, detalles };
  }

  // --- Diccionario de acordes ---
  function acordes() {
    const { Chord, ChordType } = T;
    const todos = MAS_ACORDES.map(alias => ({ alias, c: ChordType.get(alias) }));
    const ch = Chord.getChord(est.tipo, est.tonica);
    const curado = TIPOS.find(t => t[0] === est.tipo);
    const controles = [
      el('p', { className: 'a' }, 'Tónica'),
      grupo(TONICAS.map(t => [t, t]), tonicaMarcada(), v => { est.tonica = v; dibujar(); }),
      el('p', { className: 'a' }, 'Tipo'),
      grupo(TIPOS.map(t => [t[0], t[1]]), est.tipo, v => { est.tipo = v; dibujar(); }),
    ];
    const masAcordes = [
      el('p', { className: 'a' }, 'Más acordes'),
      selector('Más acordes', todos.map(({ alias, c }) => [alias, est.tonica + alias + (c.name ? ' — ' + c.name : '')]), est.tipo, v => { est.tipo = v; dibujar(); })
    ];
    if (ch.empty) return { controles: [...controles, ...masAcordes], detalles: [el('p', { className: 'vacio' }, 'No se pudo calcular ese acorde.')] };
    const sim = est.tonica + est.tipo, grados = ch.intervals.map(grado), detalles = [];
    // Inversiones: las mismas notas con otra nota en el bajo (C/E, C/G...). Van justo bajo los controles; cada tarjeta se toca para oírla.
    if (ch.notes.length >= 3) {
      const ORDEN = ['Fundamental', '1.ª inversión', '2.ª inversión', '3.ª inversión'];
      detalles.push(el('h3', {}, 'Inversiones ', el('small', {}, '· toca para escuchar')), el('div', { className: 'teo-invs' }, ...ch.notes.map((_, i) => {
        const rot = [...ch.notes.slice(i), ...ch.notes.slice(0, i)], gr = [...grados.slice(i), ...grados.slice(0, i)], nom = i ? sim + '/' + rot[0] : sim;
        return el('button', { type: 'button', className: 'teo-inv', 'data-inv': String(i), 'aria-label': (ORDEN[i] || (i + '.ª inversión')) + ', ' + nom + '. Escuchar', onclick: () => escuchar(alturas(rot, false), true) },
          el('span', { className: 'teo-inv-n' }, ORDEN[i] || (i + '.ª inversión')),
          el('b', { className: 'teo-inv-s' }, nom),
          el('span', { className: 'teo-inv-notas' }, ...rot.map((n, k) => el('span', { className: 'teo-inv-nota' + (k === 0 ? ' bajo' : '') }, n, el('i', {}, gr[k])))));
      })));
    }
    detalles.push(...masAcordes);
    detalles.push(nota(curado ? curado[1] : (ch.name || ch.aliases.join(' · '))));
    const otros = ch.aliases.filter(a => a !== est.tipo).map(a => est.tonica + a);
    if (otros.length) detalles.push(nota('También se escribe: ' + otros.slice(0, 6).join(', ')));
    detalles.push(fichas(ch.notes, grados), nota('Intervalos: ' + ch.intervals.map(nombreIntervalo).join(', ')));
    const alt = alturas(ch.notes, false);
    return { titulo: sim, notas: ch.notes, raiz: ch.notes[0], botones: [sonar('▶ Acorde', alt, true), sonar('▶ Arpegio', alt, false)], controles, detalles };
  }


  // --- Tonalidades: armadura, relativos, acordes del campo armónico y sus funciones ---
  const SOSTENIDOS = ['F', 'C', 'G', 'D', 'A', 'E', 'B'], BEMOLES = ['B', 'E', 'A', 'D', 'G', 'C', 'F'];
  function armadura(alt) {
    if (!alt) return 'Sin alteraciones: todas las notas son naturales (teclas blancas).';
    const n = Math.abs(alt), sost = alt > 0, nombre = sost ? (n === 1 ? 'sostenido' : 'sostenidos') : (n === 1 ? 'bemol' : 'bemoles');
    if (n > 7) return n + ' ' + nombre + ': es una tonalidad teórica (más de 7 alteraciones). En la práctica se escribe con su enarmónica.';
    return n + ' ' + nombre + ': ' + (sost ? SOSTENIDOS : BEMOLES).slice(0, n).map(x => x + (sost ? '♯' : '♭')).join(' ');
  }
  // Número romano de un grado: minúscula si el acorde es menor o disminuido (° = disminuido).
  function romano(grado, acorde) {
    const m = /^([b#]*)([IV]+)$/.exec(grado);
    if (!m) return grado;
    const q = T.Chord.get(acorde).quality;
    const base = (q === 'Minor' || q === 'Diminished') ? m[2].toLowerCase() : m[2];
    return m[1].replace(/b/g, '♭').replace(/#/g, '♯') + base + (q === 'Diminished' ? '°' : q === 'Augmented' ? '+' : '');
  }
  function tonalidades() {
    const { Key, Chord, Note } = T, menor = est.cual === 'menor';
    const controles = [
      el('p', { className: 'a' }, 'Tónica'),
      grupo(TONICAS.map(t => [t, t]), tonicaMarcada(), v => { est.tonica = v; dibujar(); }),
      el('p', { className: 'a' }, 'Tonalidad'),
      grupo([['mayor', 'Mayor'], ['menor', 'Menor']], est.cual, v => { est.cual = v; dibujar(); })
    ];
    const k = menor ? Key.minorKey(est.tonica) : Key.majorKey(est.tonica);
    const c = menor ? k.natural : k;
    if (!c || !c.scale || !c.scale.length) return { controles, detalles: [el('p', { className: 'vacio' }, 'No se pudo calcular esa tonalidad.')] };
    const relativa = menor ? k.relativeMajor : k.minorRelative;
    const relativaTxt = menor ? relativa + ' mayor' : relativa + 'm';
    const alt = menor ? Key.majorKey(relativa).alteration : k.alteration;
    const dom = Note.transpose(est.tonica, '5P');
    const detalles = [
      nota(armadura(alt) + ' · Relativa: ' + relativaTxt),
      fichas(c.scale, c.grades.map(g => g.replace(/b/g, '♭').replace(/#/g, '♯')))
    ];
    const tri = c.triads;
    detalles.push(el('div', { className: 'parte' }, el('h3', {}, 'Acordes'),
      el('div', { className: 'chips' }, ...tri.map((a, i) => el('span', { className: 'chip' }, el('b', {}, a), el('i', { className: 'rom' }, romano(c.grades[i], a)), el('span', { className: 'fn' }, c.chordsHarmonicFunction[i]))))));
    // Lo menos usado va plegado en "Más" (y recuerda si lo dejaste abierto).
    const sec = (c.secondaryDominants || []).map((d, i) => d && i !== 0 ? d + ' → ' + tri[i] : '').filter(Boolean);
    const mas = [nota('T = reposo · SD = se aleja · D = pide resolver. El acorde disminuido (' + (menor ? 'ii°' : 'vii°') + ') no entra en el círculo.')];
    if (sec.length) mas.push(el('div', { className: 'parte' }, el('h3', {}, 'Dominantes secundarios'), el('div', { className: 'chips' }, ...sec.map(t => el('span', { className: 'chip' }, el('b', {}, t))))));
    if (menor) mas.push(el('div', { className: 'parte' }, el('h3', {}, 'Otras formas de la escala menor'),
      nota('Armónica: ' + k.harmonic.scale.join(' ')), nota('Melódica (subiendo): ' + k.melodic.scale.join(' '))));
    const det = el('details', { className: 'cq-mas', open: cqMasAbierto }, el('summary', {}, 'Más'), ...mas);
    det.addEventListener('toggle', () => { cqMasAbierto = det.open; });
    detalles.push(det);
    const acorde = a => alturas(Chord.get(a).notes, false);
    const cad = menor ? [tri[0], tri[3], dom, tri[0]] : [tri[0], tri[3], tri[4], tri[0]];
    const botones = [sonar('▶ Escala', alturas(c.scale, true), false),
      sonarAcordes(menor ? '▶ i–iv–V–i' : '▶ I–IV–V–I', cad.map(acorde))];
    return { titulo: est.tonica + ' ' + est.cual, notas: c.scale, raiz: c.scale[0], botones, controles, detalles };
  }

  // --- Círculo de quintas: toca una tonalidad y ves su armadura, sus 6 acordes (con número romano) y todo lo de la tonalidad ---
  // Anillo de afuera: tonalidades mayores. Anillo de adentro: sus relativas menores (misma armadura). Cada paso a la derecha sube una quinta.
  // Los 6 acordes de una tonalidad quedan juntos: la tónica y sus dos vecinas, en los dos anillos (el séptimo, el disminuido, no entra).
  // ROM[tonalidad elegida][anillo] = números romanos de [vecina izquierda, centro, vecina derecha].
  const CQ_ROM = { M: { M: ['IV', 'I', 'V'], m: ['ii', 'vi', 'iii'] }, m: { M: ['VI', 'III', 'VII'], m: ['iv', 'i', 'v'] } };
  const CQ_MAYOR = [['C', 'C'], ['G', 'G'], ['D', 'D'], ['A', 'A'], ['E', 'E'], ['B', 'B'], ['F#', 'F♯'], ['Db', 'D♭'], ['Ab', 'A♭'], ['Eb', 'E♭'], ['Bb', 'B♭'], ['F', 'F']];
  const CQ_MENOR = [['A', 'Am'], ['E', 'Em'], ['B', 'Bm'], ['F#', 'F♯m'], ['C#', 'C♯m'], ['G#', 'G♯m'], ['D#', 'D♯m'], ['Bb', 'B♭m'], ['F', 'Fm'], ['C', 'Cm'], ['G', 'Gm'], ['D', 'Dm']];
  let cqMasAbierto = false;
  const CQ_C = 160, CQ_R = [152, 104, 64];   // centro del dibujo y radios: borde de afuera, entre anillos, centro
  const cqPunto = (r, grados) => { const a = grados * Math.PI / 180; return [(CQ_C + r * Math.cos(a)).toFixed(1), (CQ_C + r * Math.sin(a)).toFixed(1)]; };
  function cqSector(i, rFuera, rDentro) {
    const [x1, y1] = cqPunto(rFuera, i * 30 - 105), [x2, y2] = cqPunto(rFuera, i * 30 - 75);
    const [x3, y3] = cqPunto(rDentro, i * 30 - 75), [x4, y4] = cqPunto(rDentro, i * 30 - 105);
    return `M${x1} ${y1}A${rFuera} ${rFuera} 0 0 1 ${x2} ${y2}L${x3} ${y3}A${rDentro} ${rDentro} 0 0 0 ${x4} ${y4}Z`;
  }
  // Posición (0 a 11) de la tonalidad elegida en el círculo: se cuenta por la mayor (la relativa mayor si es menor).
  const cqPosicion = (tonica, menor) => { const c = T.Note.chroma(tonica); return (((menor ? c + 3 : c) % 12) * 7) % 12; };
  const cqArmadura = n => (n > 0 ? n + '♯' : n < 0 ? Math.abs(n) + '♭' : '0');
  function circuloSvg(pos, menor) {
    const svg = sv('svg', { viewBox: '0 0 320 320', class: 'cq', role: 'group', 'aria-label': 'Círculo de quintas. Toca una tonalidad.' });
    const sectores = (anillo, rFuera, rDentro, rTexto, esMenor, lista) => lista.forEach(([valor, rotulo], i) => {
      const sel = i === pos && esMenor === menor, d = (i - pos + 12) % 12;
      const fila = CQ_ROM[menor ? 'm' : 'M'][esMenor ? 'm' : 'M'], rom = d === 11 ? fila[0] : d === 0 ? fila[1] : d === 1 ? fila[2] : null;
      const vecina = !!rom && !sel;
      const nombre = (esMenor ? rotulo.slice(0, -1) : rotulo).replace('♯', ' sostenido').replace('♭', ' bemol') + (esMenor ? ' menor' : ' mayor');
      const elegir = () => { est.tonica = valor; est.cual = esMenor ? 'menor' : 'mayor'; dibujar(); };
      const [tx, ty] = cqPunto(rTexto, i * 30 - 90);
      const g = sv('g', { class: 'cq-s ' + anillo + (sel ? ' sel' : '') + (vecina ? ' vec' : ''), role: 'button', tabindex: '0', 'aria-pressed': String(sel), 'aria-label': nombre },
        sv('path', { d: cqSector(i, rFuera, rDentro) }), sv('text', { x: tx, y: rom ? Number(ty) - (esMenor ? 5 : 6) : ty }, rotulo));
      if (!esMenor) {                                           // franja fina con el color de ese tono (el mismo de las pastillas)
        const arco = sv('path', { d: cqSector(i, rFuera - 1, rFuera - 8), class: 'cq-arco' });
        arco.style.setProperty('--h', T.Note.chroma(valor) * 30); g.append(arco);
      }
      if (rom) g.append(sv('text', { x: tx, y: Number(ty) + (esMenor ? 10 : 12), class: 'cq-r' }, rom));   // número romano, debajo del nombre
      g.addEventListener('click', elegir);
      g.addEventListener('keydown', e => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); elegir(); } });
      svg.append(g);
    });
    sectores('cq-M', CQ_R[0], CQ_R[1], 128, false, CQ_MAYOR);
    sectores('cq-m', CQ_R[1], CQ_R[2], 84, true, CQ_MENOR);
    const mayor = CQ_MAYOR[pos][0], alt = T.Key.majorKey(mayor).alteration;
    const nombre = menor ? CQ_MENOR[pos][1] : CQ_MAYOR[pos][1];
    const centro = sv('circle', { cx: CQ_C, cy: CQ_C, r: CQ_R[2] - 3, class: 'cq-centro' });
    centro.style.setProperty('--h', T.Note.chroma(menor ? CQ_MENOR[pos][0] : mayor) * 30);       // el aro del centro lleva el color de la tonalidad
    svg.append(centro, sv('text', { x: CQ_C, y: 140, class: 'cq-c' }, nombre), sv('text', { x: CQ_C, y: 168, class: 'cq-c2' }, cqArmadura(alt)), sv('text', { x: CQ_C, y: 192, class: 'cq-c3' }, 'armadura'));
    return svg;
  }
  function circulo() {
    const menor = est.cual === 'menor', pos = cqPosicion(est.tonica, menor);
    const t = tonalidades();   // mismos datos que la pestaña Tonalidades: armadura, relativa, acordes, dominantes y sonido
    t.controles = [circuloSvg(pos, menor), el('p', { className: 'a cq-leyenda' }, 'Toca una tonalidad · se iluminan sus 6 acordes')];
    return t;
  }

  // --- pantalla ---
  let gen = 0;
  async function dibujar() {
    parar();
    const mi = ++gen, y = caja.scrollTop;
    const enfocables = () => [...caja.querySelectorAll('button, select, a, [tabindex="0"]')];
    const idxFoco = enfocables().indexOf(document.activeElement);
    const barra = el('div', { className: 'cbarra' },
      el('button', { type: 'button', title: 'Volver (Esc)', onclick: () => history.back() }, '← Volver'),
      el('span', { className: 'ctitulo' }, 'Teoría'));
    let panel = null, cuerpo;
    try {
      await cargarTonal();
      if (mi !== gen) return;                      // se pidió otro dibujo mientras cargaba: gana el último
      const r = est.tab === 'escalas' ? escalas() : est.tab === 'acordes' ? acordes() : circulo();
      // Arriba (fijo): título, botones de sonido y teclado. Abajo: lo que eliges y los detalles.
      if (r.notas) panel = el('div', { className: 'tpanel' },
        el('div', { className: 'tfila' }, el('h2', {}, r.titulo), el('div', { className: 'tbot' }, ...r.botones, el('button', { type: 'button', 'aria-label': 'Parar', onclick: parar }, '■'))),
        teclado(r.notas, r.raiz),
        el('p', { className: 'a estado-piano' }, estadoPiano()));
      cuerpo = [
        grupo([['escalas', 'Escalas y modos'], ['acordes', 'Acordes'], ['circulo', 'Círculo']], est.tab, v => { est.tab = v; dibujar(); }),
        ...r.controles, ...r.detalles,
        el('p', { className: 'a' }, 'Piano: Salamander Grand Piano de Alexander Holm, ', el('a', { href: 'https://creativecommons.org/licenses/by/3.0/', target: '_blank', rel: 'noopener noreferrer' }, 'CC BY 3.0'), '.')
      ];
    } catch (e) {
      cuerpo = [el('p', { className: 'vacio' }, 'No se pudo cargar la teoría. Abre la página con internet una vez y vuelve a intentar.')];
    }
    caja.replaceChildren(...[barra, panel, el('div', { className: 'ccuerpo' }, ...cuerpo)].filter(Boolean));
    if (panel) panel.style.top = barra.offsetHeight + 'px';
    caja.scrollTop = y;
    if (idxFoco >= 0) { const n = enfocables()[idxFoco]; if (n) n.focus({ preventScroll: true }); }   // el foco no se pierde al redibujar
  }
  function cargarTonal() {
    if (window.Tonal) { T = window.Tonal; return Promise.resolve(T); }
    return cargando || (cargando = new Promise((ok, no) => {
      const s = document.createElement('script');
      s.src = '/vendor/tonal.min.js';
      s.onload = () => { T = window.Tonal; ok(T); };
      s.onerror = () => { cargando = null; no(new Error('sin librería')); };
      document.head.append(s);
    }));
  }
  let cargandoTone = null;
  function cargarTone() {
    if (window.Tone) return Promise.resolve();
    return cargandoTone || (cargandoTone = new Promise((ok, no) => {
      const s = document.createElement('script');
      s.src = '/vendor/Tone.js';
      // Tone usaría un worker interno por blob:, que tu política de seguridad bloquea; se le pide el reloj normal.
      s.onload = () => { try { Tone.getContext().clockSource = 'timeout'; } catch (e) { /* sigue igual */ } ok(); };
      s.onerror = () => { cargandoTone = null; no(new Error('sin sonido')); };
      document.head.append(s);
    }));
  }
  let origenFoco = null;
  function abrir() {
    origenFoco = $('teoria-btn');
    history.pushState({ teoria: true }, '');
    caja.hidden = false;
    caja.focus({ preventScroll: true });
    document.body.classList.add('fija');
    caja.scrollTop = 0;
    cargarTone().then(crearPiano).catch(() => {}); // se baja ahora para que el primer toque ya pueda sonar
    dibujar();
  }
  function cerrar() {
    parar();
    caja.hidden = true;
    document.body.classList.remove('fija');
    const o = origenFoco && origenFoco.isConnected ? origenFoco : $('teoria-btn');
    if (o) setTimeout(() => o.focus({ preventScroll: true }), 0);   // tras quitar el "inert" del fondo
    origenFoco = null;
  }
  window.addEventListener('popstate', () => { if (!caja.hidden) cerrar(); });
  $('teoria-btn').addEventListener('click', abrir);

  // Piano compartido con Practicar (oído). pasos: [{ midis: [60, 64], en: ms, dur: segundos }]. Rechaza si no hay sonido.
  // Lo usan también los retos de escalas y modos (no se copia la lista ni el cargador).
  window.RepertorioTeoria = { cargarTonal, modos: MODOS };
  window.RepertorioAudio = {
    async tocar(pasos) {
      await cargarTone(); crearPiano();
      await Tone.start();
      for (let i = 0; i < 50 && !pianoListo && !pianoFallo; i++) await new Promise(ok => setTimeout(ok, 100));   // espera hasta 5 s al piano real
      parar();
      const inst = instrumento(), f = m => Tone.Frequency(m, 'midi').toFrequency();
      pasos.forEach(p => notas_en_cola.push(setTimeout(() => inst.triggerAttackRelease(p.midis.map(f), p.dur || 1.2, undefined, 0.8), p.en || 0)));
    },
    detener() { parar(); },
    esPiano: () => pianoListo,
    // Archivos que hacen falta para tocar sin internet (los usa "Preparar sin internet"): así la lista no se copia a mano.
    archivos: () => ['/vendor/Tone.js', '/vendor/tonal.min.js', ...Object.values(PIANO).map(f => '/vendor/piano/' + f)]
  };
})();
