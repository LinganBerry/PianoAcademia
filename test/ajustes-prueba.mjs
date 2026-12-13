// Pruebas de la sincronización profunda: ajustes (nombres de las áreas del Timer incluidos), sesiones del Timer y estadísticas.
import test from 'node:test';
import assert from 'node:assert/strict';

const aparato = () => { const m = new Map(); return { getItem: k => (m.has(k) ? m.get(k) : null), setItem: (k, v) => m.set(k, String(v)), removeItem: k => m.delete(k), m }; };
let actual = aparato();
globalThis.localStorage = new Proxy({}, { get: (_, k) => actual[k] });
const L = await import('../src/core/almacenamiento.ts');
const en = (a, f) => { const previo = actual; actual = a; try { return f(); } finally { actual = previo; } };
const pref = a => JSON.parse(a.getItem('repertorio-timerpiano-v1'));
const TP = 'repertorio-timerpiano-v1';
const base = { minutos: { solfeo: 10, hanon: 10, oido: 10, thompson: 10 }, bloque: 5, sonido: true, tema: 'noche', bpm: 80, meta: 150, areas: {} };

test('guardar anota el cambio; sonido, tema y pase NO viajan', () => {
  const a = aparato();
  en(a, () => { L.guardar(TP, { ...base, sonido: false, tema: 'claro', areas: { solfeo: { label: 'Lectura' } } }); L.guardar('repertorio-tema', 'claro'); L.guardar('repertorio-sync-v1', { token: 'x' }); });
  const aj = en(a, () => L.ajustesParaSync());
  assert.deepEqual(aj[TP + '#solfeo'].v, { label: 'Lectura' });
  assert.ok(aj[TP + '#solfeo'].t > 0);
  assert.equal('areas' in aj[TP].v, false); assert.equal('sonido' in aj[TP].v, false); assert.equal('tema' in aj[TP].v, false);
  assert.equal(aj['repertorio-tema'], undefined); assert.equal(aj['repertorio-sync-v1'], undefined);
});

test('dos aparatos: uno renombra «Solfeo», otro cambia los minutos: ambos cambios sobreviven en los dos', async () => {
  const A = aparato(), B = aparato();
  en(A, () => L.guardar(TP, base)); en(B, () => L.guardar(TP, base));
  await new Promise(r => setTimeout(r, 5));   // los cambios reales nunca caen en el mismo milisegundo que el arranque
  en(A, () => L.guardar(TP, { ...base, areas: { solfeo: { label: 'Lectura', hint: 'Notas', color: '#ff0000' } } }));
  en(B, () => L.guardar(TP, { ...base, minutos: { ...base.minutos, hanon: 20 } }));
  const deA = en(A, () => L.ajustesParaSync()), deB = en(B, () => L.ajustesParaSync());
  en(B, () => L.restaurarAjustes(deA)); en(A, () => L.restaurarAjustes(deB));
  for (const x of [A, B]) { assert.equal(pref(x).areas.solfeo.label, 'Lectura'); assert.equal(pref(x).minutos.hanon, 20); }
});

test('gana el más reciente; lo viejo no pisa; volver a fábrica (borrar el área) también viaja', async () => {
  const A = aparato(), B = aparato();
  en(A, () => L.guardar(TP, { ...base, areas: { oido: { label: 'Oído A' } } }));
  await new Promise(r => setTimeout(r, 5));
  en(B, () => L.guardar(TP, { ...base, areas: { oido: { label: 'Oído B' } } }));
  en(A, () => L.restaurarAjustes(en(B, () => L.ajustesParaSync())));
  assert.equal(pref(A).areas.oido.label, 'Oído B', 'el cambio más nuevo gana');
  en(B, () => L.restaurarAjustes(en(A, () => L.ajustesParaSync())));
  assert.equal(pref(B).areas.oido.label, 'Oído B', 'lo igual o viejo no lo pisa');
  await new Promise(r => setTimeout(r, 5));
  en(B, () => L.guardar(TP, { ...base, areas: {} }));
  const r = en(A, () => L.restaurarAjustes(en(B, () => L.ajustesParaSync())));
  assert.equal('oido' in pref(A).areas, false); assert.ok(r.cambiados.includes(TP + '#oido'));
});

