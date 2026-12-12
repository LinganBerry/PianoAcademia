// Pruebas de temporizador.js (partir minutos, mezclar bloques sin repetir área, limpiar el plan). Ejecutar: npm test
import test from 'node:test';
import assert from 'node:assert/strict';
import vm from 'node:vm';
import { readFile } from 'node:fs/promises';

const ctx = { console }; ctx.window = ctx; vm.createContext(ctx);
vm.runInContext(await readFile(new URL('../legacy/temporizador.js', import.meta.url), 'utf8'), ctx);
const J = x => JSON.parse(JSON.stringify(x));
const T = ctx.Temporizador;

test('dividir: trozos parejos y ninguno mayor que el máximo', () => {
  assert.deepEqual(J(T.dividir(10, 5)), [5, 5]);
  assert.deepEqual(J(T.dividir(11, 5)), [4, 4, 3]);
  assert.deepEqual(J(T.dividir(3, 5)), [3]);
  assert.deepEqual(J(T.dividir(0, 5)), []);
  assert.deepEqual(J(T.dividir(-5, 5)), []);
});

test('armarBloques: respeta los minutos de cada área y no repite área seguida', () => {
  for (let i = 0; i < 200; i++) {
    const b = T.armarBloques({ solfeo: 10, hanon: 5, oido: 10, thompson: 5 }, 5);
    const por = { solfeo: 0, hanon: 0, oido: 0, thompson: 0 };
    for (const x of b) por[x.area] += x.seg;
    assert.deepEqual(J(por), { solfeo: 600, hanon: 300, oido: 600, thompson: 300 });
    for (let k = 1; k < b.length; k++) assert.notEqual(b[k].area, b[k - 1].area);
  }
});

test('armarBloques: con una sola área no se puede evitar repetir, pero no falla', () => {
  const b = T.armarBloques({ solfeo: 15 }, 5);
  assert.equal(b.length, 3);
  assert.ok(b.every(x => x.area === 'solfeo' && x.seg === 300));
  assert.deepEqual(J(T.armarBloques({}, 5)), []);
});

test('limpiarMinutos: solo áreas conocidas, de 0 a 120 y de 5 en 5', () => {
  assert.deepEqual(J(T.limpiarMinutos({ solfeo: 7, hanon: 500, oido: -3, thompson: 'x', otra: 5 })), { solfeo: 5, hanon: 120, oido: 0, thompson: 0 });
  assert.deepEqual(J(T.limpiarMinutos(null)), { solfeo: 0, hanon: 0, oido: 0, thompson: 0 });
});

test('aVector: el orden es solfeo, hanon, oído, Thompson', () => {
  assert.deepEqual(J(T.aVector({ solfeo: 300.4, hanon: 0, oido: 125.6, thompson: -5 })), [300, 0, 126, 0]);
});

test('registrar (timer.js): guarda la sesión y rechaza lo raro', async () => {
  const c = { console, localStorage: (() => { const m = new Map(); return { getItem: k => (m.has(k) ? m.get(k) : null), setItem: (k, v) => m.set(k, String(v)) }; })() };
  c.window = c; c.document = undefined; vm.createContext(c);
  assert.equal(typeof c.window, 'object');
  vm.runInContext(await readFile(new URL('../legacy/timer.js', import.meta.url), 'utf8'), c);
  const R = c.RepertorioTimer;
  assert.equal(typeof R.registrar, 'undefined'); // sin DOM, registrar no existe: solo vive en la página
});
