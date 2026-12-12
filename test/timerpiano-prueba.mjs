// Pruebas de timerpiano.js (la parte sin pantalla: racha con perdón, semana, mapa de días, área descuidada, mensajes, anillo final). Ejecutar: npm test
import test from 'node:test';
import assert from 'node:assert/strict';
import vm from 'node:vm';
import { readFile } from 'node:fs/promises';

const ctx = { console }; ctx.window = ctx; vm.createContext(ctx);
for (const f of ['temporizador.js', 'timerpiano.js']) vm.runInContext(await readFile(new URL('../legacy/' + f, import.meta.url), 'utf8'), ctx);
const J = x => JSON.parse(JSON.stringify(x));
const TP = ctx.TimerPiano;
const hoy = new Date(2026, 11, 9, 12);                       // miércoles 9 de diciembre de 2026
const dia = n => TP.clave(new Date(2026, 11, 9 - n));
const h = (...dias) => Object.fromEntries(dias.map(([n, s]) => [dia(n), s]));

test('historial: suma sesiones por día y las ignora si vienen mal formadas', () => {
  const x = TP.historial([{ f: '2026-12-09', d: [60, 0, 0, 0] }, { f: '2026-12-09', d: [0, 120, 0, 0] }, { f: '2026-12-08', d: [1, 2] }, null], { '2026-12-07': [0, 0, 300, 0] });
  assert.deepEqual(J(x), { '2026-12-07': [0, 0, 300, 0], '2026-12-09': [60, 120, 0, 0] });
});

test('racha con perdón: un día sin practicar no la rompe, dos seguidos sí; hoy sin practicar no cuenta como fallo', () => {
  const por = (...ns) => Object.fromEntries(ns.map(n => [dia(n), [60, 0, 0, 0]]));
  assert.equal(TP.racha(por(0, 1, 2), hoy), 3);
  assert.equal(TP.racha(por(1, 2, 3), hoy), 3, 'hoy aún no cuenta como fallo');
  assert.equal(TP.racha(por(0, 1, 3, 4), hoy), 4, 'un hueco de un día se perdona');
  assert.equal(TP.racha(por(0, 1, 4, 5), hoy), 2, 'dos días seguidos sin practicar la cortan');
  assert.equal(TP.racha({}, hoy), 0);
  assert.equal(TP.racha({ [dia(0)]: [59, 0, 0, 0] }, hoy), 0, 'menos de 1 minuto no cuenta');
});

test('ultimosDias: siete días, el último es hoy, con su letra', () => {
  const d = TP.ultimosDias(7, hoy);
  assert.equal(d.length, 7); assert.equal(d[6].key, '2026-12-09'); assert.equal(d[6].hoy, true); assert.equal(d[6].label, 'Mi'); assert.equal(d[0].key, '2026-12-03');
});

test('semana de lunes a domingo: solo cuenta los días de esta semana', () => {
  assert.equal(TP.lunes(hoy).getDate(), 7);
  const x = h([0, [600, 0, 0, 0]], [1, [0, 600, 0, 0]], [2, [0, 0, 600, 0]], [3, [9999, 0, 0, 0]]);   // el 7 es lunes; el 6 es de la semana anterior
  assert.equal(TP.segundosSemana(x, hoy), 1800);
});

test('mapa de días: 13 semanas completas que empiezan en lunes; los días que faltan van como futuro', () => {
  const m = TP.mapaDias(13, hoy);
  assert.equal(m.length, 91); assert.equal(new Date(m[0].key + 'T12:00:00').getDay(), 1);
  assert.equal(m.find(d => d.key === '2026-12-09').futuro, false); assert.equal(m.find(d => d.key === '2026-12-10').futuro, true);
  assert.equal(m[90].key, '2026-12-13');
});

test('niveles del mapa de calor', () => {
  assert.deepEqual([0, 59, 60, 600, 1500, 2700].map(TP.nivelDia), [0, 0, 1, 2, 3, 4]);
});

test('área descuidada: la que va muy por debajo, y nada si hay poco que comparar', () => {
  const casi = h([0, [900, 900, 900, 0]], [1, [900, 900, 900, 0]]);
  assert.equal(TP.areaDescuidada(casi, hoy), 'thompson');
  assert.equal(TP.areaDescuidada(h([0, [400, 400, 400, 0]]), hoy), null, 'menos de 30 min: poco que comparar');
  assert.equal(TP.areaDescuidada(h([0, [900, 900, 900, 900]], [1, [900, 900, 900, 900]]), hoy), null, 'si ninguna destaca, no se sugiere');
});

test('personalización de áreas: se limpia el largo, el color y lo que no es', () => {
  assert.deepEqual(J(TP.limpiarArea({ label: '  Piano  ', hint: 'x'.repeat(99), color: '#FF00AA', otro: 1 })), { label: 'Piano', hint: 'x'.repeat(40), color: '#ff00aa' });
  assert.deepEqual(J(TP.limpiarArea({ label: '   ', color: 'rojo' })), {});
  assert.deepEqual(J(TP.limpiarAreas({ solfeo: { label: 'Lectura' }, falsa: { label: 'x' }, hanon: 5 })), { solfeo: { label: 'Lectura' } });
  const a = TP.mezclarAreas({ oido: { label: 'Oído libre', color: '#4ade80' } });
  assert.equal(a[2].label, 'Oído libre'); assert.equal(a[2].hint, 'Sacar de oído'); assert.equal(a[2].color, '#4ade80'); assert.equal(a[0].label, 'Solfeo');
});

test('mensaje del final según lo logrado', () => {
  assert.equal(TP.mensajeFin(0, 0, 0).titulo, 'Sin minutos hoy');
  assert.equal(TP.mensajeFin(100, 600, 1).titulo, '¡Sesión completa!');
  assert.match(TP.mensajeFin(100, 600, 5).texto, /5 días seguidos/);
  assert.equal(TP.mensajeFin(80, 600, 1).titulo, '¡Gran sesión!');
  assert.equal(TP.mensajeFin(30, 600, 1).titulo, 'Buen avance');
});

test('anillo final: un arco por área practicada, que no se pasan de la vuelta entera', () => {
  const plan = TP.planDe([{ area: 'solfeo', seg: 300 }, { area: 'hanon', seg: 300 }]);
  assert.deepEqual(J(plan), [300, 300, 0, 0]);
  const a = TP.arcos([300, 150, 0, 0], plan);
  assert.equal(a.length, 2); assert.equal(a[0].id, 'solfeo'); assert.equal(a[0].off, 0); assert.ok(a[1].off < 0);
  const C = 2 * Math.PI * 46; assert.ok(a[0].len + a[1].len <= C);
  assert.equal(TP.arcos([0, 0, 0, 0], plan).length, 0);
});

test('plan sugerido por enlace: solo áreas conocidas, de 5 en 5, hasta 120', () => {
  assert.deepEqual(J(TP.leerPlan('#plan=solfeo-5,oido-10')), { solfeo: 5, oido: 10 });
  assert.equal(TP.leerPlan('#plan=solfeo-7,otra-5'), null);
  assert.equal(TP.leerPlan('#plan=solfeo-125'), null);
  assert.equal(TP.leerPlan('#otra=1'), null);
});

test('formato del tiempo', () => {
  assert.equal(TP.mmss(299.2), '05:00'); assert.equal(TP.mmss(0), '00:00'); assert.equal(TP.mmss(65), '01:05');
  assert.equal(TP.dur(2700), '45 min'); assert.equal(TP.dur(3900), '1 h 05');
});
