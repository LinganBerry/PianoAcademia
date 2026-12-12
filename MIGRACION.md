# Migración a TypeScript estricto (rama `migracion-ts`)

Toolchain: Vite + TypeScript sin React (DOM directo). `npm run typecheck`, `npm run build`, `npm run aislamiento`.
El código anterior está en `legacy/` (referencia; se borra al terminar). `estilos.css` no se toca.

## Hecho
- `src/types/`: comun, cancion, timer, teoria, practicar, zoom, metro-pro.
- `src/core/`: almacenamiento (leer/guardar/respaldo de progreso), dom (`el`, `$`, `requerir`).
- `src/music/`: romanos, transponer, hoja, repaso, metro-pro.
- `src/state/timer/`: areas, temporizador, registro, historial. `src/state/zoom.ts`. `src/state/canciones/almacen.ts`.
- `src/ui/`: dialogo, lateral, sensacion. `src/data/repertorio.ts` (16 canciones tipadas).
- Lista + canción (`legacy/app.js` ya portado): `src/ui/lista.ts`, `cancion.ts`, `presentar.ts`, `hoja-vista.ts`, `tono.ts`, `tema.ts`, `fondo.ts`, `arranque.ts`; `src/core/busqueda.ts`; `src/music/analisis.ts` (solo `relacionadas`). `src/main.ts` ya arranca todo. Probado en navegador (lista, búsqueda, canción, transponer, enfoque, zoom, metrónomo, letra, presentar, tema) y `relacionadas` da lo mismo que el código viejo en las 16 canciones.
- Editor (`legacy/editor.js` ya portado): `src/ui/editor.ts`, activo solo con `?editar` y clave del dueño (`iniciarEditor()` en `main.ts`). Usa `ganchos.acciones` y `fijarDatos` de `ui/lista.ts`; tras cada cambio relee `publico()` y repinta. Límites (`LIM`) y `esTono` vienen de `state/canciones/almacen.ts` (ya no hay copia). Quitados por muertos: parámetros `cerrable`/`apilada` de `abrirCapa`. `src/music/analisis.ts` ahora incluye `sugerirTono`, `sugerirTonosPartes`, `revisarGrafias`, `corregirCancion` (idénticos al código viejo en 4000 casos aleatorios + las 16 canciones). Probado en jsdom: nueva, error de partes, guardar, editar, papelera, ajustes.
- Timer UI (`legacy/timerpiano.js` ya portado, parte DOM): `src/ui/timer/timer.ts` (inicio, sesión, resumen, hoja de áreas, abrir/cerrar/atrás; `iniciarTimer()` en `main.ts`, `abrirTimer()` exportado para Practicar), `sonido.ts` (Web Audio) y `svg.ts`. `core/dom.ts`: `el` ahora acepta `style` como texto. Probado en jsdom contra el código viejo con los mismos datos: el HTML de inicio, cambio de minutos, bloque de 10, hoja de edición, cuenta, pausa, saltar, metrónomo, descanso, modo foco, fin, volver al inicio y recuperar sesión tras cerrar es idéntico (26 comparaciones). Sin probar: audio real y vibración.
- Teoría (`legacy/teoria.js` ya portado): `src/ui/teoria.ts` (`iniciarTeoria()` en `main.ts`), `src/ui/piano.ts` (carga de Tonal/Tone y piano compartido; reemplaza `window.RepertorioAudio`/`RepertorioTeoria`: Practicar importa `tocarPasos`, `parar`, `esPiano`, `archivosAudio`, `cargarTonal` de ahí y `MODOS` de `music/teoria`), `src/music/teoria.ts` (nombres, grados, círculo). Probado en jsdom contra el código viejo: 81 comparaciones (escalas, modos, otras escalas, 18 tipos de acorde, más acordes, círculo, «Más», cambios de pestaña) idénticas. Única diferencia: los grupos de pastillas ahora sí llevan `role="group"` (el código viejo ponía una propiedad `rol` muerta). Sin probar: audio real.
- Cambios visuales pedidos después del port (ver «Cambios de interfaz»).
- Sigue sin existir `window.RepertorioApp`.
- Eliminado a pedido: «▶ Presentar» de la canción (`ui/presentar.ts` y su CSS).
- Movimiento extra (`estilos.css` final + `cascada()` en `ui/movimiento.ts`): entradas en cascada al abrir pantallas, pop en acierto, sacudida en fallo, barras que crecen, desplegables suaves. Solo transform/opacity; se apagan con «reducir movimiento» y con `html.ligero`.
- Quitado por ser código muerto: aviso «sin conexión» (`#sin-red`, nunca se activaba) y el botón «Imprimir» de la canción.
- Eliminados: servicios.js (+ botón, prueba y clave de respaldo). Impresión: no se porta (botón «Imprimir» de `legacy/app.js`).
- Aislamiento: timer, zoom y música no se importan entre sí (`scripts/aislamiento.mjs`).

