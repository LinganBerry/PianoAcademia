// Practicar debe ver las sesiones nuevas del Timer aunque existan totales antiguos, y contar rachas de más de 7 días.
import test from 'node:test';
import assert from 'node:assert/strict';
const mem = new Map();
globalThis.localStorage = { getItem: k => mem.get(k) ?? null, setItem: (k, v) => mem.set(k, String(v)), removeItem: k => mem.delete(k) };
const T = await import('../src/state/timer/registro.ts');

test('con totales antiguos, las sesiones nuevas también cuentan', () => {
  localStorage.setItem('repertorio-timer-totales-v1', JSON.stringify({ version: 1, sesiones: 3, dias: {} }));
  T.registrar([600, 0, 0, 0]);
  assert.equal(T.resumenActual().hoy, 600);
  assert.equal(T.diasSemanaActual()[T.fecha()], 600);
});

test('diasPracticados devuelve todos los días, no solo 7', () => {
  const ses = Array.from({ length: 12 }, (_, i) => { const d = new Date(); d.setDate(d.getDate() - i); return { id: 'sesion' + String(i).padStart(4, '0'), f: T.fecha(d), d: [120, 0, 0, 0] }; });
  localStorage.setItem('repertorio-timer-v1', JSON.stringify({ v: 1, ses }));
  assert.equal(T.diasPracticados().length, 12);
});
