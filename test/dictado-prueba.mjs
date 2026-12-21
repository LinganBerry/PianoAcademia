// Pruebas de src/music/dictado.ts (dictado melódico: lógica pura) y de su copia de seguridad.
import test from 'node:test';
import assert from 'node:assert/strict';
import * as D from '../src/music/dictado.ts';
import { restaurarProgreso } from '../src/core/almacenamiento.ts';

const semilla = s => () => { s = (s * 1664525 + 1013904223) % 4294967296; return s / 4294967296; };
const memoria = (ini = {}) => { const m = new Map(Object.entries(ini).map(([k, v]) => [k, JSON.stringify(v)])); return { getItem: k => m.get(k) ?? null, setItem: (k, v) => m.set(k, String(v)), removeItem: k => m.delete(k) }; };
const muchas = (n, fn, ini = 1) => { const r = semilla(ini); for (let i = 0; i < n; i++) fn(D.generar(1 + (i % 4), i % 2 ? 'm' : 'M', r), 1 + (i % 4), i % 2 ? 'm' : 'M'); };
const MAX_SEMIS = [4, 5, 7, 9];   // salto máximo por nivel: tercera mayor, cuarta, quinta, sexta mayor

test('generar: largo por nivel, ritmo con la nota final larga y todo encadenado', () => {
  const largos = { 1: new Set(), 4: new Set() };
  muchas(800, (m, nivel) => {
    const [min, max] = [[3, 3], [4, 4], [5, 5], [6, 8]][nivel - 1];
    assert.ok(m.notas.length >= min && m.notas.length <= max, `nivel ${nivel}: ${m.notas.length} notas`);
    largos[nivel]?.add(m.notas.length);
    assert.equal(m.nombres.length, m.notas.length);
    let t = 0;
    for (const n of m.notas) { assert.equal(n.en, t, 'cada nota empieza donde acaba la anterior'); assert.ok([0.5, 1, 1.5, 2, 3, 4].includes(n.dur)); t += n.dur; }
    assert.ok([4, 6, 8].includes(t), 'frase de 4, 6 u 8 pulsos: ' + t);
    assert.ok(m.notas.at(-1).dur >= 2, 'la última nota es larga');
    assert.ok(m.bpm >= 64 && m.bpm <= 88);
    assert.ok(/ (mayor|menor)$/.test(m.tono));
  });
  assert.ok(largos[4].size > 1, 'el nivel 6+ varía el largo');
});

test('reglas musicales: empieza en el acorde de tónica, cierra en la tónica, un solo punto culminante, sin tritonos ni segundas aumentadas', () => {
  muchas(1500, (m, nivel) => {
    const x = m.notas.map(n => n.midi), pcs = x.map(v => ((v - m.tonica) % 12 + 12) % 12);
    assert.ok([0, 3, 4, 7].includes(pcs[0]), 'empieza en 1, 3 o 5: ' + pcs[0]);
    assert.equal(pcs.at(-1), 0, 'cierra en la tónica');
    assert.ok(Math.max(...x) - Math.min(...x) <= 12, 'cabe en una octava');
    assert.equal(x.filter(v => v === Math.max(...x)).length, 1, 'un solo punto culminante');
    assert.notEqual(x.indexOf(Math.max(...x)), x.length - 1, 'el punto culminante no es el final');
    for (let k = 1; k < x.length; k++) {
      const d = Math.abs(x[k] - x[k - 1]);
      assert.notEqual(d, 6, 'sin tritonos');
      assert.ok(d <= MAX_SEMIS[nivel - 1], `salto de ${d} semitonos en el nivel ${nivel}`);
    }
    assert.ok(x.every(v => v >= 50 && v <= 84), 'registro cómodo');
  });
});

test('reglas musicales: en menor la sensible sube al resolver a la tónica', () => {
  let vistas = 0;
  muchas(1500, (m) => {
    if (m.modo !== 'm') return;
    const x = m.notas.map(n => n.midi);
    for (let k = 0; k + 1 < x.length; k++) if (x[k + 1] - m.tonica === 12 || x[k + 1] === m.tonica) { if (x[k] === x[k + 1] - 1) vistas++; assert.notEqual(x[k + 1] - x[k], 2, 'no resuelve a la tónica desde la subtónica natural por un tono entero'); }
  });
  assert.ok(vistas > 20, 'se ve la sensible alta (' + vistas + ')');
});

