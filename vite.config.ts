import { createHash } from 'node:crypto';
import { existsSync, readdirSync, readFileSync, statSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { defineConfig, type Plugin } from 'vite';

/**
 * Modo sin conexión: sw.js guarda un "paquete" con la página y sus archivos. Aquí, al terminar el build, se pone en sw.js
 * la lista REAL de archivos de dist/ (los de assets/ llevan hash en el nombre) y una marca nueva en CACHE si algo cambió,
 * para que el teléfono renueve la copia completa en cada versión y nunca mezcle archivos de versiones distintas.
 */
function paqueteOffline(): Plugin {
  let salida = 'dist';
  return {
    name: 'paquete-offline',
    apply: 'build',
    configResolved(c) { salida = c.build.outDir; },
    closeBundle() {
      const sw = join(salida, 'sw.js');
      if (!existsSync(sw)) return;
      const archivos = (dir: string): string[] => readdirSync(dir).flatMap(n => {
        const p = join(dir, n);
        return statSync(p).isDirectory() ? archivos(p) : p.endsWith('.map') ? [] : [p];
      });
      const assets = archivos(join(salida, 'assets')).map(p => '/' + p.slice(salida.length + 1).split('\\').join('/')).sort();
      const fijos = ['/', '/index.html', '/manifest.webmanifest', '/icono.svg', '/icono-180.png', '/icono-192.png', '/vendor/tonal.min.js'];
      const lista = [...fijos, ...assets];
      const hash = createHash('sha256');
      for (const u of lista) {
        const f = join(salida, u === '/' ? 'index.html' : u);
        hash.update(u); if (existsSync(f)) hash.update(readFileSync(f));
      }
      let codigo = readFileSync(sw, 'utf8');
      const antes = codigo;
      codigo = codigo.replace(/const BASE = \[[^\]]*\];[^\n]*/, `const BASE = ${JSON.stringify(lista)};`);
      codigo = codigo.replace(/const CACHE = '[^']*';/, `const CACHE = 'acordes-${hash.digest('hex').slice(0, 10)}';`);
      if (codigo === antes) throw new Error('paquete-offline: no se pudo actualizar sw.js');
      writeFileSync(sw, codigo);
    }
  };
}

export default defineConfig({ build: { target: 'es2022' }, plugins: [paqueteOffline()] });
