// Sincronización entre tus dispositivos: guarda UN estado (tu progreso y tus canciones) en Upstash Redis (Vercel Marketplace).
// Variables de entorno: SYNC_KEY (tu clave, 12+ caracteres) y KV_REST_API_URL / KV_REST_API_TOKEN (las pone Vercel al conectar Upstash).
// GET  -> { rev, estado }            PUT { rev, estado } -> guarda si rev coincide; si no, 409 con lo último guardado (el cliente lo mezcla y reintenta).
import { createHash, timingSafeEqual } from 'node:crypto';

const CLAVE_REDIS = 'pianoacademia:estado';
const MAX_BYTES = 900 * 1024;
const hash = s => createHash('sha256').update(String(s)).digest();

async function redis(...cmd) {
  const url = process.env.KV_REST_API_URL || process.env.UPSTASH_REDIS_REST_URL, token = process.env.KV_REST_API_TOKEN || process.env.UPSTASH_REDIS_REST_TOKEN;
  if (!url || !token) throw Object.assign(new Error('Falta conectar Upstash Redis en Vercel.'), { codigo: 503 });
  const r = await fetch(url, { method: 'POST', headers: { Authorization: 'Bearer ' + token, 'Content-Type': 'application/json' }, body: JSON.stringify(cmd) });
  const j = await r.json().catch(() => ({}));
  if (!r.ok || j.error) throw Object.assign(new Error('Redis no respondió.'), { codigo: 502 });
  return j.result;
}
const leer = async () => { const t = await redis('GET', CLAVE_REDIS); try { const o = t ? JSON.parse(t) : null; return o && typeof o.rev === 'number' ? o : { rev: 0, estado: null }; } catch (e) { return { rev: 0, estado: null }; } };

export default async function handler(req, res) {
  res.setHeader('Cache-Control', 'no-store');
  const clave = process.env.SYNC_KEY || '';
  if (clave.length < 12) return res.status(503).json({ error: 'Falta SYNC_KEY (12+ caracteres) en Vercel.' });
  const dada = String(req.headers['x-sync-key'] || '');
  if (!timingSafeEqual(hash(dada), hash(clave))) return res.status(401).json({ error: 'Clave incorrecta.' });
  try {
    if (req.method === 'GET') return res.status(200).json(await leer());
    if (req.method === 'PUT') {
      let cuerpo; try { cuerpo = typeof req.body === 'string' ? JSON.parse(req.body) : req.body; } catch (e) { return res.status(400).json({ error: 'Datos inválidos.' }); }
      if (!cuerpo || typeof cuerpo.rev !== 'number' || !cuerpo.estado || typeof cuerpo.estado !== 'object') return res.status(400).json({ error: 'Datos inválidos.' });
      const actual = await leer();
      if (actual.rev !== cuerpo.rev) return res.status(409).json(actual);
      const nuevo = JSON.stringify({ rev: actual.rev + 1, estado: cuerpo.estado });
      if (Buffer.byteLength(nuevo) > MAX_BYTES) return res.status(413).json({ error: 'Hay demasiados datos para sincronizar.' });
      await redis('SET', CLAVE_REDIS, nuevo);
      return res.status(200).json({ rev: actual.rev + 1 });
    }
    res.setHeader('Allow', 'GET, PUT'); return res.status(405).json({ error: 'Método no permitido.' });
  } catch (e) { return res.status(e.codigo || 500).json({ error: e.codigo ? e.message : 'Error del servidor.' }); }
}
