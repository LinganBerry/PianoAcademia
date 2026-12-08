# PianoAcademia

Repertorio de canciones con acordes y zona de práctica de piano, para la academia Charles A. Música.
Fusión de EarPiano y TimerPiano (ya no existen aparte). **Sin servidor, sin cuentas**: todo vive en el dispositivo.

## Usar
- **Local:** `python3 -m http.server 8000` y abre http://localhost:8000
- **Online:** es un sitio estático; sirve en Vercel o GitHub Pages sin configurar nada.
- **iPhone:** Safari -> Compartir -> *Añadir a pantalla de inicio* (instalada, Safari no borra los datos).

## Editar canciones
Toca 5 veces el título (o abre `/?editar`). Sin contraseña. Los cambios se guardan en este dispositivo.
La primera vez se muestran las canciones de `canciones.js`.
**Respaldo:** en *Ajustes* del editor descarga la copia `.json`; con *Importar* la recuperas (suma y actualiza, nunca quita).

## Pruebas
`npm test` (no necesita instalar nada).

## Sincronizar PC ↔ iPhone (una sola vez)
1. En Vercel → tu proyecto → Storage → Marketplace → **Upstash for Redis** → conéctalo (pone `KV_REST_API_URL` y `KV_REST_API_TOKEN`).
2. En Settings → Environment Variables crea `SYNC_KEY` con una clave tuya de 12+ caracteres y vuelve a desplegar.
3. En cada dispositivo: Practicar → Estadísticas → **Sincronizar mis dispositivos** → misma clave → Sincronizar ahora. Después se sincroniza sola al abrir y al cerrar la app.
