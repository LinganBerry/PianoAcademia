// Sincronización entre tus dispositivos: guarda UN estado (tu progreso y tus canciones) en Upstash Redis (Vercel Marketplace).
// Variables de entorno: SYNC_KEY (tu clave, 10+ caracteres) y KV_REST_API_URL / KV_REST_API_TOKEN (las pone Vercel al conectar Upstash).
// Entrar:  POST { accion: 'entrar', clave }  -> { token, hasta }  (pase de 30 días para ESE dispositivo; 5 intentos fallidos = 10 min de espera)
// Con el pase (cabecera Authorization: Bearer <token>):
//   GET -> { rev, estado }      GET ?rev -> { rev } (barato: así los otros dispositivos se enteran en segundos si hay algo nuevo)      PUT { rev, estado } -> guarda si rev coincide; si no, 409 con lo último guardado (el cliente lo mezcla y reintenta)
//   POST { accion: 'salir' } cierra este dispositivo · POST { accion: 'salir-todas' } cierra todos los dispositivos
// Sin pase válido no se lee ni se guarda nada en el servidor.
import { createHash, randomBytes, timingSafeEqual } from 'node:crypto';

const CLAVE_REDIS = 'pianoacademia:estado', REV = 'pianoacademia:rev', EPOCA = 'pianoacademia:epoca', SESION = 'pianoacademia:sesion:', INTENTOS = 'pianoacademia:intentos:';
const MAX_BYTES = 900 * 1024, DIAS = 30, VIDA = DIAS * 86400, MAX_INTENTOS = 5, ESPERA = 600, MIN_CLAVE = 10;
// Comparar la versión y guardar en UN paso: dos dispositivos a la vez no se pisan.
const GUARDAR = "local r = redis.call('GET', KEYS[2]) if r and r ~= ARGV[1] then return 0 end redis.call('MSET', KEYS[1], ARGV[2], KEYS[2], ARGV[3]) return 1";
const sha = s => createHash('sha256').update(String(s));
const hash = s => sha(s).digest();

async function redis(...cmd) {
  const url = process.env.KV_REST_API_URL || process.env.UPSTASH_REDIS_REST_URL, token = process.env.KV_REST_API_TOKEN || process.env.UPSTASH_REDIS_REST_TOKEN;
  if (!url || !token) throw Object.assign(new Error('Falta conectar Upstash Redis en Vercel.'), { codigo: 503 });
  const r = await fetch(url, { method: 'POST', headers: { Authorization: 'Bearer ' + token, 'Content-Type': 'application/json' }, body: JSON.stringify(cmd) });
  const j = await r.json().catch(() => ({}));
  if (!r.ok || j.error) throw Object.assign(new Error('Redis no respondió.'), { codigo: 502 });
  return j.result;
}
const leer = async () => { const t = await redis('GET', CLAVE_REDIS); try { const o = t ? JSON.parse(t) : null; return o && typeof o.rev === 'number' ? o : { rev: 0, estado: null }; } catch (e) { return { rev: 0, estado: null }; } };
const cuerpoDe = req => { try { const b = typeof req.body === 'string' ? JSON.parse(req.body) : req.body; return b && typeof b === 'object' ? b : null; } catch (e) { return null; } };
const ipDe = req => String(req.headers['x-vercel-forwarded-for'] || req.headers['x-forwarded-for'] || req.headers['x-real-ip'] || 'desconocida').split(',')[0].trim();

// El token vive en Redis (solo su huella) con la época de entonces: «cerrar en todos» sube la época y todos los pases dejan de valer.
async function pase(req) {
  const m = /^Bearer ([0-9a-f]{64})$/.exec(String(req.headers.authorization || ''));
  if (!m) return null;
  const llave = SESION + sha(m[1]).digest('hex');
  const [guardada, epoca, rev] = await redis('MGET', llave, EPOCA, REV);
  return guardada !== null && guardada === (epoca ?? '0') ? { llave, rev } : null;
}

async function entrar(req, res, clave) {
  const cuerpo = cuerpoDe(req), cuenta = INTENTOS + sha(ipDe(req)).digest('hex').slice(0, 24);
  const n = await redis('INCR', cuenta);
  if (n === 1) await redis('EXPIRE', cuenta, ESPERA);
  if (n > MAX_INTENTOS) return res.status(429).json({ error: 'Demasiados intentos. Espera 10 minutos.' });
  if (!cuerpo || typeof cuerpo.clave !== 'string' || !timingSafeEqual(hash(cuerpo.clave), hash(clave))) return res.status(401).json({ error: 'Clave incorrecta.' });
  await redis('DEL', cuenta);
  const token = randomBytes(32).toString('hex'), epoca = (await redis('GET', EPOCA)) ?? '0';
  await redis('SET', SESION + sha(token).digest('hex'), epoca, 'EX', VIDA);
  return res.status(200).json({ token, hasta: new Date(Date.now() + VIDA * 1000).toISOString() });
}

export default async function handler(req, res) {
  res.setHeader('Cache-Control', 'no-store');
  const clave = process.env.SYNC_KEY || '';
  if (clave.length < MIN_CLAVE) return res.status(503).json({ error: 'Falta SYNC_KEY (10+ caracteres) en Vercel.' });
  try {
    if (req.method === 'POST' && cuerpoDe(req)?.accion === 'entrar') return await entrar(req, res, clave);
    const sesion = await pase(req);
    if (!sesion) return res.status(401).json({ error: 'Sesión no válida o vencida.' });
    const llave = sesion.llave;
    if (req.method === 'GET') {
      if (/[?&]rev(=|&|$)/.test(String(req.url || ''))) return res.status(200).json({ rev: sesion.rev !== null && Number.isFinite(Number(sesion.rev)) ? Number(sesion.rev) : (await leer()).rev });
      return res.status(200).json(await leer());
    }
    if (req.method === 'PUT') {
      const cuerpo = cuerpoDe(req);
      if (!cuerpo || typeof cuerpo.rev !== 'number' || !cuerpo.estado || typeof cuerpo.estado !== 'object') return res.status(400).json({ error: 'Datos inválidos.' });
      const actual = await leer();
      if (actual.rev !== cuerpo.rev) return res.status(409).json(actual);
      const nuevo = JSON.stringify({ rev: actual.rev + 1, estado: cuerpo.estado });
      if (Buffer.byteLength(nuevo) > MAX_BYTES) return res.status(413).json({ error: 'Hay demasiados datos para sincronizar.' });
      const ok = await redis('EVAL', GUARDAR, 2, CLAVE_REDIS, REV, String(actual.rev), nuevo, String(actual.rev + 1));
      if (!ok) return res.status(409).json(await leer());
      return res.status(200).json({ rev: actual.rev + 1 });
    }
    if (req.method === 'POST') {
      const accion = cuerpoDe(req)?.accion;
      if (accion === 'salir') { await redis('DEL', llave); return res.status(200).json({ ok: true }); }
      if (accion === 'salir-todas') { await redis('INCR', EPOCA); return res.status(200).json({ ok: true }); }
      return res.status(400).json({ error: 'Acción desconocida.' });
    }
    res.setHeader('Allow', 'GET, PUT, POST'); return res.status(405).json({ error: 'Método no permitido.' });
  } catch (e) { return res.status(e.codigo || 500).json({ error: e.codigo ? e.message : 'Error del servidor.' }); }
}
