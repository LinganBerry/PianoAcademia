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
- Editor (`legacy/editor.js` ya portado): `src/ui/editor.ts`, activo solo con `?editar` y clave del dueño (`iniciarEditor()` en `main.ts`). Usa `ganchos.acciones` y `fijarDatos` de `ui/lista.ts`; tras cada cambio relee `publico()` y repinta. Límites (`LIM`) y `esTono` vienen de `state/canciones/almacen.ts` (ya no hay copia). Quitados por muertos: parámetros `cerrable`/`apilada` de `abrirCapa`. `src/music/analisis.ts` ahora incluye `sugerirTono`, `sugerirTonosPartes`, `revisarGrafias`, `corregirCancion` (idénticos al código viejo en 4000 casos aleatorios + las 16 canciones). Probado en jsdom: nueva, error de partes, guardar, editar, papelera, ajustes.
- Timer UI (`legacy/timerpiano.js` ya portado, parte DOM): `src/ui/timer/timer.ts` (inicio, sesión, resumen, hoja de áreas, abrir/cerrar/atrás; `iniciarTimer()` en `main.ts`, `abrirTimer()` exportado para Practicar), `sonido.ts` (Web Audio) y `svg.ts`. `core/dom.ts`: `el` ahora acepta `style` como texto. Probado en jsdom contra el código viejo con los mismos datos: el HTML de inicio, cambio de minutos, bloque de 10, hoja de edición, cuenta, pausa, saltar, metrónomo, descanso, modo foco, fin, volver al inicio y recuperar sesión tras cerrar es idéntico (26 comparaciones). Sin probar: audio real y vibración.
- Sigue sin existir `window.RepertorioApp`.
- Quitado por ser código muerto: aviso «sin conexión» (`#sin-red`, nunca se activaba) y el botón «Imprimir» de la canción.
- Eliminados: servicios.js (+ botón, prueba y clave de respaldo). Impresión: no se porta (botón «Imprimir» de `legacy/app.js`).
- Aislamiento: timer, zoom y música no se importan entre sí (`scripts/aislamiento.mjs`).

## Falta (un chat nuevo por pantalla)
4. Teoría (`legacy/teoria.js`, usa Tonal/Tone de `public/vendor`).
5. Practicar (`legacy/practicar.js`) + `notacion`, `lecciones`, `retos`, `ritmo`, `digitacion`, `progresiones`, `rearmonizar`, `metro-pro`, `preparar`, `analisis`.
6. `sync` (se mantiene; `api/sync.js` + Redis). 7. `public/sw.js`: su lista BASE usa nombres viejos; adaptarla al build de Vite (ya se registra desde `ui/arranque.ts`).
8. Tests: portar `test/*.mjs` (apuntan a archivos de `legacy/`); script actual `test:legacy`.

## Decisiones del usuario
Quitar solo servicios.js (el service worker se queda) · sin React · mantener sync · tests después · UI/estilos idénticos.
