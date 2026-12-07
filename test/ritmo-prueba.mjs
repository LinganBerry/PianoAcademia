// Pruebas de la lógica del dictado rítmico (sin pantalla ni audio). Ejecutar: npm test
import test from 'node:test';
import assert from 'node:assert/strict';
await import('../ritmo.js');
const R = globalThis.Ritmo;
const semilla = s => () => { s = (s * 1664525 + 1013904223) >>> 0; return s / 4294967296; };

test('cada celda de un pulso dura exactamente 4 semicorcheas', () => {
  for (const [k, c] of Object.entries(R.CELDAS)) assert.equal(c.items.reduce((s, x) => s + x[0], 0), 4, k);
  assert.equal(R.NIVELES.length, 4);
  for (const n of R.NIVELES) for (const k of n.nuevas) assert.ok(R.CELDAS[k], k);
});

test('crearPatron: 4 pulsos, empieza con sonido, 3 golpes o más, trae algo del nivel y evita repetir el anterior', () => {
  for (const nivel of [1, 2, 3, 4]) {
    const rng = semilla(nivel * 11), pool = R.pool(nivel), nuevas = R.nivelDe(nivel).nuevas; let previo = null;
    for (let i = 0; i < 300; i++) {
      const p = R.crearPatron(nivel, rng, previo);
      assert.equal(p.beats.length, 4); assert.ok(p.beats.every(k => pool.includes(k)), 'celdas del nivel ' + nivel);
      assert.equal(R.CELDAS[p.beats[0]].items[0][1], 0, 'el primer pulso suena');
      assert.ok(p.celdas.reduce((s, x) => s + x, 0) >= 3, 'golpes'); assert.equal(p.celdas.length, 16); assert.equal(p.celdas[0], 1);
      assert.ok(!p.beats.every(k => k === p.beats[0]), 'no es el mismo pulso 4 veces');
      if (nivel > 1) assert.ok(p.beats.some(k => nuevas.includes(k)), 'incluye algo nuevo');
      assert.notEqual(p.clave, previo); assert.equal(p.clave, p.beats.join('|')); previo = p.clave;
    }
  }
});

test('crearPatron: con un azar extremo igual devuelve un ritmo válido', () => {
  for (const nivel of [1, 4]) for (const azar of [() => 0, () => 0.999999]) {
    const p = R.crearPatron(nivel, azar); assert.equal(p.beats.length, 4); assert.equal(p.celdas.length, 16);
  }
});

test('malla: dónde cae cada golpe en las 16 semicorcheas', () => {
  const m = R.crearPatron(1, semilla(1)); assert.ok(m.celdas.every(x => x === 0 || x === 1));
  const q = R.crearPregunta(4, semilla(2)).patron; assert.equal(q.celdas.length, 16);
  // una malla armada a mano: Q | SSSS | DOT | ER
  const h = R.horario({ celdas: [1, 0, 0, 0, 1, 1, 1, 1, 1, 0, 0, 1, 1, 0, 0, 0], porTiempo: 4, compases: 1 }, 60, false);
  assert.deepEqual(h.eventos.filter(e => e.tipo === 'golpe').map(e => e.t), [4, 5, 5.25, 5.5, 5.75, 6, 6.75, 7]);
});

test('crearPregunta: 4 opciones distintas, la correcta es el ritmo que suena y cada falsa cambia 1 o 2 pulsos', () => {
  for (const nivel of [1, 2, 3, 4]) {
    const rng = semilla(nivel * 5);
    for (let i = 0; i < 200; i++) {
      const q = R.crearPregunta(nivel, rng);
      assert.equal(q.opciones.length, 4, 'nivel ' + nivel); assert.equal(new Set(q.opciones.map(o => o.clave)).size, 4);
      assert.equal(q.opciones[q.correcta], q.patron);
      q.opciones.forEach((o, k) => { if (k !== q.correcta) { const d = R.diferencias(o, q.patron).length; assert.ok(d >= 1 && d <= 2, 'diferencias ' + d); assert.ok(o.celdas.reduce((s, x) => s + x, 0) >= 3); } });
    }
  }
});

test('las respuestas correctas no caen siempre en la misma letra', () => {
  const rng = semilla(77), pos = [0, 0, 0, 0];
  for (let i = 0; i < 400; i++) pos[R.crearPregunta(2, rng).correcta]++;
  assert.ok(pos.every(n => n > 60), pos.join());
});

test('diferencias: pulsos (desde 1) en que dos ritmos no coinciden', () => {
  const a = { beats: ['Q', 'EE', 'Q', 'R'] }, b = { beats: ['Q', 'ER', 'Q', 'Q'] };
  assert.deepEqual(R.diferencias(a, b), [2, 4]); assert.deepEqual(R.diferencias(a, a), []);
  assert.equal(R.describir(a), 'negra, dos corcheas, negra, silencio de negra');
});

