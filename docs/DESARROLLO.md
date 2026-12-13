# PianoAcademia · Guía para instalarla y modificarla

> Esta guía es para quien quiera publicar su propia copia de la app o tocar el código. Si solo quieres usarla, mira el [README](../README.md).

## Usar
- **Online:** sitio estático (Vite) para Vercel. `npm run build` deja todo en `dist/`.
- **Local:** `npm ci`, luego `npm run dev` (desarrollo) o `npm run build && npx vite preview` (como en producción).
- **iPhone:** Safari → Compartir → *Añadir a pantalla de inicio* (instalada, Safari no borra los datos).
- **Sin internet:** en la pantalla principal, *Usar sin internet → Preparar* (con señal) guarda el piano y la página.

## Código
TypeScript estricto, sin framework (DOM directo). Dependencias: solo `vite` y `typescript`.
- `src/music/` lógica pura (sin DOM ni audio; los tests la importan directo con Node 22).
- `src/state/` datos y estado (canciones, timer, zoom). `src/core/` utilidades. `src/data/` repertorio inicial.
- `src/ui/` pantallas. `src/types/` tipos. `public/` íconos, manifest, `sw.js` y `vendor/` (Tone, Tonal, piano, fuente).
- `api/` función serverless de sincronización. `scripts/` herramientas (`generar-respaldo.mjs`, `contraste.mjs`). `test/` pruebas (importan el `.ts` directo con Node 22).

## Editar canciones
Toca 5 veces el título (o abre `/?editar`); hace falta tener el pase de sincronización de este dispositivo (ver más abajo). Los cambios se guardan en el dispositivo y se sincronizan.
La primera vez se muestran las canciones de `src/data/repertorio.ts`; para actualizarlas con tu copia: `node scripts/generar-respaldo.mjs repertorio-copia.json`.
**Respaldo:** en *Ajustes* del editor descarga la copia `.json`; con *Importar* la recuperas (suma y actualiza, nunca quita).

## Comprobaciones
`npm run typecheck` · `npm run build` · `npm run aislamiento` · `npm test` (pruebas; no necesitan navegador).

## Sincronizar varios dispositivos (se configura una sola vez)
1. En Vercel → tu proyecto → Storage → Marketplace → **Upstash for Redis** → conéctalo (pone `KV_REST_API_URL` y `KV_REST_API_TOKEN`).
2. En Settings → Environment Variables crea `SYNC_KEY` con tu clave (mínimo 10 caracteres) y vuelve a desplegar.
3. En cada dispositivo: Practicar → Estadísticas → Copia y sincronización → pon la clave y **Entrar**. El servidor da un pase de **30 días** para ese dispositivo y no la vuelve a pedir.
4. **Cerrar sesión** quita el pase de ese dispositivo; **Cerrar en todos** invalida el de todos tus dispositivos.

Sin pase no se puede sincronizar ni editar canciones: la app sigue funcionando, solo con lo local de cada dispositivo. 5 claves incorrectas seguidas bloquean 10 minutos ese intento.

### Cómo se mantiene al día (casi en tiempo real)
- **Al cambiar algo** (canción, progreso, ajustes) se sube ~1,2 s después.
- **Mientras la app está a la vista** cada dispositivo pregunta cada **6 s** (30 s si no la tocas en 10 minutos) si hay una versión nueva; la pregunta es una sola lectura barata en Redis (`GET /api/sync?rev`). Si la hay, la baja y repinta: la lista de canciones y el Timer se actualizan sin recargar.
- Al volver a la app, recuperar internet o enfocar la ventana se pregunta de inmediato.
- Con la app cerrada o en segundo plano el navegador no deja correr nada: al abrirla se pone al día enseguida.
- **Gasto:** dos dispositivos abiertos y quietos son ~1 200 comandos de Redis por hora (cada pregunta es 1 comando). Si te acercas al límite gratuito de Upstash, sube `SONDEO` en `src/ui/sync.ts`.
- Qué viaja: canciones, progreso, sesiones y totales del Timer, y los ajustes (nombres, descripciones y colores de las áreas del Timer incluidos; cada área gana por separado, el cambio más reciente). Tema, zoom, sonido y el pase quedan en cada aparato.
- La bajada del sondeo **no** vuelve a subir lo que acaba de bajar (así dos dispositivos no se pasan el turno para siempre).

## Licencias
Código MIT. Piano: Salamander Grand Piano de Alexander Holm (CC BY 3.0). Reglas de Rearmonizar adaptadas de Jangle (MIT).
