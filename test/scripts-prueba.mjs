// Pruebas de scripts/ (generar-respaldo, contraste). Ejecutar: npm test
import test from 'node:test';
import assert from 'node:assert/strict';
import { construir, archivoTs } from '../scripts/generar-respaldo.mjs';
import { medir, ratio, hex } from '../scripts/contraste.mjs';

const C = (extra = {}) => ({ id: 'abc12345', titulo: 'Canción', artista: 'X', tono: 'G', nota: '', enlace: '', partes: [{ nombre: 'Coro', tono: '', prog: 'G D', pista: '' }], ...extra });

test('generar-respaldo: omite papelera, limpia datos y produce un repertorio.ts con la forma que la app espera', () => {
  const copia = { nombre: 'Mi repertorio', canciones: [C(), C({ id: 'borr1234', titulo: 'Borrada', borrada: true }), C({ id: 'bad12345', titulo: 'Enlace malo', enlace: 'javascript:alert(1)' }), { titulo: 'Sin tono' }, C({ id: 'x'.repeat(41), titulo: 'ID inválido' })] };
  const datos = construir(copia);
  assert.deepEqual(datos.canciones.map(c => c.titulo), ['Canción', 'Enlace malo', 'ID inválido']);
  assert.equal(datos.canciones[1].enlace, '');
  assert.equal(datos.canciones[2].id, undefined, 'un id inválido no se copia');
  const ts = archivoTs(datos);
  assert.match(ts, /^\/\/ Copia incluida de tus canciones/); assert.match(ts, /import type \{ Repertorio \} from '\.\.\/types';/); assert.match(ts, /export const REPERTORIO: Repertorio = \{/);
  const json = ts.slice(ts.indexOf('= {') + 2, ts.lastIndexOf(';'));
  const leido = JSON.parse(json);
  assert.equal(leido.nombre, 'Mi repertorio'); assert.equal(leido.canciones.length, 3); assert.equal(leido.version, 2);
});

test('contraste: todos los pares de colores de estilos.css cumplen WCAG AA', async () => {
  const malos = (await medir()).filter(f => f.ratio < f.min).map(f => `${f.tema}: ${f.par} = ${f.ratio.toFixed(2)}`);
  assert.deepEqual(malos, []);
  assert.ok(Math.abs(ratio(hex('#000000'), hex('#ffffff')) - 21) < 0.01, 'el cálculo da 21:1 para negro sobre blanco');
});