test('calidad: mayoría por grado conjunto, cierres por grado y punto culminante hacia el medio', () => {
  let pasos = 0, tot = 0, cierraPaso = 0, melodias = 0, medio = 0;
  muchas(2000, m => {
    const x = m.notas.map(n => n.midi); melodias++;
    for (let k = 1; k < x.length; k++) { tot++; const d = Math.abs(x[k] - x[k - 1]); if (d > 0 && d <= 2) pasos++; }
    if (Math.abs(x.at(-1) - x.at(-2)) <= 2) cierraPaso++;
    const c = x.indexOf(Math.max(...x)); if (c > 0 && c < x.length - 1) medio++;
  }, 5);
  assert.ok(pasos / tot > 0.55, 'pasos ' + (pasos / tot).toFixed(2));
  assert.ok(cierraPaso / melodias > 0.6, 'cierres por grado ' + (cierraPaso / melodias).toFixed(2));
  assert.ok(medio / melodias > 0.85, 'culminante en el medio ' + (medio / melodias).toFixed(2));
});

test('acordes: tres notas cada uno, uno cada 2 pulsos, el último de tónica; en mayor y menor', () => {
  muchas(600, m => {
    const total = m.notas.reduce((s, n) => s + n.dur, 0);
    assert.equal(m.acordes.length, total / 2);
    m.acordes.forEach((a, i) => { assert.equal(a.midis.length, 3); assert.equal(a.en, i * 2); assert.ok(a.midis.every(v => v < m.tonica + 8)); });
    const ult = m.acordes.at(-1).midis, pcs = ult.map(v => ((v - m.tonica) % 12 + 12) % 12).sort((a, b) => a - b);
    assert.deepEqual(pcs, m.modo === 'M' ? [0, 4, 7] : [0, 3, 7], 'el último acorde es la tónica mayor/menor');
  });
});

test('nombres: las notas de cada melodía están escritas según su tonalidad (letras distintas, sin dobles alteraciones raras)', () => {
  muchas(1500, m => {
    m.notas.forEach((n, i) => assert.equal(m.nombres[i], D.nombreNota(m, n.midi), `${m.tono}: ${m.nombres[i]} ≠ ${D.nombreNota(m, n.midi)}`));
    assert.ok(m.nombres.every(s => !/♭♭/.test(s)) && m.nombres.every(s => !/×/.test(s) || m.tono === 'Sol♯ menor'), m.tono + ': ' + m.nombres.join(' '));   // Fa× solo existe como sensible de Sol♯ menor
    assert.equal(m.nombres.at(-1), m.tono.split(' ')[0], 'cierra en el nombre de la tonalidad');
  });
});

test('nombreNota: ortografía de varias tonalidades', () => {
  const M = (modo, tonica) => ({ modo, tonica });
  assert.deepEqual([63, 65, 67, 68, 70, 72, 74].map(v => D.nombreNota(M('M', 63), v)), ['Mi♭', 'Fa', 'Sol', 'La♭', 'Si♭', 'Do', 'Re']);
  assert.deepEqual([66, 68, 70, 71, 73, 75, 77].map(v => D.nombreNota(M('M', 66), v)), ['Fa♯', 'Sol♯', 'La♯', 'Si', 'Do♯', 'Re♯', 'Mi♯'], 'Fa♯ mayor lleva Mi♯');
  assert.deepEqual([69, 71, 72, 74, 76, 77, 79, 80].map(v => D.nombreNota(M('m', 69), v)), ['La', 'Si', 'Do', 'Re', 'Mi', 'Fa', 'Sol', 'Sol♯'], 'La menor: la sensible es Sol♯');
  assert.equal(D.nombreNota(M('m', 63), 71), 'Do♭', 'Mi♭ menor lleva Do♭');
  assert.equal(D.nombreNota(M('M', 63), 66), 'Sol♭', 'en tonalidades de bemoles, las negras fuera de la escala son bemoles');
  assert.equal(D.nombreNota(M('M', 62), 66), 'Fa♯', 'en las de sostenidos, sostenidos');
  assert.equal(D.nombreCompleto(M('M', 60), 60), 'Do4');
  assert.equal(D.nombreCompleto(M('M', 60), 57), 'La3');
});

