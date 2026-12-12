/**
 * Repetición espaciada (SM-2 simplificado): un fallo vuelve mañana; cada acierto seguido espacia más (1, 3, ~8, ~20 días…).
 * Lo acertado hoy no vuelve a salir hoy. Lógica pura.
 */
import type { EstadoRepaso, Fecha, ResultadoRepaso, SesionRepaso } from '../types';

export const FACILIDAD = { inicial: 2.5, min: 1.3, max: 2.8, premio: 0.05, castigo: 0.2 } as const;
const MAX_INTERVALO = 120;   // días: ni lo mejor sabido se pierde de vista más de 4 meses
const msDia = 86_400_000;
const dia = (f: string): number => Date.parse(f + 'T00:00:00Z') / msDia;

/** Días enteros de a a b ('AAAA-MM-DD'); positivo si b es después de a. */
export const dias = (a: string, b: string): number => Math.round(dia(b) - dia(a));
const sumar = (f: string, n: number): Fecha => new Date((dia(f) + n) * msDia).toISOString().slice(0, 10) as Fecha;

interface DiaItem { ok: boolean; n: number }

/** atraso = días desde que tocaba (0 = toca hoy, negativo = falta tiempo). */
export function calcular(sesiones: readonly SesionRepaso[] | null | undefined, hoy: string): ResultadoRepaso {
  // 1) por ítem y por día: un día cuenta como acierto solo si TODAS las respuestas de ese día fueron correctas
  const porItem = new Map<string, Map<string, DiaItem>>();
  for (const s of sesiones ?? []) {
    if (!s || typeof s.f !== 'string' || !Array.isArray(s.q)) continue;
    for (const e of s.q) {
      if (!Array.isArray(e) || typeof e[0] !== 'string') continue;
      let porDia = porItem.get(e[0]);
      if (!porDia) { porDia = new Map(); porItem.set(e[0], porDia); }
      const d = porDia.get(s.f) ?? { ok: true, n: 0 };
      d.n++; if (!e[1]) d.ok = false;
      porDia.set(s.f, d);
    }
  }
  // 2) se recorre cada ítem día por día, en orden
  const salida: ResultadoRepaso = {};
  for (const [item, mapa] of porItem) {
    let racha = 0, intervalo = 0, facilidad: number = FACILIDAD.inicial, fallos = 0, vistas = 0, ultima = '' as Fecha;
    for (const f of [...mapa.keys()].sort()) {
      const d = mapa.get(f);
      if (!d) continue;
      vistas += d.n; ultima = f as Fecha;
      if (d.ok) {
        racha++;
        intervalo = racha === 1 ? 1 : racha === 2 ? 3 : Math.min(MAX_INTERVALO, Math.round(intervalo * facilidad));
        facilidad = Math.min(FACILIDAD.max, facilidad + FACILIDAD.premio);
      } else {
        fallos++; racha = 0; intervalo = 1;
        facilidad = Math.max(FACILIDAD.min, facilidad - FACILIDAD.castigo);
      }
    }
    const vence = sumar(ultima, intervalo);
    const estado: EstadoRepaso = { vistas, fallos, racha, intervalo, facilidad: Math.round(facilidad * 100) / 100, ultima, vence, atraso: dias(vence, hoy) };
    salida[item] = estado;
  }
  return salida;
}

/** Ítems que toca repasar hoy y que alguna vez fallaste, los más atrasados primero. */
export function pendientes(res: ResultadoRepaso, { max = 8, filtro }: { max?: number; filtro?: (k: string) => boolean } = {}): Array<[string, EstadoRepaso]> {
  return Object.entries(res)
    .filter(([k, r]) => r.atraso >= 0 && r.fallos > 0 && (!filtro || filtro(k)))
    .sort((a, b) => b[1].atraso - a[1].atraso || a[1].facilidad - b[1].facilidad || a[0].localeCompare(b[0]))
    .slice(0, max);
}
