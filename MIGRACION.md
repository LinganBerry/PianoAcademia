# Migración a TypeScript estricto (rama `migracion-ts`)

Toolchain: Vite + TypeScript sin React (DOM directo). `npm run typecheck`, `npm run build`, `npm run aislamiento`.
El código anterior está en `legacy/` (referencia; se borra al terminar). `estilos.css` no se toca.

## Hecho
- `src/types/`: comun, cancion, timer, teoria, practicar, zoom, metronomo.
- `src/core/`: almacenamiento (leer/guardar/respaldo de progreso), dom (`el`, `$`, `requerir`).
- `src/music/`: romanos, transponer, hoja, repaso, metronomo.
- `src/state/timer/`: areas, temporizador, registro, historial. `src/state/zoom.ts`. `src/state/canciones/almacen.ts`.
- `src/ui/`: dialogo, lateral, sensacion. `src/data/repertorio.ts` (16 canciones tipadas).
- Eliminados: servicios.js (+ botón, prueba y clave de respaldo). Impresión: no se porta (botón «Imprimir» de `legacy/app.js`).
- Aislamiento: timer, zoom y música no se importan entre sí (`scripts/aislamiento.mjs`).

## Falta (un chat nuevo por pantalla)
1. Lista + canción (`legacy/app.js`, 624 líneas) y `src/main.ts` real.
2. Editor (`legacy/editor.js`). 3. Timer UI (`legacy/timerpiano.js`, parte DOM). 4. Teoría (`legacy/teoria.js`, usa Tonal/Tone de `public/vendor`).
5. Practicar (`legacy/practicar.js`) + `notacion`, `lecciones`, `retos`, `ritmo`, `digitacion`, `progresiones`, `rearmonizar`, `metro-pro`, `preparar`, `analisis`.
6. `sync` (se mantiene; `api/sync.js` + Redis). 7. `public/sw.js`: su lista BASE usa nombres viejos; adaptarla al build de Vite.
8. Tests: portar `test/*.mjs` (apuntan a archivos de `legacy/`); script actual `test:legacy`.

## Decisiones del usuario
Quitar solo servicios.js (el service worker se queda) · sin React · mantener sync · tests después · UI/estilos idénticos.