test('ventana del teclado: dos octavas de Do a Do que contienen toda la melodía', () => {
  muchas(1500, m => {
    const w = D.ventana(m), x = m.notas.map(n => n.midi);
    assert.equal(w.inicio % 12, 0); assert.equal(w.fin - w.inicio, 24);
    assert.ok(x.every(v => v >= w.inicio && v <= w.fin), `${m.tono}: ${x} en ${w.inicio}-${w.fin}`);
  });
});

test('sonido: pasos con el ritmo real, la tónica y el acompañamiento más suave que la melodía', () => {
  const m = D.generar(2, 'M', semilla(3)), p = D.pasos(m);
  assert.equal(p.length, m.notas.length);
  assert.deepEqual(p.map(x => x.en), m.notas.map(n => Math.round(n.en * 60000 / m.bpm)));
  assert.ok(p.every(x => x.vel === 0.85 && x.midis.length === 1));
  assert.deepEqual(D.pasos(m, [60, 62]).map(x => x.midis[0]), [60, 62], 'sirve también para las notas que pones tú');
  const c = D.pasosConAcordes(m);
  assert.equal(c.length, m.notas.length + m.acordes.length);
  assert.ok(c.every((x, i) => i === 0 || (x.en ?? 0) >= (c[i - 1].en ?? 0)), 'ordenado en el tiempo');
  assert.ok(c.filter(x => x.midis.length === 3).every(x => x.vel < 0.85));
  assert.deepEqual(D.pasoTonica(m).map(x => x.midis), [[m.tonica]]);
});

test('determinismo: misma semilla, misma melodía; semillas distintas, melodías distintas', () => {
  assert.deepEqual(D.generar(3, 'M', semilla(5)), D.generar(3, 'M', semilla(5)));
  const distintas = new Set(Array.from({ length: 60 }, (_, i) => JSON.stringify(D.generar(3, 'M', semilla(i + 100)).notas.map(n => n.midi - D.generar(3, 'M', semilla(i + 100)).tonica))));
  assert.ok(distintas.size > 20, 'hay variedad de formas: ' + distintas.size);
});

test('calificar: exacto por nota; la nota correcta en otra octava se señala aparte y no cuenta', () => {
  assert.deepEqual(D.calificar([60, 62, 64], [60, 62, 64]), { ok: [true, true, true], octava: [false, false, false], aciertos: 3, perfecta: true });
  const c = D.calificar([60, 62, 64], [60, 74, 65]);
  assert.deepEqual(c.ok, [true, false, false]); assert.deepEqual(c.octava, [false, true, false]); assert.equal(c.perfecta, false);
  assert.equal(D.calificar([60, 62, 64], [60, 62]).perfecta, false);
  assert.equal(D.calificar([60, 62], [60, 62, 64]).perfecta, false);
});

test('tiposDe: cómo se llega a cada nota', () => {
  assert.deepEqual(D.tiposDe([60, 62, 64, 64, 67, 60]), ['ini', 'paso', 'paso', 'rep', 'ter', 'sal']);
  assert.deepEqual(D.tiposDe([60, 65]), ['ini', 'sal']);
});

test('registrar: cuenta por nivel y por tipo de nota', () => {
  let e = D.vacias();
  e = D.registrar(e, { nivel: 1, correcta: [60, 62, 64], dada: [60, 62, 64] });
  e = D.registrar(e, { nivel: 1, correcta: [67, 65, 60], dada: [67, 64, 60] });
  assert.deepEqual(e.niv['1'], { n: 2, a: 1, ult: [1, 0] });
  assert.deepEqual(e.tipos['ini'], { v: 2, a: 2 });
  assert.deepEqual(e.tipos['paso'], { v: 3, a: 2 });
  assert.equal(e.tipos['ter'], undefined, 'no hubo terceras');
  assert.deepEqual(e.tipos['sal'], { v: 1, a: 1 });
  assert.equal(D.precision(e, 1), 0.5); assert.equal(D.precision(e, 2), null);
});

