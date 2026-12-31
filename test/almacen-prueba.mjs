// Pruebas del almacén local de canciones (src/state/canciones/almacen.ts): guardar, editar, papelera, importar y límites.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';

const memoria = new Map();
globalThis.localStorage = { getItem: k => (memoria.has(k) ? memoria.get(k) : null), setItem: (k, v) => memoria.set(k, String(v)), removeItem: k => memoria.delete(k) };
// El almacén arranca con lo guardado en el dispositivo; aquí se le deja un repertorio de prueba con una sola canción.
memoria.set('repertorio-canciones-v1', JSON.stringify({ version: 2, nombre: 'Prueba', intro: '', canciones: [{ id: 'a1', titulo: 'Base', artista: 'X', tono: 'C', partes: [{ nombre: 'Coro', prog: 'C G Am F' }] }] }));
const A = await import('../src/state/canciones/almacen.ts');
const nueva = (t, tono = 'D') => ({ titulo: t, artista: 'Y', tono, partes: [{ nombre: 'Coro', prog: 'D A Bm G' }] });

test('arranca con lo guardado en el dispositivo', () => {
  const p = A.publico();
  assert.equal(p.canciones.length, 1);
  assert.equal(p.canciones[0].titulo, 'Base');
});

test('guardar: crea, valida y limpia; sin título o tono válido se rechaza', () => {
  assert.equal(A.aplicar({ accion: 'guardar', cancion: { titulo: '', tono: 'D' } }).ok, false);
  assert.equal(A.aplicar({ accion: 'guardar', cancion: { titulo: 'Z', tono: 'H' } }).ok, false);
  const r = A.aplicar({ accion: 'guardar', cancion: { ...nueva('  Nueva  '), enlace: 'javascript:alert(1)', extra: 'x' } });
  assert.equal(r.ok, true);
  assert.equal(r.j.cancion.titulo, 'Nueva');
  assert.equal(r.j.cancion.enlace, '');
  assert.equal('extra' in r.j.cancion, false);
  assert.equal(A.publico().canciones.length, 2);
});

test('editar con el mismo id actualiza y no duplica', () => {
  const id = A.publico().canciones.find(c => c.titulo === 'Nueva').id;
  const r = A.aplicar({ accion: 'guardar', cancion: { id, ...nueva('Nueva v2') } });
  assert.equal(r.ok, true);
  assert.equal(A.publico().canciones.length, 2);
  assert.equal(A.publico().canciones.find(c => c.id === id).titulo, 'Nueva v2');
});

test('borrar = papelera; restaurar la devuelve; la lista pública no muestra "borrada"', () => {
  assert.equal(A.aplicar({ accion: 'borrar', id: 'a1' }).ok, true);
  assert.equal(A.publico().canciones.some(c => c.id === 'a1'), false);
  const pap = A.aplicar({ accion: 'papelera' }).j.canciones;
  assert.equal(pap.length, 1);
  assert.equal('borrada' in pap[0], false);
  assert.equal(A.aplicar({ accion: 'restaurar', id: 'a1' }).ok, true);
  assert.equal(A.publico().canciones.some(c => c.id === 'a1'), true);
  assert.equal(A.aplicar({ accion: 'borrar', id: 'no-existe' }).ok, false);
});

test('vaciarPapelera: exige confirmación y solo quita lo de la papelera', () => {
  A.aplicar({ accion: 'borrar', id: 'a1' });
  assert.equal(A.aplicar({ accion: 'vaciarPapelera' }).ok, false);
  assert.equal(A.aplicar({ accion: 'papelera' }).j.canciones.length, 1);
  const r = A.aplicar({ accion: 'vaciarPapelera', confirmar: 'VACIAR-PAPELERA' });
  assert.equal(r.j.quitadas, 1);
  assert.equal(A.aplicar({ accion: 'papelera' }).j.canciones.length, 0);
  assert.equal(A.publico().canciones.length, 1);
});

