# Migración a TypeScript: terminada

La app es TypeScript estricto con Vite; el código anterior en JavaScript (`legacy/`) ya se borró y **todas** las pruebas corren sobre `src/`.

## Estado
- Pantallas y estado portados: lista, canción, editor, timer, teoría, practicar (Reconocer, digitación, progresiones, rearmonizar, metrónomo, estadísticas), sincronización, PWA y cambios para iPhone.
- Lógica pura en `src/music/` y `src/state/` sin imports de runtime entre carpetas que no deban (`npm run aislamiento` lo vigila); todos los imports llevan `.ts` para que Node 22 cargue el código directo en las pruebas (`tsconfig`: `allowImportingTsExtensions`).
- Borrado por no usarse o por código muerto: ritmo, retos de acordes, lecciones, sesión diaria, Presentar, Servicios (setlist), metrónomo sencillo, `scripts/comparar.mjs` (consultaba un `/api/canciones` que ya no existe).
- Metrónomo: uno solo (`ui/metro-pro.ts`, en Practicar). El Timer conserva el suyo (otro AudioContext, volumen y sonido). La canción no lleva metrónomo.
- Sincronización: `api/sync.js` (clave → pase de 30 días por dispositivo, 5 intentos fallidos = 10 min de espera, «Cerrar sesión» y «Cerrar en todos») + `music/sync.ts` + `ui/sync.ts`. Sin pase no se sincroniza ni se edita; lo local sigue siendo de cada dispositivo.

## Comprobaciones (todas deben pasar)
`npm run typecheck` · `npm run aislamiento` · `npm run build` · `npm test` (185 pruebas).

## Pendientes conocidos (no son parte de la migración)
- Probar en un iPhone real: audio, bloqueo de pantalla, vibración y el flujo de sincronización contra el servidor de Vercel con tu `SYNC_KEY`.
