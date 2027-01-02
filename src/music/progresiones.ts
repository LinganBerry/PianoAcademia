// Retos de progresiones: sale una progresión de TUS canciones escrita en números romanos y un tono. La tocas en tu piano y compruebas.
// Lógica pura (transposición, estadísticas, elección del reto): sin DOM. La pantalla está en ui/progresiones.
import type {
  Calidad, CancionFuente, EstadProg, Fecha, NotaLeida, OpcionesReto, ProgresionDisponible, Intento, RegistroTono, ResumenProg, RetoProgresion, TonoLeido
} from '../types';

const LETRAS = 'CDEFGAB', PC_LETRA = [0, 2, 4, 5, 7, 9, 11];
const ESC_MAYOR = [0, 2, 4, 5, 7, 9, 11], ESC_MENOR = [0, 2, 3, 5, 7, 8, 10];
const SIMBOLO: Record<string, string> = { '-1': 'b', '0': '', '1': '#' };
const NOMBRE_PC = ['C', 'Db', 'D', 'Eb', 'E', 'F', 'F#', 'G', 'Ab', 'A', 'Bb', 'B'];
// Los 12 tonos de cada calidad, escritos como se usan en la práctica.
export const TONOS: { M: readonly string[]; m: readonly string[] } = {
  M: ['C', 'Db', 'D', 'Eb', 'E', 'F', 'F#', 'G', 'Ab', 'A', 'Bb', 'B'],
  m: ['Cm', 'C#m', 'Dm', 'Ebm', 'Em', 'Fm', 'F#m', 'Gm', 'G#m', 'Am', 'Bbm', 'Bm']
};
const MIN_ACORDES = 2, MAX_ACORDES = 16;
const en = (lista: readonly number[], i: number): number => lista[i] ?? 0;

