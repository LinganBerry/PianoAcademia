// Pruebas de src/music/dictado.ts (dictado melódico: lógica pura) y de su copia de seguridad.
import test from 'node:test';
import assert from 'node:assert/strict';
import * as D from '../src/music/dictado.ts';
import { restaurarProgreso } from '../src/core/almacenamiento.ts';

const semilla = s => () => { s = (s * 1664525 + 1013904223) % 4294967296; return s / 4294967296; };
const memoria = (ini = {}) => { const m = new Map(Object.entries(ini).map(([k, v]) => [k, JSON.stringify(v)])); return { getItem: k => m.get(k) ?? null, setItem: (k, v) => m.set(k, String(v)), removeItem: k => m.delete(k) }; };

test('generar: largo por nivel, grados 1–7, tónica en rango y modo respetado', () => {
  const r = semilla(7);
  for (const [nivel, min, max] of [[1, 3, 3], [2, 4, 4], [3, 5, 5], [4, 6, 8]]) {
    const vistos = new Set();
    for (let i = 0; i < 300; i++) {
      const m = D.generar(nivel, i % 2 ? 'M' : 'm', r);
      vistos.add(m.grados.length);
      assert.ok(m.grados.length >= min && m.grados.length <= max, `nivel ${nivel}: ${m.grados.length} notas`);
      assert.ok(m.grados.every(g => Number.isInteger(g) && g >= 1 && g <= 7));
      assert.ok(m.tonica >= 55 && m.tonica <= 66);
      assert.equal(m.modo, i % 2 ? 'M' : 'm');
    }
    if (nivel === 4) assert.ok(vistos.size > 1, 'el nivel 6+ varía el largo');
  }
});

test('generar: son tonales (empiezan en 1, 3 o 5; casi siempre cierran en 1), sin saltos de más ni tres iguales seguidas', () => {
  const r = semilla(11), salto = [2, 3, 4, 5];
  let cierranEnUno = 0, total = 0;
  for (let nivel = 1; nivel <= 4; nivel++) {
    for (let i = 0; i < 400; i++) {
      const g = D.generar(nivel, 'M', r).grados;
      assert.ok([1, 3, 5].includes(g[0]), 'empieza en 1, 3 o 5');
      assert.ok([1, 3, 5].includes(g.at(-1)), 'cierra en 1, 3 o 5');
      for (let k = 1; k < g.length; k++) {
        assert.ok(Math.abs(g[k] - g[k - 1]) <= salto[nivel - 1], `salto de ${g[k - 1]} a ${g[k]} en nivel ${nivel}`);
        if (k >= 2) assert.ok(!(g[k] === g[k - 1] && g[k] === g[k - 2]), 'tres iguales seguidas');
      }
      assert.ok(new Set(g).size >= (g.length === 3 ? 2 : 3), 'con variedad');
      total++; if (g.at(-1) === 1) cierranEnUno++;
    }
  }
  assert.ok(cierranEnUno / total > 0.6, 'la mayoría cierra en la tónica');
});

test('generar: la misma semilla da la misma melodía y semillas distintas dan melodías distintas', () => {
  assert.deepEqual(D.generar(3, 'M', semilla(5)), D.generar(3, 'M', semilla(5)));
  const distintas = new Set(Array.from({ length: 40 }, (_, i) => JSON.stringify(D.generar(3, 'M', semilla(i + 100)))));
  assert.ok(distintas.size > 20);
});

test('midis: grados a notas reales en mayor y en menor natural', () => {
  assert.deepEqual(D.midis({ modo: 'M', grados: [1, 2, 3, 4, 5, 6, 7], tonica: 60 }), [60, 62, 64, 65, 67, 69, 71]);
  assert.deepEqual(D.midis({ modo: 'm', grados: [1, 2, 3, 4, 5, 6, 7], tonica: 57 }), [57, 59, 60, 62, 64, 65, 67]);
  const m = { modo: 'M', grados: [1, 3, 5], tonica: 62 };
  assert.deepEqual(D.midis(m, [5, 1]), [69, 62], 'también sirve para las notas que pones tú');
});

test('pasos y nombres: una nota por paso, la última más larga; la tónica se nombra en español', () => {
  const p = D.pasos([60, 62, 64], 600);
  assert.deepEqual(p.map(x => x.en), [0, 600, 1200]);
  assert.ok(p[2].dur > p[1].dur);
  assert.equal(D.nombreTonica({ modo: 'M', grados: [1], tonica: 67 }), 'Sol mayor');
  assert.equal(D.nombreTonica({ modo: 'm', grados: [1], tonica: 63 }), 'Mi♭ menor');
  assert.deepEqual(D.pasoTonica({ modo: 'M', grados: [1], tonica: 60 }), [{ midis: [60], en: 0, dur: 1.8 }]);
});

test('calificar: acierto por posición; perfecta solo si todo está bien y completo', () => {
  assert.deepEqual(D.calificar([1, 2, 3], [1, 2, 3]), { ok: [true, true, true], aciertos: 3, perfecta: true });
  assert.deepEqual(D.calificar([1, 2, 3], [1, 3, 3]), { ok: [true, false, true], aciertos: 2, perfecta: false });
  assert.equal(D.calificar([1, 2, 3], [1, 2]).perfecta, false, 'incompleta no es perfecta');
  assert.equal(D.calificar([1, 2, 3], [1, 2, 3, 4]).perfecta, false);
});