test('sugerirNivel: solo con 8 perfectas de las últimas 10, y no pasa del último nivel', () => {
  let e = D.vacias();
  const jugar = (nivel, ok, veces) => { for (let i = 0; i < veces; i++) e = D.registrar(e, { nivel, correcta: [60, 62, 64], dada: ok ? [60, 62, 64] : [60, 62, 65] }); };
  jugar(1, true, 9); assert.equal(D.sugerirNivel(e, 1), null, 'faltan melodías');
  jugar(1, true, 1); assert.equal(D.sugerirNivel(e, 1), 2);
  jugar(1, false, 2); assert.equal(D.sugerirNivel(e, 1), 2);
  jugar(1, false, 1); assert.equal(D.sugerirNivel(e, 1), null);
  jugar(4, true, 10); assert.equal(D.sugerirNivel(e, 4), null, 'no hay nivel 5');
});

test('debiles: tipos de nota con 6+ apariciones y menos del 80 %, del peor al menos malo', () => {
  let e = D.vacias();
  for (let i = 0; i < 6; i++) e = D.registrar(e, { nivel: 1, correcta: [60, 62, 67], dada: [60, i < 2 ? 62 : 63, 66] });
  assert.deepEqual(D.debiles(e).map(x => x.tipo), ['sal', 'paso']);
  assert.equal(D.debiles(e)[0].texto, 'Saltos de cuarta o más');
  assert.deepEqual(D.debiles(D.vacias()), []);
});

test('limpiar: acepta lo válido, descarta lo dañado y acota lo absurdo', () => {
  assert.deepEqual(D.limpiar(null), D.vacias());
  assert.deepEqual(D.limpiar('x'), D.vacias());
  const e = D.limpiar({ pref: { nivel: 3, modo: 'ambos' }, niv: { 2: { n: 5, a: 9, ult: [1, 0, 7, 1] }, 9: { n: 1 }, 1: 'no' }, tipos: { sal: { v: 4, a: 2 }, raro: { v: 1, a: 1 }, ter: { v: 'x' } } });
  assert.deepEqual(e.pref, { nivel: 3, modo: 'ambos' });
  assert.deepEqual(e.niv, { 2: { n: 5, a: 5, ult: [1, 0, 1] } });
  assert.deepEqual(e.tipos, { sal: { v: 4, a: 2 }, ter: { v: 0, a: 0 } });
  assert.equal(D.limpiar({ pref: { nivel: 99, modo: 'x' } }).pref.nivel, 1);
  assert.deepEqual(D.limpiar({ grados: { 1: { v: 3, a: 3 } } }), D.vacias(), 'lo de la versión anterior (grados) se ignora');
});

test('copia de seguridad: de cada nivel y tipo se queda lo que tiene más intentos y no pisa tus ajustes', () => {
  const alm = memoria({ 'repertorio-dictado-v1': { v: 1, pref: { nivel: 2, modo: 'm' }, niv: { 1: { n: 10, a: 8, ult: [] } }, tipos: { paso: { v: 20, a: 18 } } } });
  const r = restaurarProgreso({ 'repertorio-dictado-v1': { v: 1, pref: { nivel: 4, modo: 'M' }, niv: { 1: { n: 4, a: 4, ult: [] }, 2: { n: 6, a: 3, ult: [] } }, tipos: { paso: { v: 25, a: 20 }, sal: { v: 3, a: 1 } } } }, alm);
  assert.deepEqual(r.puso, ['repertorio-dictado-v1']);
  const g = JSON.parse(alm.getItem('repertorio-dictado-v1'));
  assert.deepEqual(g.pref, { nivel: 2, modo: 'm' }, 'tus ajustes se quedan');
  assert.equal(g.niv['1'].n, 10); assert.equal(g.niv['2'].n, 6);
  assert.equal(g.tipos['paso'].v, 25); assert.equal(g.tipos['sal'].v, 3);
  assert.deepEqual(restaurarProgreso({ 'repertorio-dictado-v1': { niv: { 1: { n: 2, a: 1, ult: [] } } } }, memoria()).puso, ['repertorio-dictado-v1']);
  assert.deepEqual(restaurarProgreso({ 'repertorio-dictado-v1': { niv: { 1: { n: 1 } } } }, alm).puso, []);
});
