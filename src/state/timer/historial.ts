/** Lo que TimerPiano calcula sin DOM: racha con perdón, semana, mapa de calor, áreas personalizadas, mensajes y arcos. */
import type { ArcoAnillo, AreaId, AreaPersonal, AreasPersonales, AreaVisual, BloqueTimer, DiaMapa, DiaTimer, Fecha, HistorialDias, MensajeFin, MinutosPorArea, NivelDia, SesionTimer, VectorAreas } from '../../types';
import { acumular, AREA_IDS, suma, vacio } from './areas.ts';
import { MAX_MIN, PASO } from './temporizador.ts';

export const BASE: readonly AreaVisual[] = [
  { id: 'solfeo', label: 'Solfeo', hint: 'Lectura y ritmo', color: '#2ef2e0' },
  { id: 'hanon', label: 'Hanon', hint: 'Técnica de dedos', color: '#ff8a3d' },
  { id: 'oido', label: 'Canción a oído', hint: 'Sacar de oído', color: '#ff3d81' },
  { id: 'thompson', label: 'John Thompson', hint: 'Repertorio', color: '#a98bff' }
];
const MAX_NOMBRE = 24, MAX_HINT = 40, COLOR = /^#[0-9a-f]{6}$/i;
const MIN_RACHA = 60;
const DIAS = ['Do', 'Lu', 'Ma', 'Mi', 'Ju', 'Vi', 'Sá'] as const;

