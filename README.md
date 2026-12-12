# PianoAcademia

Repertorio de canciones con acordes y zona de práctica de piano, para la academia Charles A. Música.
Fusión de EarPiano y TimerPiano (ya no existen aparte). **Sin cuentas**: todo vive en el dispositivo; el servidor solo sirve para sincronizar (opcional).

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
- `legacy/` código anterior en JavaScript, solo de referencia mientras se portan sus pruebas; se borra después (ver `MIGRACION.md`).

## Editar canciones
Toca 5 veces el título (o abre `/?editar`). Los cambios se guardan en este dispositivo.
La primera vez se muestran las canciones de `src/data/repertorio.ts`.
**Respaldo:** en *Ajustes* del editor descarga la copia `.json`; con *Importar* la recuperas (suma y actualiza, nunca quita).

## Comprobaciones
`npm run typecheck` · `npm run build` · `npm run aislamiento` · `npm run test:legacy` (pruebas; no necesitan navegador).

## Sincronizar PC ↔ iPhone (una sola vez)
1. En Vercel → tu proyecto → Storage → Marketplace → **Upstash for Redis** → conéctalo (pone `KV_REST_API_URL` y `KV_REST_API_TOKEN`).
2. En Settings → Environment Variables crea `SYNC_KEY` con una clave tuya de 12+ caracteres y vuelve a desplegar.
3. En cada dispositivo: Practicar → Estadísticas → **Sincronizar mis dispositivos** → misma clave → Sincronizar ahora. Después se sincroniza sola al abrir y al cerrar la app.

## Licencias
Código MIT. Piano: Salamander Grand Piano de Alexander Holm (CC BY 3.0). Reglas de Rearmonizar adaptadas de Jangle (MIT).
