# Migración a TypeScript estricto (rama `migracion-ts`)

Toolchain: Vite + TypeScript sin React (DOM directo). `npm run typecheck`, `npm run build`, `npm run aislamiento`.
El código anterior está en `legacy/` (referencia; se borra al terminar). `estilos.css` no se toca.

## Hecho
- `src/types/`: comun, cancion, timer, teoria, practicar, zoom, metronomo.
- `src/core/`: almacenamiento (leer/guardar/respaldo de progreso), dom (`el`, `$`, `requerir`).
- `src/music/`: romanos, transponer, hoja, repaso, metronomo.
- `src/state/timer/`: areas, temporizador, registro, historial. `src/state/zoom.ts`. `src/state/canciones/almacen.ts`.
- `src/ui/`: dialogo, lateral, sensacion. `src/data/repertorio.ts` (16 canciones tipadas).
- Lista + canción (`legacy/app.js` ya portado): `src/ui/lista.ts`, `cancion.ts`, `presentar.ts`, `hoja-vista.ts`, `tono.ts`, `tema.ts`, `fondo.ts`, `arranque.ts`; `src/core/busqueda.ts`; `src/music/analisis.ts` (solo `relacionadas`). `src/main.ts` ya arranca todo. Probado en navegador (lista, búsqueda, canción, transponer, enfoque, zoom, metrónomo, letra, presentar, tema) y `relacionadas` da lo mismo que el código viejo en las 16 canciones.
- Puntos para el editor: `ganchos.acciones` y `fijarDatos`, `buscar`, `datos` en `ui/lista.ts`; `abrirCancion`, `irARelacionada`, `cerroCancionEn` en `ui/cancion.ts`. Ya no existe `window.RepertorioApp`.
- Quitado por ser código muerto: aviso «sin conexión» (`#sin-red`, nunca se activaba) y el botón «Imprimir» de la canción.
- Eliminados: servicios.js (+ botón, prueba y clave de respaldo). Impresión: no se porta (botón «Imprimir» de `legacy/app.js`).
- Aislamiento: timer, zoom y música no se importan entre sí (`scripts/aislamiento.mjs`).

## Falta (un chat nuevo por pantalla)
1. Editor (`legacy/editor.js`). 3. Timer UI (`legacy/timerpiano.js`, parte DOM). 4. Teoría (`legacy/teoria.js`, usa Tonal/Tone de `public/vendor`).
5. Practicar (`legacy/practicar.js`) + `notacion`, `lecciones`, `retos`, `ritmo`, `digitacion`, `progresiones`, `rearmonizar`, `metro-pro`, `preparar`, `analisis` (falta `sugerirTono`, `sugerirTonosPartes`, `revisarGrafias`, `corregirCancion`, que usa el editor).
6. `sync` (se mantiene; `api/sync.js` + Redis). 7. `public/sw.js`: su lista BASE usa nombres viejos; adaptarla al build de Vite (ya se registra desde `ui/arranque.ts`).
8. Tests: portar `test/*.mjs` (apuntan a archivos de `legacy/`); script actual `test:legacy`.

## Decisiones del usuario
Quitar solo servicios.js (el service worker se queda) · sin React · mantener sync · tests después · UI/estilos idénticos.
