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

## Direcciones por sección
Cada sección tiene la suya: `#timer`, `#teoria`, `#practicar` y `#cancion/<id>`. Si recargas la página o la app se reinicia, vuelve a abrirse esa sección (el Timer incluso retoma su sesión en marcha) y «atrás» sigue llevando a la lista. Está en `src/ui/ruta.ts`; las demás pantallas solo ponen su `#…` en `history.pushState`.

## Estilo por sección
Todo está en `estilos.css`, al final: cada sección redefine sus variables de color (`--bg`, `--accent`, `--fondo`, `--boton`…) para claro y escenario, y las sombras salen de tres niveles de elevación (`--e1`, `--e2`, `--e3`). Canciones = partitura, Teoría = pizarra, Practicar = gimnasio, Timer = cabina (su propio oscuro).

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

### Cómo se mantiene al día (por sección)
Los datos se reparten en tres dominios (`dominioDe` en `src/core/almacenamiento.ts`): **canciones**, **practica** y **timer**. Cada sección sincroniza solo el suyo (`seccion()` en `src/ui/sync.ts`):

| Dónde estás | Qué hace |
|---|---|
| Lista de canciones | Pregunta la versión cada **6 s** (30 s si no tocas nada en 10 min) y baja solo las canciones. |
| Inicio del Timer | Igual, pero baja solo lo del Timer (áreas, ajustes, sesiones, totales). |
| Inicio de Practicar | Una sola pregunta **al entrar**; si hay algo nuevo baja solo lo de Practicar y repinta la tarjeta de «Hoy». |
| Teoría, una canción abierta, un ejercicio, una sesión del Timer | No pregunta nada. |

- **Subir:** lo de Canciones y Timer ~1,2 s después de cambiar; lo de Practicar al salir de la sección (o tras 1 min sin tocar nada) y al cerrar o esconder la app. Siempre sube todo el estado ya mezclado.
- La pregunta es `GET /api/sync?rev`: 1 comando de Redis. Bajar por sección no vuelve a subir lo bajado (así dos dispositivos no se pasan el turno).
- Al abrir la app se hace una sincronización completa; al volver a la app, recuperar internet o enfocar la ventana se pregunta de inmediato.
- Con la app cerrada o en segundo plano el navegador no deja correr nada: al abrirla se pone al día.
- **Gasto medido:** dos dispositivos en la lista, ~8 comandos cada 20 s; en Teoría o dentro de un ejercicio, 0. Cada dominio sincroniza por separado; para cambiar los tiempos mira las constantes al inicio de `src/ui/sync.ts`.
- **Qué viaja:** canciones, progreso, sesiones y totales del Timer y ajustes (nombres, descripciones y colores de las áreas del Timer incluidos; cada área gana por separado, el cambio más reciente). Tema, zoom, sonido y el pase quedan en cada aparato.

## Licencias
Código MIT. Piano: Salamander Grand Piano de Alexander Holm (CC BY 3.0). Reglas de Rearmonizar adaptadas de Jangle (MIT).