test('registrar: cuenta por nivel y por grado; la pista quita lo «limpio»', () => {
  let e = D.vacias();
  e = D.registrar(e, { nivel: 1, correcta: [1, 3, 5], dada: [1, 3, 5], pista: false });
  e = D.registrar(e, { nivel: 1, correcta: [5, 3, 1], dada: [5, 2, 1], pista: false });
  e = D.registrar(e, { nivel: 1, correcta: [1, 2, 1], dada: [1, 2, 1], pista: true });
  assert.deepEqual(e.niv['1'], { n: 3, a: 1, p: 1, ult: [1, 0, 0] });
  assert.deepEqual(e.grados['3'], { v: 2, a: 1 });
  assert.deepEqual(e.grados['1'], { v: 4, a: 4 });
  assert.equal(D.precision(e, 1), 1 / 3);
  assert.equal(D.precision(e, 2), null);
});

test('sugerirNivel: solo con 8 de las últimas 10 limpias, y no pasa del último nivel', () => {
  let e = D.vacias();
  const jugar = (nivel, ok, veces) => { for (let i = 0; i < veces; i++) e = D.registrar(e, { nivel, correcta: [1, 2, 1], dada: ok ? [1, 2, 1] : [1, 1, 1], pista: false }); };
  jugar(1, true, 9); assert.equal(D.sugerirNivel(e, 1), null, 'faltan melodías');
  jugar(1, true, 1); assert.equal(D.sugerirNivel(e, 1), 2);
  jugar(1, false, 2); assert.equal(D.sugerirNivel(e, 1), 2, 'siguen 8 limpias de las últimas 10');
  jugar(1, false, 1); assert.equal(D.sugerirNivel(e, 1), null, 'ya no llega a 8');
  jugar(4, true, 10); assert.equal(D.sugerirNivel(e, 4), null, 'no hay nivel 5');
});

test('debiles: grados con 6+ apariciones y menos del 80 %, del peor al menos malo', () => {
  let e = D.vacias();
  for (let i = 0; i < 6; i++) e = D.registrar(e, { nivel: 1, correcta: [1, 4, 7], dada: [1, i < 2 ? 4 : 3, 6], pista: false });
  assert.deepEqual(D.debiles(e).map(x => x.grado), [7, 4]);
  assert.deepEqual(D.debiles(D.vacias()), []);
});

test('limpiar: acepta lo válido, descarta lo dañado y acota lo absurdo', () => {
  assert.deepEqual(D.limpiar(null), D.vacias());
  assert.deepEqual(D.limpiar('x'), D.vacias());
  const e = D.limpiar({ pref: { nivel: 3, modo: 'ambos', sonar: false }, niv: { 2: { n: 5, a: 9, p: 1, ult: [1, 0, 7, 1] }, 9: { n: 1 }, 1: 'no' }, grados: { 3: { v: 4, a: 2 }, 8: { v: 1, a: 1 }, 5: { v: 'x' } } });
  assert.deepEqual(e.pref, { nivel: 3, modo: 'ambos', sonar: false });
  assert.deepEqual(e.niv, { 2: { n: 5, a: 5, p: 1, ult: [1, 0, 1] } });
  assert.deepEqual(e.grados, { 3: { v: 4, a: 2 }, 5: { v: 0, a: 0 } });
  assert.equal(D.limpiar({ pref: { nivel: 99, modo: 'x' } }).pref.nivel, 1);
});

test('copia de seguridad: de cada nivel y grado se queda lo que tiene más intentos y no pisa tus ajustes', () => {
  const alm = memoria({ 'repertorio-dictado-v1': { v: 1, pref: { nivel: 2, modo: 'm', sonar: true }, niv: { 1: { n: 10, a: 8, p: 0, ult: [] } }, grados: { 1: { v: 20, a: 18 } } } });
  const r = restaurarProgreso({ 'repertorio-dictado-v1': { v: 1, pref: { nivel: 4, modo: 'M' }, niv: { 1: { n: 4, a: 4, p: 0, ult: [] }, 2: { n: 6, a: 3, p: 1, ult: [] } }, grados: { 1: { v: 25, a: 20 }, 4: { v: 3, a: 1 } } } }, alm);
  assert.deepEqual(r.puso, ['repertorio-dictado-v1']);
  const g = JSON.parse(alm.getItem('repertorio-dictado-v1'));
  assert.deepEqual(g.pref, { nivel: 2, modo: 'm', sonar: true }, 'tus ajustes se quedan');
  assert.equal(g.niv['1'].n, 10, 'el nivel 1 local tenía más');
  assert.equal(g.niv['2'].n, 6, 'el nivel 2 es nuevo');
  assert.equal(g.grados['1'].v, 25, 'el grado 1 remoto tenía más');
  assert.equal(g.grados['4'].v, 3);
  const otra = memoria();
  assert.deepEqual(restaurarProgreso({ 'repertorio-dictado-v1': { niv: { 1: { n: 2, a: 1, p: 0, ult: [] } } } }, otra).puso, ['repertorio-dictado-v1'], 'sin datos locales también entra');
  assert.deepEqual(restaurarProgreso({ 'repertorio-dictado-v1': { niv: { 1: { n: 1 } } } }, alm).puso, [], 'sin nada nuevo no cambia');
});