const pad = (n: number): string => String(n).padStart(2, '0');
export const clave = (d = new Date()): Fecha => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}` as Fecha;
export const mmss = (s: number): string => { const t = Math.max(0, Math.ceil(s)); return pad(Math.floor(t / 60)) + ':' + pad(t % 60); };
export const mins = (s: number): number => Math.round(s / 60);
/** 45 min · 1 h 05 */
export const dur = (s: number): string => { const m = mins(s); return m < 60 ? m + ' min' : Math.floor(m / 60) + ' h ' + pad(m % 60); };
export { suma };

/** Suma por día desde las sesiones guardadas (+ los totales que ya traía el aparato). */
export function historial(sesiones: readonly SesionTimer[] | null | undefined, base?: HistorialDias | null): HistorialDias {
  const out: HistorialDias = {};
  for (const [f, d] of Object.entries(base ?? {})) if (Array.isArray(d) && d.length === 4) out[f as Fecha] = [...d] as VectorAreas;
  for (const s of sesiones ?? []) {
    if (!s || !Array.isArray(s.d) || s.d.length !== 4) continue;
    acumular(out[s.f] ?? (out[s.f] = vacio()), s.d);
  }
  return out;
}
const segDia = (h: HistorialDias, f: Fecha): number => suma(h[f]);

/** Racha con perdón: un solo día sin practicar no la rompe (hacen falta dos seguidos). */
export function racha(h: HistorialDias, hoy = new Date()): number {
  const d = new Date(hoy.getFullYear(), hoy.getMonth(), hoy.getDate());
  if (segDia(h, clave(d)) < MIN_RACHA) d.setDate(d.getDate() - 1);
  let n = 0, fallos = 0;
  while (fallos < 2) {
    if (segDia(h, clave(d)) >= MIN_RACHA) { n++; fallos = 0; } else fallos++;
    d.setDate(d.getDate() - 1);
  }
  return n;
}

/** Últimos `n` días, el más antiguo primero; el último es hoy. */
export const ultimosDias = (n: number, hoy = new Date()): DiaTimer[] => Array.from({ length: n }, (_, i) => {
  const d = new Date(hoy.getFullYear(), hoy.getMonth(), hoy.getDate() - (n - 1 - i));
  return { key: clave(d), label: DIAS[d.getDay()] ?? '', hoy: i === n - 1 };
});
export const lunes = (hoy = new Date()): Date => { const x = new Date(hoy.getFullYear(), hoy.getMonth(), hoy.getDate()); x.setDate(x.getDate() - ((x.getDay() + 6) % 7)); return x; };
export function segundosSemana(h: HistorialDias, hoy = new Date()): number {
  const ini = lunes(hoy); let t = 0;
  for (let i = 0; i < 7; i++) { const d = new Date(ini); d.setDate(ini.getDate() + i); t += segDia(h, clave(d)); }
  return t;
}
/** Semanas completas (lunes a domingo); la última es la actual. */
export function mapaDias(semanas = 13, hoy = new Date()): DiaMapa[] {
  const k = clave(hoy), ini = lunes(hoy); ini.setDate(ini.getDate() - 7 * (semanas - 1));
  return Array.from({ length: semanas * 7 }, (_, i) => { const d = new Date(ini); d.setDate(ini.getDate() + i); const key = clave(d); return { key, futuro: key > k }; });
}
/** 0 = nada, 1 = <10 min, 2 = <25, 3 = <45, 4 = 45 o más. */
export const nivelDia = (seg: number): NivelDia => { const m = seg / 60; return m < 1 ? 0 : m < 10 ? 1 : m < 25 ? 2 : m < 45 ? 3 : 4; };

/** El área más descuidada de los últimos 7 días, o null si hay poco que comparar (<30 min) o ninguna destaca. */
export function areaDescuidada(h: HistorialDias, hoy = new Date()): AreaId | null {
  const por = vacio();
  for (const d of ultimosDias(7, hoy)) acumular(por, h[d.key] ?? vacio());
  const total = suma(por);
  if (total < 30 * 60) return null;
  let peor = 0;
  por.forEach((n, i) => { if (n < (por[peor] ?? Infinity)) peor = i; });
  return (por[peor] ?? 0) < (total / AREA_IDS.length) * 0.5 ? (AREA_IDS[peor] ?? null) : null;
}

/** Personalización limpia: texto sin pasarse de largo y color #rrggbb; lo demás se descarta. */
export function limpiarArea(x: unknown): AreaPersonal {
  const o: AreaPersonal = {};
  if (typeof x !== 'object' || x === null || Array.isArray(x)) return o;
  const f = x as Record<string, unknown>;
  if (typeof f['label'] === 'string') { const t = f['label'].trim().slice(0, MAX_NOMBRE); if (t) o.label = t; }
  if (typeof f['hint'] === 'string') { const t = f['hint'].trim().slice(0, MAX_HINT); if (t) o.hint = t; }
  if (typeof f['color'] === 'string' && COLOR.test(f['color'])) o.color = f['color'].toLowerCase();
  return o;
}
export function limpiarAreas(x: unknown): AreasPersonales {
  const out: AreasPersonales = {};
  if (typeof x !== 'object' || x === null || Array.isArray(x)) return out;
  const f = x as Record<string, unknown>;
  for (const id of AREA_IDS) { const c = limpiarArea(f[id]); if (Object.keys(c).length) out[id] = c; }
  return out;
}
export const mezclarAreas = (over?: unknown): AreaVisual[] => {
  const o = (typeof over === 'object' && over !== null ? over : {}) as Record<string, unknown>;
  return BASE.map(a => ({ ...a, ...limpiarArea(o[a.id]) }));
};

export function planDe(bloques: readonly BloqueTimer[]): VectorAreas {
  const p = vacio();
  for (const b of bloques) { const i = AREA_IDS.indexOf(b.area); if (i >= 0) p[i as 0 | 1 | 2 | 3] += b.seg; }
  return p;
}

export function mensajeFin(pct: number, total: number, run: number): MensajeFin {
  if (total === 0) return { titulo: 'Sin minutos hoy', texto: 'No alcanzaste a practicar esta vez. Mañana lo retomas.' };
  if (pct >= 100) return { titulo: '¡Sesión completa!', texto: run >= 3 ? `Cumpliste todo y ya llevas ${run} días seguidos.` : 'Cumpliste todo lo que planeaste.' };
  if (pct >= 70) return { titulo: '¡Gran sesión!', texto: 'Casi todo hecho. Eso es constancia.' };
  return { titulo: 'Buen avance', texto: 'Cada minuto suma. Lo importante es volver mañana.' };
}

/** Un arco por área en el anillo final, del tamaño de lo practicado frente a lo planeado. */
export function arcos(hechos: readonly number[], plan: readonly number[], R = 46): ArcoAnillo[] {
  const C = 2 * Math.PI * R, GAP = 2, base = Math.max(suma(plan), suma(hechos), 1);
  let acc = 0;
  const out: ArcoAnillo[] = [];
  AREA_IDS.forEach((id, i) => {
    const hecho = hechos[i] ?? 0;
    if (hecho <= 0) return;
    const trozo = (hecho / base) * C;
    out.push({ id, len: Math.max(0, trozo - GAP), off: acc ? -acc : 0, C });
    acc += trozo;
  });
  return out;
}

/** "#plan=solfeo-5,oido-5" → minutos por área; solo áreas conocidas y de 5 en 5 hasta 120. */
export function leerPlan(hash: string): Partial<MinutosPorArea> | null {
  const m = /^#plan=([a-z0-9,-]{1,100})$/.exec(String(hash || ''));
  if (!m?.[1]) return null;
  const plan: Partial<MinutosPorArea> = {};
  for (const parte of m[1].split(',')) {
    const [id, n] = parte.split('-');
    const area = AREA_IDS.find(a => a === id);
    if (!area || !/^\d{1,3}$/.test(n ?? '')) continue;
    const min = Number(n);
    if (min > MAX_MIN || min % PASO !== 0) continue;
    plan[area] = min;
  }
  return Object.keys(plan).length ? plan : null;
}