// --- notas y tonos ---
const parseNota = (s: string | null | undefined): NotaLeida | null => {
  const m = /^([A-G])([#♯b♭]*)/.exec(s || '');
  return m && { letra: LETRAS.indexOf(m[1] ?? ''), alt: [...(m[2] ?? '')].reduce((a, x) => a + (x === '#' || x === '♯' ? 1 : -1), 0), largo: m[0].length };
};
const clase = (n: NotaLeida): number => (en(PC_LETRA, n.letra) + n.alt + 120) % 12;
export const parseTono = (t: string): TonoLeido | null => { const n = parseNota(t); return n && { nota: n, menor: String(t).slice(n.largo).startsWith('m') }; };
export const calidadDe = (t: string): Calidad | null => { const p = parseTono(t); return p ? (p.menor ? 'm' : 'M') : null; };
const escribir = (letra: number, alt: number): string => (LETRAS[letra] ?? '') + (SIMBOLO[String(alt)] ?? '');

// Mueve una nota (con su nombre) de un tono a otro conservando su GRADO y su alteración: en C mayor, Bb (♭VII) pasa a Db en Eb.
function mover(n: NotaLeida, de: TonoLeido, a: TonoLeido): string {
  const d = (n.letra - de.nota.letra + 7) % 7;
  const esperado = (clase(de.nota) + en(de.menor ? ESC_MENOR : ESC_MAYOR, d)) % 12;
  const dif = ((clase(n) - esperado + 18) % 12) - 6;
  const letra = (a.nota.letra + d) % 7;
  const pc = (clase(a.nota) + en(a.menor ? ESC_MENOR : ESC_MAYOR, d) + dif + 120) % 12;
  const alt = ((pc - en(PC_LETRA, letra) + 18) % 12) - 6;
  return alt >= -1 && alt <= 1 ? escribir(letra, alt) : (NOMBRE_PC[pc] ?? '');   // nada de ## ni bb: se escribe de forma sencilla
}
// "Em7/B" de G mayor a Eb mayor -> "Cm7/G". Devuelve null si el acorde o los tonos no se pueden leer.
export function transponer(acorde: string, tonoOrigen: string, tonoDestino: string): string | null {
  const de = parseTono(tonoOrigen), a = parseTono(tonoDestino);
  const barra = /^(.*?)\/([A-G][#♯b♭]*)$/.exec(acorde || '');
  const base = barra ? (barra[1] ?? '') : (acorde || ''), raizN = parseNota(base), bajoN = barra ? parseNota(barra[2]) : null;
  if (!de || !a || !raizN) return null;
  return mover(raizN, de, a) + base.slice(raizN.largo) + (bajoN ? '/' + mover(bajoN, de, a) : '');
}

// --- progresiones disponibles (salen de tus canciones guardadas) ---
const hash = (s: string): string => { let h = 5381; for (const c of s) h = ((h * 33) ^ c.charCodeAt(0)) >>> 0; return h.toString(36); };
export const claveCancion = (c: CancionFuente): string => (typeof c.id === 'string' && /^[A-Za-z0-9_-]{6,40}$/.test(c.id)) ? c.id : 'x' + hash((c.titulo || '') + '|' + (c.artista || ''));
const ITEM = /^[A-Za-z0-9_-]{6,40}\|\d{1,2}$/;
export interface DepsProg { compases: (prog: string) => string[][]; romano: (acorde: string, tono: string) => string }
// compases y romano (music/romanos) llegan por parámetro: así este archivo no importa nada y se prueba directo con Node.
export function progresiones(canciones: readonly CancionFuente[] | null | undefined, deps: DepsProg): ProgresionDisponible[] {
  const out: ProgresionDisponible[] = [];
  for (const c of Array.isArray(canciones) ? (canciones as readonly CancionFuente[]) : []) {
    if (!c || c.borrada || !Array.isArray(c.partes)) continue;
    c.partes.forEach((p, k) => {
      const tono = (p && p.tono) || c.tono || '', cal = calidadDe(tono);
      if (!p || !p.prog || !cal) return;
      const grupos = deps.compases(p.prog), acordes = grupos.flat();
      if (acordes.length < MIN_ACORDES || acordes.length > MAX_ACORDES || !acordes.every(a => parseNota(a.split('/')[0]) && deps.romano(a, tono))) return;
      out.push({
        item: claveCancion(c) + '|' + k, titulo: c.titulo || '', artista: c.artista || '', parte: (p.nombre || 'Parte ' + (k + 1)), tono, cal, grupos,
        formula: grupos.map(g => g.map(a => deps.romano(a, tono)).join(' ')).join(' | '),
        original: grupos.map(g => g.join(' ')).join(' | ')
      });
    });
  }
  return out;
}
export const calidadDeTono = (t: string): Calidad => (String(t).endsWith('m') ? 'm' : 'M');
const calidadesDe = (op: OpcionesReto): Calidad[] => (op.fijo ? [calidadDeTono(op.fijo)] : op.calidad === 'M' ? ['M'] : op.calidad === 'm' ? ['m'] : ['M', 'm']);
const enPool = (pool: readonly ProgresionDisponible[], op: OpcionesReto): ProgresionDisponible[] => pool.filter(x => calidadesDe(op).includes(x.cal));

// Elige el siguiente reto: 4 de cada 10 salen de lo que has fallado (si lo activaste), sin repetir el anterior.
export function crearReto(pool: readonly ProgresionDisponible[], op: OpcionesReto = {}, azar: () => number = Math.random, previo: string | null = null, est: EstadProg | null = null): RetoProgresion | null {
  const base = enPool(pool, op);
  const primero = base[0]; if (!primero) return null;
  const flojos = op.repasar && est ? base.filter(x => { const s = est.items[x.item]; return s && s.v - s.a >= 1 && s.a / s.v < 0.8; }) : [];
  const peso = (x: ProgresionDisponible): number => { const s = est?.items[x.item]; return s ? s.v - s.a : 0; };
  let p = primero;
  for (let i = 0; i < 20; i++) {
    if (flojos.length && azar() < 0.4) {
      let t = azar() * flojos.reduce((s, f) => s + peso(f), 0);
      p = flojos[flojos.length - 1] ?? primero;
      for (const f of flojos) { t -= peso(f); if (t < 0) { p = f; break; } }
    } else p = base[Math.floor(azar() * base.length)] ?? primero;
    if (p.item !== previo || base.length === 1) break;
  }
  const lista = TONOS[p.cal];
  const destino = op.fijo && lista.includes(op.fijo) ? op.fijo : op.tono === 'original' ? p.tono : (lista[Math.floor(azar() * 12)] ?? p.tono);
  const acordes = p.grupos.map(g => g.map(a => transponer(a, p.tono, destino)));
  if (acordes.some(g => g.some(a => !a))) return null;
  return { ...p, destino, acordes: acordes.map(g => g.join(' ')).join(' | ') };
}

// --- estadísticas (por progresión: veces, aciertos, suma de milisegundos de los aciertos, mejor tiempo) ---
export const vacias = (): EstadProg => ({ items: {} });
const numero = (x: unknown): number => (typeof x === 'number' && Number.isFinite(x) && x >= 0 ? Math.min(x, 1e9) : 0);
const esMapa = (v: unknown): v is Record<string, unknown> => typeof v === 'object' && v !== null && !Array.isArray(v);
export function limpiar(raw: unknown): EstadProg {
  const est = vacias();
  if (!esMapa(raw) || !esMapa(raw['items'])) return est;
  for (const [k, x] of Object.entries(raw['items'])) {
    if (!ITEM.test(k) || !esMapa(x)) continue;
    const v = numero(x['v']), a = Math.min(numero(x['a']), v);
    est.items[k] = { v, a, ms: numero(x['ms']), mejor: numero(x['mejor']) };
  }
  return est;
}
export function registrar(est: EstadProg, item: string, bien: boolean, ms: number): EstadProg {
  const x = est.items[item] ?? (est.items[item] = { v: 0, a: 0, ms: 0, mejor: 0 });
  x.v++;
  if (bien) { x.a++; if (ms > 0) { x.ms += ms; x.mejor = x.mejor ? Math.min(x.mejor, ms) : ms; } }
  return est;
}
// --- tus 24 tonalidades: en cuántos retos tocaste cada una y cuántos acertaste ---
export const TODAS: readonly string[] = [...TONOS.M, ...TONOS.m];
const FECHA_T = /^\d{4}-\d{2}-\d{2}$/;
export function limpiarTonos(raw: unknown): Record<string, RegistroTono> {
  const o: Record<string, RegistroTono> = {};
  if (!esMapa(raw)) return o;
  for (const t of TODAS) {
    const x = raw[t]; if (!esMapa(x)) continue;
    const n = Math.min(100000, Math.max(0, Math.floor(Number(x['n'])) || 0)), a = Math.min(n, Math.max(0, Math.floor(Number(x['a'])) || 0));
    const f = x['f'];
    if (n > 0) o[t] = { n, a, f: typeof f === 'string' && FECHA_T.test(f) ? (f as Fecha) : ('' as Fecha) };
    const h = (Array.isArray(x['h']) ? x['h'] : []).filter((e): e is Intento => Array.isArray(e) && FECHA_T.test(String(e[0])) && typeof e[1] === 'string' && (e[2] === 0 || e[2] === 1) && typeof e[3] === 'number').slice(-HISTORIAL);
    const r = o[t]; if (r && h.length) r.h = h;
  }
  return o;
}
export function registrarTono(tonos: Record<string, RegistroTono>, t: string, bien: boolean, f: Fecha, item = '', ms = 0): Record<string, RegistroTono> {
  if (!TODAS.includes(t)) return tonos;
  const x = tonos[t] ?? (tonos[t] = { n: 0, a: 0, f: '' as Fecha });
  x.n++; if (bien) x.a++; x.f = f;
  if (item) x.h = [...(x.h ?? []), [f, item.split('|')[0] ?? item, bien ? 1 : 0, ms] as Intento].slice(-HISTORIAL);
  return tonos;
}
/** Dominada = entre tus últimos intentos: aciertos a tiempo en 3 canciones y 3 días distintos, 4 de los últimos 5 bien y tocada hace 21 días o menos. */
export const LIMITE_MS = 45000, VIGENCIA_DIAS = 21;
const HISTORIAL = 10;
/** 'AAAA-MM-DD' de este aparato (aquí a mano: la lógica musical no importa de fuera). */
const diaDeHoy = (): string => { const d = new Date(), dos = (n: number): string => String(n).padStart(2, '0'); return `${d.getFullYear()}-${dos(d.getMonth() + 1)}-${dos(d.getDate())}`; };
export function estadoTono(x: RegistroTono | undefined, hoy: string = diaDeHoy()): 'nuevo' | 'proceso' | 'dominada' {
  if (!x || !x.n) return 'nuevo';
  const h = x.h ?? [], rapidos = h.filter(e => e[2] === 1 && e[3] <= LIMITE_MS);
  const dias = (Date.parse(hoy) - Date.parse(x.f ?? '')) / 864e5;
  const ok = new Set(rapidos.map(e => e[1])).size >= 3 && new Set(rapidos.map(e => e[0])).size >= 3
    && h.slice(-5).filter(e => e[2] === 1).length >= 4 && dias <= VIGENCIA_DIAS;
  return ok ? 'dominada' : 'proceso';
}
/** La tonalidad que toca trabajar: primero las que nunca has tocado (al azar); luego la que peor te sale, y a igualdad la más antigua. */
export function siguienteTono(tonos: Record<string, RegistroTono>, azar: () => number = Math.random, cals: readonly Calidad[] = ['M', 'm']): string {
  const lista = TODAS.filter(t => cals.includes(calidadDeTono(t)));
  const primera = lista[0]; if (!primera) return TODAS[0] ?? 'C';
  const nuevos = lista.filter(t => !tonos[t]?.n);
  if (nuevos.length) return nuevos[Math.floor(azar() * nuevos.length)] ?? primera;
  const flojos = lista.filter(t => estadoTono(tonos[t]) !== 'dominada'), base = flojos.length ? flojos : lista;
  const tasa = (t: string): number => { const x = tonos[t]; return x && x.n ? x.a / x.n : 0; };
  const fecha = (t: string): string => tonos[t]?.f ?? '';
  return base.slice().sort((p, q) => tasa(p) - tasa(q) || (fecha(p) < fecha(q) ? -1 : fecha(p) > fecha(q) ? 1 : 0))[0] ?? primera;
}
// Solo cuentan las progresiones que todavía existen en tus canciones.
export function resumen(est: EstadProg, pool: readonly ProgresionDisponible[]): ResumenProg {
  const por = new Map(pool.map(x => [x.item, x]));
  const filas = Object.entries(est.items).flatMap(([k, x]) => { const p = por.get(k); return p ? [{ ...p, ...x, prom: x.a ? x.ms / x.a : 0 }] : []; });
  const v = filas.reduce((s, f) => s + f.v, 0), a = filas.reduce((s, f) => s + f.a, 0);
  const repasar = filas.filter(f => f.v - f.a >= 1 && f.a / f.v < 0.8).sort((p, q) => p.a / p.v - q.a / q.v || q.v - p.v).slice(0, 6);
  return { v, a, repasar };
}