test('importar: simular no escribe; importar suma y actualiza, nunca quita', () => {
  const copia = [nueva('Importada'), { ...nueva('Nueva v2'), nota: 'cambio' }];
  const antes = A.publico().canciones.length;
  const sim = A.aplicar({ accion: 'importar', canciones: copia, simular: true });
  assert.equal(sim.j.nuevas, 1);
  assert.equal(A.publico().canciones.length, antes);
  const real = A.aplicar({ accion: 'importar', canciones: copia });
  assert.equal(real.j.nuevas, 1);
  assert.equal(real.j.actualizadas, 1);
  assert.equal(A.publico().canciones.length, antes + 1);
  assert.equal(A.aplicar({ accion: 'importar', canciones: [] }).ok, false);
});

test('lo guardado sobrevive a recargar (localStorage) y acciones raras se rechazan', () => {
  assert.ok(JSON.parse(memoria.get('repertorio-canciones-v1')).canciones.filter(c => !c.borrada).length === A.publico().canciones.length);
  assert.equal(A.aplicar({ accion: 'borrarTodo' }).ok, false);
  assert.equal(A.aplicar({ accion: 'toString' }).ok, false);
});

test('el editor usa los límites del almacén (no una copia que pueda quedar distinta)', async () => {
  const src = await readFile(new URL('../src/ui/editor.ts', import.meta.url), 'utf8');
  assert.match(src, /import \{[^}]*\bLIM\b[^}]*\} from '\.\.\/state\/canciones\/almacen\.ts'/, 'editor.ts debe importar LIM del almacén');
  assert.ok(!/const LIM\s*=/.test(src), 'editor.ts no debe declarar su propio LIM');
});

test('sin nada guardado en el dispositivo, arranca con las canciones incluidas en la página', async () => {
  const { REPERTORIO } = await import('../src/data/repertorio.ts');
  memoria.clear();
  const nuevo = await import('../src/state/canciones/almacen.ts?sin-guardado');
  assert.equal(nuevo.publico().canciones.length, REPERTORIO.canciones.filter(c => !c.borrada).length);
  assert.ok(nuevo.publico().canciones.length >= 10);
});

test('importar que falla a medias (o simulada) no cambia nada', async () => {
  const lote = n => Array.from({ length: n }, (_, i) => ({ titulo: 'Lote ' + i + Math.random(), tono: 'C', partes: [{ nombre: 'A', tono: 'C', prog: 'C G' }] }));
  const base = A.publico().canciones.length;
  const sim = A.aplicar({ accion: 'importar', canciones: lote(2), simular: true });
  assert.equal(sim.ok, true); assert.equal(A.publico().canciones.length, base, 'simular no deja huella');
  const llenar = A.aplicar({ accion: 'importar', canciones: lote(300) });
  assert.equal(llenar.ok, true);
  let total = A.publico().canciones.length;
  while (total + 300 <= 999) { A.aplicar({ accion: 'importar', canciones: lote(300) }); total = A.publico().canciones.length; }
  const resto = 999 - total; if (resto > 0) A.aplicar({ accion: 'importar', canciones: lote(resto) });
  assert.equal(A.publico().canciones.length, 999);
  const mal = A.aplicar({ accion: 'importar', canciones: lote(2) });
  assert.equal(mal.ok, false); assert.equal(A.publico().canciones.length, 999, 'el error no deja 1000 en memoria');
});

test('tempo y compás: se guardan, se validan, se editan y se pueden quitar', async () => {
  memoria.clear();
  const B = await import('../src/state/canciones/almacen.ts?tempo');
  const r = B.aplicar({ accion: 'guardar', cancion: { ...nueva('Con tempo'), bpm: '90', compas: '6/8' } });
  assert.equal(r.ok, true);
  assert.equal(r.j.cancion.bpm, 90);
  assert.equal(r.j.cancion.compas, '6/8');
  const id = r.j.cancion.id;
  const malo = B.aplicar({ accion: 'guardar', cancion: { id, ...nueva('Con tempo'), bpm: 5000, compas: '13/16' } });
  assert.equal(malo.ok, true);
  assert.equal('bpm' in malo.j.cancion, false, 'bpm fuera de rango (o vacío) borra el anterior');
  assert.equal('compas' in malo.j.cancion, false, 'compás desconocido borra el anterior');
  const otra = B.aplicar({ accion: 'guardar', cancion: nueva('Sin tempo') });
  assert.equal('bpm' in otra.j.cancion, false);
  assert.equal('compas' in otra.j.cancion, false);
});