## Falta (un chat nuevo por pantalla)
4. Practicar, por partes (un `.patch` cada una):
   - ✅ Parte 1: `src/ui/practicar.ts` + `src/music/notacion.ts` (`iniciarPracticar()` en `main.ts`). Las pantallas que faltan se enchufan en `ganchos` (`ui/practicar.ts`): `progresiones`, `digitacion`, `rearmonizar`, `metronomo`, `tarjetaSync`; sin ellas su fila no aparece.
   - ✅ Parte 2: `rearmonizar` (`music/rearmonizar.ts` + `ui/rearmonizar.ts`) · `metro-pro` (`music/metro-pro.ts` + `ui/metro-pro.ts`; es el único metrónomo: se borró `music/metronomo.ts` y la canción ya no lleva metrónomo (se busca en Practicar); el Timer conserva su metrónomo 4/4 porque usa otro AudioContext, otro volumen y otro sonido) · `preparar` (`music/preparar.ts` + `ui/preparar.ts`, tarjeta «Usar sin internet» bajo la lista) · `analisis` (ya estaba portado en `music/analisis.ts`; solo faltaba su test). `main.ts` asigna `rearmonizar` y `metronomo` a `ganchos` y llama `iniciarPreparar()`.
   - Faltan en Practicar: nada (la tarjeta de sync llega con `sync`).
   - Borrados (no se portan): ritmo (dictado rítmico), retos de acordes, lecciones cortas; fuente `atril-ritmo`; su CSS.
   - Quitado por código muerto: «sesión diaria» (nada la iniciaba) y `elegirTemaDiario`; `svgTeclado`/`svgAcorde`.
5. `sync` (se mantiene; `api/sync.js` + Redis).
6. Tests: portar `test/*.mjs` (apuntan a archivos de `legacy/`); script actual `test:legacy`.

## Cambios de interfaz (pedidos por el usuario, ya no es «UI idéntica»)
- iPhone: `--arriba` (inset superior con mínimo 8px) en `.capa-t` (Ajustes y demás ventanas del editor), `.cbarra`, `body` y avisos; `.capa-p` respeta el borde inferior.
- Movimiento global (`estilos.css`, final): botones con rebote al soltar, aro deslizante entre pastillas (`ui/movimiento.ts`, usado en Canciones y Teoría), filas de canciones entran en cascada al abrir o cambiar de tono, sectores del círculo con rebote. Respeta «reducir movimiento».
- Teoría › Acordes: tónica, tipo y «Más acordes» juntos arriba (sin rótulos sueltos), teclado más bajo, inversiones compactas: las 4 caben en un iPhone sin bajar.
- Editor: «Nota» sin «capo 2»; ayuda de «¿Cómo escribo las partes?» con ejemplo; quitado el aviso de derechos de autor.
- Practicar (en `legacy/`, para cuando se porte): Rearmonizar sin «★ Mejor ajuste aquí» (también la marca `mejor` y su CSS); Metrónomo sin «negra = bpm»; Estadísticas › «Otros ejercicios» ya no dice «ritmo»; «Tu progreso» de Retos de progresiones con fichas pequeñas (solo CSS).
- PWA: `public/manifest.webmanifest` (id, standalone), metas de iPhone, rutas absolutas a `public/` en `index.html`; `vite.config.ts` (`paqueteOffline`) pone en `public/sw.js` la lista real de `dist/` y una marca nueva de caché en cada build. `test/sw-prueba.mjs` ahora lee `public/sw.js`.
- Seguridad: `vercel.json` suma HSTS, COOP/CORP, `upgrade-insecure-requests`, Permissions-Policy ampliada y `Cache-Control: no-cache` para `/sw.js`; `api/sync.js` responde 400 (no 500) a un JSON roto.

