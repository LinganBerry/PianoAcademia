// Comprueba que el temporizador, el zoom y la lógica musical no se importan entre sí.
// Cada módulo solo puede importar de: sí mismo, src/types y src/core (y src/data en canciones).
import { readdirSync, readFileSync, statSync } from 'node:fs';
import { dirname, join, normalize, relative, sep } from 'node:path';

const SRC = 'src';
const REGLAS = [
  { nombre: 'musica', zona: 'src/music', permite: ['src/music', 'src/types'] },
  { nombre: 'zoom', zona: 'src/state/zoom.ts', permite: ['src/state/zoom.ts', 'src/core', 'src/types'] },
  { nombre: 'timer', zona: 'src/state/timer', permite: ['src/state/timer', 'src/core', 'src/types'] },
  { nombre: 'canciones', zona: 'src/state/canciones', permite: ['src/state/canciones', 'src/core', 'src/types', 'src/data'] }
];

const archivos = dir => readdirSync(dir).flatMap(n => {
  const p = join(dir, n);
  return statSync(p).isDirectory() ? archivos(p) : p.endsWith('.ts') || p.endsWith('.tsx') ? [p] : [];
});
const limpio = p => normalize(p).split(sep).join('/');
const dentro = (ruta, zona) => ruta === zona || ruta.startsWith(zona + '/') || ruta === zona.replace(/\.ts$/, '') || ruta.startsWith(zona.replace(/\.ts$/, '') + '/');

let errores = 0;
for (const f of archivos(SRC)) {
  const ruta = limpio(f);
  const regla = REGLAS.find(r => dentro(ruta, r.zona));
  if (!regla) continue;
  const texto = readFileSync(f, 'utf8');
  for (const m of texto.matchAll(/(?:from|import)\s*\(?\s*['"](\.{1,2}\/[^'"]+)['"]/g)) {
    const destino = limpio(join(dirname(f), m[1]));
    if (!regla.permite.some(z => dentro(destino, z))) {
      errores++;
      console.error(`✗ ${regla.nombre}: ${ruta} importa ${relative('.', destino)} (no permitido)`);
    }
  }
}
if (errores) { console.error(`\n${errores} importación(es) rompen el aislamiento.`); process.exit(1); }
console.log('✓ timer, zoom y música: independientes entre sí.');
