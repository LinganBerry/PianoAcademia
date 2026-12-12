// Llena src/data/repertorio.ts (la copia de canciones que la app muestra la primera vez) con tus canciones reales.
//   node scripts/generar-respaldo.mjs repertorio-copia.json [salida.ts]
// Usa la copia que baja el editor ("Descargar copia"). Las canciones en papelera no se incluyen.
import { readFile, writeFile } from 'node:fs/promises';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { idValido, limpiarCancion, texto } from '../src/state/canciones/almacen.ts';

export function construir(copia) {
  const canciones = (Array.isArray(copia?.canciones) ? copia.canciones : [])
    .filter(c => !c?.borrada)
    .map(c => ({ ...(idValido(c?.id) ? { id: c.id } : {}), ...limpiarCancion(c) }))
    .filter(c => c.titulo && c.tono);
  return { version: 2, nombre: texto(copia?.nombre, 120) || 'PianoAcademia', intro: texto(copia?.intro, 300), actualizado: '', canciones };
}
export const archivoTs = datos =>
  '// Copia incluida de tus canciones: es lo que la app muestra la primera vez.\n' +
  '// Desde ahí, el almacén guarda los cambios del editor en el dispositivo.\n' +
  '// Generado con: node scripts/generar-respaldo.mjs repertorio-copia.json\n' +
  "import type { Repertorio } from '../types';\n\n" +
  'export const REPERTORIO: Repertorio = ' + JSON.stringify(datos, null, 2) + ';\n';

async function principal() {
  const [entrada, salida] = process.argv.slice(2);
  if (!entrada) { console.error('Uso: node scripts/generar-respaldo.mjs repertorio-copia.json [salida.ts]'); process.exit(2); }
  let copia;
  try { copia = JSON.parse(await readFile(entrada, 'utf8')); } catch (e) { console.error('No pude leer la copia:', e.message); process.exit(2); }
  const datos = construir(copia);
  const destino = salida || fileURLToPath(new URL('../src/data/repertorio.ts', import.meta.url));
  await writeFile(destino, archivoTs(datos), 'utf8');
  console.log(datos.canciones.length + ' canciones escritas en ' + destino);
}
if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) principal();