test('horario: cuenta de 4 tiempos, pulso opcional y cada golpe en su semicorchea', () => {
  const p = R.crearPatron(1, semilla(9)); const h = R.horario({ ...p, celdas: [1, 0, 0, 0, 1, 0, 1, 0, 0, 0, 0, 0, 1, 1, 0, 0] }, 120, true), por = tipo => h.eventos.filter(e => e.tipo === tipo);
  assert.deepEqual(por('entrada').map(e => e.t), [0, 0.5, 1, 1.5]);
  assert.deepEqual(por('golpe').map(e => e.t), [2, 2.5, 2.75, 3.5, 3.625]);
  assert.equal(por('pulso').length, 4); assert.equal(por('pulso').filter(e => e.acento).length, 1); assert.equal(h.duracion, 4);
  assert.equal(R.horario(p, 120, false).eventos.filter(e => e.tipo === 'pulso').length, 0);
  const ord = h.eventos.map(e => e.t); assert.deepEqual(ord, [...ord].sort((a, b) => a - b));
});

test('svgPatron: dibuja una cabeza por golpe, los silencios que tocan y vigas; sin números raros', () => {
  const cuenta = (s, cp) => (s.match(new RegExp('&#x' + cp + ';', 'g')) || []).length;
  const p = { beats: ['Q', 'SSSS', 'DOT', 'ER'] };
  const s = R.svgPatron(p);
  assert.equal(cuenta(s, 'E0A4'), 1 + 4 + 2 + 1, 'cabezas'); assert.equal(cuenta(s, 'E4E6'), 1, 'silencio de corchea'); assert.equal(cuenta(s, 'E1E7'), 1, 'puntillo');
  assert.equal(cuenta(R.svgPatron({ beats: ['Q', 'R', 'R', 'Q'] }), 'E4E5'), 2, 'silencios de negra');
  assert.ok(!/NaN|undefined|Infinity/.test(s)); assert.match(s, /^<svg [^>]*viewBox="0 0 \d+(\.\d+)? 92"/); assert.match(s, /<\/svg>$/);
  assert.ok(cuenta(R.svgPatron({ beats: ['Q', 'RE', 'Q', 'Q'] }), 'E240') === 1, 'corchete de la corchea suelta');
  const ancho = x => Number(/viewBox="0 0 ([\d.]+)/.exec(x)[1]);
  assert.ok(ancho(s) > ancho(R.svgPatron({ beats: ['Q', 'EE', 'Q', 'Q'] })), 'las semicorcheas piden más ancho');
});

test('siguiente: lo fallado vuelve 3 preguntas después, una sola vez', () => {
  const ses = { nivel: 2, i: 2, pendientes: [], previo: null };
  const fallada = R.crearPregunta(2, semilla(3));
  ses.pendientes.push({ pregunta: fallada, desde: 2 });
  for (const i of [3, 4]) { ses.i = i; assert.equal(R.siguiente(ses, semilla(i)).repetido, false, `i=${i}`); }
  ses.i = 5; const s = R.siguiente(ses, semilla(9));
  assert.equal(s.repetido, true); assert.equal(s.pregunta, fallada);
  ses.i = 6; assert.equal(R.siguiente(ses, semilla(1)).repetido, false, 'ya no vuelve');
});

test('estadísticas: limpiar descarta lo raro, registrar acota y resumen suma por nivel', () => {
  const est = R.limpiar({ sesiones: [{ f: '2026-11-01', nivel: 1, n: 6, a: 5 }, { f: 'x', nivel: 1, n: 6, a: 5 }, { f: '2026-11-02', nivel: 9, n: 6, a: 5 }, { f: '2026-11-03', nivel: 2, n: 6, a: 7 }, null] });
  assert.equal(est.sesiones.length, 1); assert.deepEqual(R.limpiar('basura'), { sesiones: [] });
  for (let i = 0; i < 130; i++) R.registrar(est, { f: '2026-11-04', nivel: 2, n: 10, a: 8 });
  assert.equal(est.sesiones.length, 120);
  const r = R.resumen({ sesiones: [{ f: '2026-11-01', nivel: 1, n: 6, a: 5 }, { f: '2026-11-02', nivel: 1, n: 10, a: 9 }, { f: '2026-11-03', nivel: 2, n: 6, a: 3 }] });
  assert.equal(r.n, 22); assert.equal(r.a, 17); assert.deepEqual(r.por[1], { n: 16, a: 14 });
});