test('lo que llega se conserva local (sonido, tema) y se descarta lo raro', () => {
  const A = aparato();
  en(A, () => L.guardar(TP, { ...base, sonido: false, tema: 'claro' }));
  const futuro = Date.now() + 10 * 864e5;
  const r = en(A, () => L.restaurarAjustes({
    [TP]: { v: { ...base, bpm: 100, sonido: true, tema: 'noche', areas: { x: 1 } }, t: Date.now() + 1000 },
    [TP + '#hanon']: { v: { label: 'Dedos' }, t: Date.now() + 1000 },
    [TP + '#thompson']: { v: 'no soy un mapa', t: Date.now() + 1000 },
    'repertorio-sync-v1': { v: { token: 'robado' }, t: Date.now() + 1000 },
    'repertorio-hoy-v1': { v: { f: '2026-12-12' }, t: futuro },
    'repertorio-rearm-nivel': { v: 'x'.repeat(30000), t: Date.now() + 1000 }
  }));
  assert.equal(pref(A).bpm, 100); assert.equal(pref(A).sonido, false); assert.equal(pref(A).tema, 'claro');
  assert.deepEqual(pref(A).areas, { hanon: { label: 'Dedos' } });
  assert.equal(A.getItem('repertorio-sync-v1'), null); assert.equal(A.getItem('repertorio-hoy-v1'), null); assert.equal(A.getItem('repertorio-rearm-nivel'), null);
  assert.deepEqual(r.cambiados.sort(), [TP, TP + '#hanon'].sort());
  assert.deepEqual(en(A, () => L.restaurarAjustes(null)).cambiados, []);
});

test('otros ajustes (Practicar, Progresiones, Digitación, Rearmonizar…) viajan con el mismo criterio', () => {
  const A = aparato(), B = aparato();
  en(A, () => { L.guardar('repertorio-practica-pref', { nivel: { oido: 2 } }); L.guardar('repertorio-rearm-nivel', 3); A.setItem('repertorio-rearm-suma', '1'); L.marcarAjuste('repertorio-rearm-suma'); });
  en(B, () => L.restaurarAjustes(en(A, () => L.ajustesParaSync())));
  assert.deepEqual(JSON.parse(B.getItem('repertorio-practica-pref')), { nivel: { oido: 2 } });
  assert.equal(B.getItem('repertorio-rearm-nivel'), '3'); assert.equal(B.getItem('repertorio-rearm-suma'), '1');
});

test('sesiones del Timer: se unen por id (sin duplicar) en vez de ignorarse', () => {
  const A = aparato(), ses = (id, f, d) => ({ id, f, d });
  A.setItem('repertorio-timer-v1', JSON.stringify({ v: 1, ses: [ses('aaaaaaaa1', '2026-12-10', [60, 0, 0, 0])] }));
  const remoto = { 'repertorio-timer-v1': { v: 1, ses: [ses('aaaaaaaa1', '2026-12-10', [60, 0, 0, 0]), ses('bbbbbbbb2', '2026-12-11', [0, 120, 0, 0]), ses('mal', 'x', [1])] } };
  const r = en(A, () => L.restaurarProgreso(remoto));
  assert.equal(r.sesionesNuevas, 1);
  assert.deepEqual(JSON.parse(A.getItem('repertorio-timer-v1')).ses.map(s => s.id), ['aaaaaaaa1', 'bbbbbbbb2']);
  assert.equal(en(A, () => L.restaurarProgreso(remoto)).sesionesNuevas, 0);
});

test('totales de TimerPiano y estadísticas de progresiones: se queda el mayor, no solo «si no había»', () => {
  const A = aparato();
  A.setItem('repertorio-timer-totales-v1', JSON.stringify({ version: 1, sesiones: 3, dias: { '2026-12-10': [60, 0, 600, 0] } }));
  A.setItem('repertorio-prog-v1', JSON.stringify({ items: { 'I-V': { v: 5, a: 4, ms: 100, mejor: 20 } } }));
  en(A, () => L.restaurarProgreso({
    'repertorio-timer-totales-v1': { version: 1, sesiones: 5, dias: { '2026-12-10': [30, 90, 0, 0], '2026-12-11': [0, 0, 0, 300] } },
    'repertorio-prog-v1': { items: { 'I-V': { v: 9, a: 8, ms: 300, mejor: 15 }, 'I-IV': { v: 2, a: 2, ms: 50, mejor: 10 } } }
  }));
  const t = JSON.parse(A.getItem('repertorio-timer-totales-v1'));
  assert.deepEqual(t.dias['2026-12-10'], [60, 90, 600, 0]); assert.deepEqual(t.dias['2026-12-11'], [0, 0, 0, 300]); assert.equal(t.sesiones, 5);
  const p = JSON.parse(A.getItem('repertorio-prog-v1')).items;
  assert.equal(p['I-V'].v, 9); assert.equal(p['I-IV'].v, 2);
});

test('cada dato sabe de qué sección es (canciones, práctica o timer), con o sin «#área»', () => {
  assert.equal(L.dominioDe('repertorio-canciones-v1'), 'canciones'); assert.equal(L.dominioDe('repertorio-acordes-vista'), 'canciones');
  for (const k of ['repertorio-timer-v1', 'repertorio-timer-totales-v1', 'repertorio-timerpiano-v1', 'repertorio-timerpiano-v1#solfeo']) assert.equal(L.dominioDe(k), 'timer', k);
  for (const k of ['repertorio-practica-v1', 'repertorio-dia-v1', 'repertorio-tonos-v1', 'repertorio-prog-v1', 'repertorio-hoy-v1', 'repertorio-metro-pro-v1', 'repertorio-rearm-nivel']) assert.equal(L.dominioDe(k), 'practica', k);
});