## Decisiones del usuario
Quitar solo servicios.js (el service worker se queda) · sin React · mantener sync · tests después · UI/estilos idénticos.

## Parte 2 de Practicar: notas
- Probado en jsdom contra el código viejo (HTML idéntico): Rearmonizar con las 16 canciones × 5 niveles × «sumar anteriores» × cada acorde, usar/quitar, partes y atrás; Metrónomo (compás, acentos, subdivisión, swing, entrenador, sonido, entradas, guardado y configuración dañada); tarjeta «Usar sin internet». Sin probar: audio real, vibración y bloqueo de pantalla.
- Tests portados a `src/*.ts`: `analisis`, `metro-pro`, `rearmonizar`, `preparar` (`test/metronomo-prueba.mjs` se borró con el metrónomo sencillo). `tsconfig.json` suma `allowImportingTsExtensions` y `music/analisis.ts` importa `./romanos.ts` para que Node 22 lo cargue directo.
- Canción: sin metrónomo (a pedido); se quitaron la capa `#metro-capa`, su CSS y las reglas `.redondo`/`.bpm`.

## Limpieza de la raíz y orden pendiente
- Borrados los `.js` duplicados de la raíz y los íconos y el manifest repetidos (los buenos están en `public/`). `canciones.js` (respaldo) pasó a `legacy/`; `servicios.js` y su prueba se borraron (función eliminada). Las pruebas y `scripts/` ahora apuntan a `legacy/`.
- **Antes de borrar `legacy/`:** portar al código nuevo (`src/*.ts`, Node 22) las pruebas que aún importan `legacy/`: almacen, comparar, transponer, sync, sync-api, tonalidades, repaso, notacion, digitacion, timer, temporizador, timerpiano, progresiones, hoja, local, romanos, ayuda-sesion. Solo cuando todas pasen sobre `src/` se borra `legacy/` (y `scripts/comparar.mjs`, `generar-respaldo.mjs` si ya no hacen falta).
- Teoría: botones, inversiones y círculo más pequeños; el círculo muestra armadura y acordes sin bajar (la escala quedó dentro de «Más»); elegir en «Más acordes» ya no devuelve el foco al `<select>`.

## Sincronización con pase de 30 días
- `api/sync.js`: `entrar` con la clave (`SYNC_KEY`, mínimo 10 caracteres) → pase de 30 días por dispositivo (en Redis solo su huella); 5 intentos fallidos por IP = 10 min de espera; `salir` y `salir-todas` (época). GET/PUT solo con pase.
- `music/sync.ts` (protocolo, sin DOM), `ui/sync.ts` (tarjeta en Practicar › Estadísticas; asignada a `ganchos.tarjetaSync`; marca `data-dueno`), `types/sync.ts`. `ui/lista.ts` usa `sesionVigente` para el modo editor. La clave vieja guardada en `repertorio-sync-v1` ya no sirve: hay que entrar una vez.
- Pruebas: `sync-api`, `sync` (sobre `src/music/sync.ts`) y `fusion` (mezcla del almacén; sigue sobre `legacy/` hasta portar `almacen`). `legacy/sync.js` borrado. Probado en Chromium (iPhone 390×844) con servidor simulado: clave mala, entrar, recarga sin pedir clave, pase vencido, cerrar sesión.
