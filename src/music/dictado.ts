/**
 * Dictado melódico: suena una melodía corta, te digo la tonalidad y la tocas en el piano de la pantalla (o en el tuyo).
 * Lógica pura, sin pantalla ni sonido: componer melodías, calificar y llevar las estadísticas. La pantalla está en ui/dictado.
 *
 * Las melodías no son notas al azar: se componen con reglas de la música tonal y de las 500 candidatas se queda la que mejor puntúa:
 *  · una frase con ritmo (negras, corcheas, nota final larga) sobre una progresión de acordes que cierra en la tónica;
 *  · avanza sobre todo por grados conjuntos; tras un salto vuelve en sentido contrario y por grado;
 *  · en los tiempos fuertes cae en notas del acorde; las notas largas, también;
 *  · un solo punto culminante, en la parte media o final de la frase;
 *  · llega a la tónica por la sensible o la supertónica (o desde la dominante), como una cadencia;
 *  · en menor, la sensible sube (menor armónica) cuando resuelve a la tónica.
 */
import type {
  AcordeDictado, Calificacion, EstadDictado, IntentoDictado, MelodiaDictado, ModoDictado, ModoElegido, NivelDictado, NotaDictado, PasoAudio, RegistroTipo, TipoDebil, TipoNota, VentanaTeclado
} from '../types';

const PRIMERO: NivelDictado = { id: 1, nombre: '3 notas', min: 3, max: 3 };
export const NIVELES: readonly NivelDictado[] = [
  PRIMERO,
  { id: 2, nombre: '4 notas', min: 4, max: 4 },
  { id: 3, nombre: '5 notas', min: 5, max: 5 },
  { id: 4, nombre: '6+ notas', min: 6, max: 8 }
];
export const POR_TANDA = 5;
/** De las últimas 10 melodías de un nivel, cuántas perfectas hacen falta para proponer el siguiente. */
const ULT = 10, PARA_SUBIR = 8;
/** Salto máximo entre dos notas seguidas, en grados de la escala, según el nivel. */
const SALTO = [2, 3, 4, 5] as const;
const ESCALA: Record<ModoDictado, readonly number[]> = { M: [0, 2, 4, 5, 7, 9, 11], m: [0, 2, 3, 5, 7, 8, 10] };
const LETRAS = ['Do', 'Re', 'Mi', 'Fa', 'Sol', 'La', 'Si'] as const;
const PC_LETRA = [0, 2, 4, 5, 7, 9, 11] as const;
const SIMBOLO: Record<string, string> = { '-2': '♭♭', '-1': '♭', '0': '', '1': '♯', '2': '×' };
const SOSTENIDOS = ['Do', 'Do♯', 'Re', 'Re♯', 'Mi', 'Fa', 'Fa♯', 'Sol', 'Sol♯', 'La', 'La♯', 'Si'] as const;
const BEMOLES = ['Do', 'Re♭', 'Re', 'Mi♭', 'Mi', 'Fa', 'Sol♭', 'Sol', 'La♭', 'La', 'Si♭', 'Si'] as const;
/** Las 12 tonalidades de cada modo, escritas como se usan: letra (0 = Do), clase de nota (0 = Do) y nombre. */
const TONICAS: Record<ModoDictado, ReadonlyArray<readonly [letra: number, pc: number]>> = {
  M: [[0, 0], [1, 1], [1, 2], [2, 3], [2, 4], [3, 5], [3, 6], [4, 7], [5, 8], [5, 9], [6, 10], [6, 11]],
  m: [[0, 0], [0, 1], [1, 2], [2, 3], [2, 4], [3, 5], [3, 6], [4, 7], [4, 8], [5, 9], [6, 10], [6, 11]]
};
/** Tonalidades que se escriben con bemoles. */
const CON_BEMOLES: Record<ModoDictado, readonly number[]> = { M: [5, 10, 3, 8, 1], m: [2, 7, 0, 5, 10, 3] };
/**
 * Progresiones por número de acordes (uno cada 2 pulsos); el número es el grado de la raíz (0 = I … 4 = V). Todas cierran en la tónica.
 */
const PROGRESIONES: Record<ModoDictado, Record<number, readonly (readonly number[])[]>> = {
  M: {
    2: [[4, 0], [3, 0], [0, 0]],
    3: [[0, 4, 0], [0, 3, 0], [3, 4, 0], [1, 4, 0], [5, 4, 0]],
    4: [[0, 3, 4, 0], [0, 5, 4, 0], [0, 4, 3, 0], [0, 5, 3, 0], [5, 3, 4, 0], [0, 1, 4, 0]]
  },
  m: {
    2: [[4, 0], [3, 0], [6, 0]],
    3: [[0, 4, 0], [0, 3, 0], [3, 4, 0], [5, 4, 0]],
    4: [[0, 3, 4, 0], [0, 5, 4, 0], [0, 6, 3, 0], [0, 5, 3, 0]]
  }
};
const UNIDADES: readonly (readonly number[])[] = [[1], [0.5, 0.5], [1.5, 0.5], [2]];

const en = (l: readonly number[], i: number): number => l[i] ?? 0;
const mod = (a: number, b: number): number => ((a % b) + b) % b;
const suma = (l: readonly number[]): number => l.reduce((s, x) => s + x, 0);
const elegir = <T>(l: readonly T[], rng: () => number, def: T): T => l[Math.floor(rng() * l.length)] ?? def;
export const nivelDe = (id: number): NivelDictado => NIVELES.find(n => n.id === id) ?? PRIMERO;
const esMapa = (v: unknown): v is Record<string, unknown> => typeof v === 'object' && v !== null && !Array.isArray(v);
const entero = (v: unknown): number => (typeof v === 'number' && Number.isInteger(v) && v >= 0 && v < 1_000_000 ? v : 0);

// --- notas, escala y nombres ---
/** Semitonos sobre la tónica de la nota `p` de la escala (0 = tónica, 7 = tónica una octava arriba, −1 = grado VII debajo). */
const semis = (modo: ModoDictado, p: number): number => 12 * Math.floor(p / 7) + en(ESCALA[modo], mod(p, 7));
function nombreDe(letra: number, pc: number): string {
  const alt = mod(pc - en(PC_LETRA, mod(letra, 7)) + 6, 12) - 6;
  return (LETRAS[mod(letra, 7)] ?? '') + (SIMBOLO[String(alt)] ?? '');
}
const bemoles = (m: Pick<MelodiaDictado, 'modo' | 'tonica'>): boolean => CON_BEMOLES[m.modo].includes(m.tonica % 12);
/** Nombre de cualquier nota del teclado según la tonalidad: las de la escala con su grafía correcta, el resto con sostenidos o bemoles según la armadura. */
export function nombreNota(m: Pick<MelodiaDictado, 'modo' | 'tonica'>, midi: number): string {
  const pc = mod(midi, 12), tono = TONICAS[m.modo].find(([, p]) => p === m.tonica % 12);
  if (tono) {
    for (let p = 0; p < 7; p++) if (mod(m.tonica + semis(m.modo, p), 12) === pc) return nombreDe(tono[0] + p, pc);
    if (m.modo === 'm' && mod(m.tonica - 1, 12) === pc) return nombreDe(tono[0] + 6, pc);   // la sensible de la menor armónica
  }
  return (bemoles(m) ? BEMOLES : SOSTENIDOS)[pc] ?? '';
}
export const octavaDe = (midi: number): number => Math.floor(midi / 12) - 1;
export const nombreCompleto = (m: Pick<MelodiaDictado, 'modo' | 'tonica'>, midi: number): string => nombreNota(m, midi) + octavaDe(midi);
const esNegra = (midi: number): boolean => [1, 3, 6, 8, 10].includes(mod(midi, 12));
export const esTeclaNegra = esNegra;
/** Los 25 teclas (dos octavas, de Do a Do) que se muestran: empiezan en el Do de la octava donde está la nota más grave. */
export function ventana(m: MelodiaDictado): VentanaTeclado {
  const grave = Math.min(...m.notas.map(n => n.midi)), inicio = grave - mod(grave, 12);
  return { inicio, fin: inicio + 24 };
}

// --- componer ---
/** Duraciones (en pulsos): corcheas por parejas, negras, la blanca; y una última nota larga. */
function ritmo(n: number, rng: () => number): number[] {
  const totales = n <= 3 ? [4] : n === 4 ? [4, 6] : n === 5 ? [6] : n <= 6 ? [6, 8] : [8];
  for (let intento = 0; intento < 400; intento++) {
    const total = elegir(totales, rng, 4), ultima = elegir([2, 3, 4], rng, 2), resto = total - ultima;
    if (resto < 1) continue;
    const d: number[] = [];
    while (suma(d) < resto) {
      const u = elegir(UNIDADES, rng, [1]);
      if (suma(d) + suma(u) > resto || d.length + u.length > n - 1) break;
      d.push(...u);
    }
    if (suma(d) === resto && d.length === n - 1) return [...d, ultima];
  }
  return [...Array.from({ length: n - 1 }, () => 1), 2];
}
function inicios(d: readonly number[]): number[] { let t = 0; return d.map(x => { const s = t; t += x; return s; }); }

interface Candidata { p: number[] }
function caminar(n: number, salto: number, rng: () => number): Candidata | null {
  const p = [elegir([0, 2, 4, 4, 0, 2], rng, 0)];
  while (p.length < n - 1) {
    const prev = en(p, p.length - 1), antes = p.length > 1 ? en(p, p.length - 2) : prev, fueSalto = Math.abs(prev - antes) >= 3;
    let mag: number, dir = rng() < 0.5 ? -1 : 1;
    if (fueSalto) { mag = rng() < 0.7 ? 1 : 2; dir = prev > antes ? -1 : 1; if (rng() < 0.12) dir = -dir; }   // tras un salto, se vuelve por grado
    else {
      const r = rng(), pesos: Array<[number, number]> = [[0, n >= 6 ? 0.04 : 0], [1, 0.46], [2, 0.28], [3, 0.12], [4, salto >= 4 ? 0.08 : 0], [5, salto >= 5 ? 0.04 : 0]];
      const tot = pesos.reduce((s, [, w]) => s + w, 0); let acc = 0; mag = 1;
      for (const [m, w] of pesos) { acc += w / tot; if (r <= acc) { mag = m; break; } }
    }
    mag = Math.min(mag, salto);
    let q = prev + dir * mag;
    if (q < -3 || q > 9) q = prev - dir * mag;
    if (q < -3 || q > 9) return null;
    p.push(q);
  }
  const prev = en(p, p.length - 1), cierre = [0, 7, -7].filter(t => Math.abs(t - prev) <= salto && t >= -3 && t <= 9);
  if (!cierre.length) return null;
  p.push(cierre.reduce((a, b) => (Math.abs(a - prev) <= Math.abs(b - prev) ? a : b)));   // cierra en la tónica más cercana
  return { p };
}
/** Notas de la escala que tienen sensible alta (menor armónica): el VII que sube a la tónica. */
function subidas(modo: ModoDictado, p: readonly number[]): boolean[] {
  return p.map((x, i) => modo === 'm' && mod(x, 7) === 6 && p[i + 1] === x + 1);
}
const midisRel = (modo: ModoDictado, p: readonly number[]): number[] => { const a = subidas(modo, p); return p.map((x, i) => semis(modo, x) + (a[i] ? 1 : 0)); };
const esDelAcorde = (x: number, raiz: number): boolean => { const g = mod(x, 7); return g === raiz || g === mod(raiz + 2, 7) || g === mod(raiz + 4, 7); };

/** Puntúa una candidata: −Infinity si rompe una regla dura; si no, cuanto más alto, más cantable. */
function puntuar(c: Candidata, modo: ModoDictado, d: readonly number[], prog: readonly number[], salto: number): number {
  const p = c.p, n = p.length, s = midisRel(modo, p), ini = inicios(d);
  const max = Math.max(...s), min = Math.min(...s), span = max - min;
  if (span > 12 || span < (n === 3 ? 2 : 5)) return -Infinity;
  if (s.filter(x => x === max).length !== 1) return -Infinity;               // un solo punto culminante
  const cima = s.indexOf(max);
  if (cima === n - 1 || (n >= 4 && cima === 0)) return -Infinity;
  let repetidas = 0;
  for (let i = 1; i < n; i++) {
    const df = Math.abs(en(s, i) - en(s, i - 1)), dp = Math.abs(en(p, i) - en(p, i - 1));
    if (df === 6 || df >= 10 || dp > salto) return -Infinity;                 // sin tritonos ni séptimas, y respetando el nivel
    if (dp === 1 && df === 3) return -Infinity;                               // sin segunda aumentada
    if (df === 0) repetidas++;
  }
  if (repetidas > (n >= 6 ? 1 : 0)) return -Infinity;
  const dirs: number[] = []; for (let i = 1; i < n; i++) dirs.push(Math.sign(en(p, i) - en(p, i - 1)));
  const cambios = dirs.filter((x, i) => i > 0 && x !== 0 && en(dirs, i - 1) !== 0 && x !== en(dirs, i - 1)).length;
  if (n >= 5 && cambios === 0 && p[0] !== 4) return -Infinity;               // ni una escala sin más
  let pt = 0;
  for (let i = 1; i < n; i++) {
    const dp = Math.abs(en(p, i) - en(p, i - 1)), dir = Math.sign(en(p, i) - en(p, i - 1));
    pt += dp === 1 ? 2.5 : dp === 2 ? 1.2 : dp === 3 ? -0.5 : dp === 0 ? -0.5 : -1.5;
    if (dp >= 3) {                                                           // tras un salto: grado en sentido contrario
      const sig = i + 1 < n ? en(p, i + 1) - en(p, i) : null;
      pt += sig !== null && Math.abs(sig) === 1 && Math.sign(sig) === -dir ? 2 : sig === null ? 0 : -3;
      if (i >= 2 && Math.abs(en(p, i - 1) - en(p, i - 2)) >= 3 && Math.sign(en(p, i - 1) - en(p, i - 2)) === dir) pt -= 4;   // dos saltos en el mismo sentido
    }
  }
  for (let i = 0; i < n; i++) {
    const t = en(ini, i), dur = en(d, i), acorde = en(prog, Math.min(prog.length - 1, Math.floor(t / 2))), delAcorde = esDelAcorde(en(p, i), acorde);
    if (Number.isInteger(t)) pt += (t % 2 === 0 ? 2 : 1) * 1.5 * (delAcorde ? 1 : -1);        // tiempos fuertes sobre notas del acorde
    else pt += (i > 0 && i < n - 1 && Math.abs(en(p, i) - en(p, i - 1)) === 1 && Math.abs(en(p, i + 1) - en(p, i)) === 1) ? 1 : (delAcorde ? 0 : -2);   // las de paso, por grado
    if (dur >= 2 && i < n - 1) pt += delAcorde ? 2 : -4;                                       // las notas largas, del acorde
  }
  if (esDelAcorde(en(p, 0), en(prog, 0))) pt += 2; else pt -= 3;
  const prev = en(p, n - 2), fin = en(p, n - 1), aprox = fin - prev;                         // cómo se llega a la tónica
  pt += Math.abs(aprox) === 1 ? 4 : Math.abs(aprox) === 4 ? 2.5 : Math.abs(aprox) === 2 ? 1.5 : -1;
  const pos = n > 1 ? cima / (n - 1) : 0.5;
  pt += pos >= 0.35 && pos <= 0.8 ? 3 : 0;                                                   // el punto culminante, hacia el medio o final
  pt += cambios >= 1 && cambios <= Math.ceil(n / 2) ? 2 : -(cambios - Math.ceil(n / 2)) * 0.8;
  if (n >= 5) {                                                                              // un motivo que vuelve (secuencia)
    const iv = p.slice(1).map((x, i) => x - en(p, i));
    for (let i = 0; i + 1 < iv.length; i++) for (let j = i + 2; j + 1 < iv.length; j++)
      if (en(iv, i) === en(iv, j) && en(iv, i + 1) === en(iv, j + 1) && en(d, i) === en(d, j)) { pt += 3; i = iv.length; break; }
  }
  pt += span >= 6 && span <= 12 ? 1 : 0;
  return pt;
}

function acordesDe(modo: ModoDictado, prog: readonly number[], tonica: number): AcordeDictado[] {
  return prog.map((r, i) => {
    const raiz = r >= 4 ? r - 7 : r, tercera = modo === 'm' && r === 4 ? 1 : 0;           // la V de la menor lleva su tercera subida
    return { midis: [tonica - 12 + semis(modo, raiz), tonica - 12 + semis(modo, raiz + 2) + tercera, tonica - 12 + semis(modo, raiz + 4)], en: i * 2, dur: 2 };
  });
}

/** Compone una melodía del nivel dado, en una tonalidad al azar del modo dado. */
export function generar(nivel: number, modo: ModoDictado, rng: () => number = Math.random): MelodiaDictado {
  const N = nivelDe(nivel), salto = SALTO[N.id - 1] ?? 2, n = N.min + Math.floor(rng() * (N.max - N.min + 1));
  const d = ritmo(n, rng), total = suma(d), prog = elegir(PROGRESIONES[modo][total / 2] ?? [[0, 0]], rng, [0, 0]);
  const buenas: Array<{ pt: number; c: Candidata }> = [];
  for (let i = 0; i < 500; i++) {
    const c = caminar(n, salto, rng); if (!c) continue;
    const pt = puntuar(c, modo, d, prog, salto);
    if (pt > -Infinity) buenas.push({ pt, c });
  }
  buenas.sort((a, b) => b.pt - a.pt);
  const c: Candidata = buenas.length ? (buenas[Math.floor(rng() * Math.min(3, buenas.length))]?.c ?? { p: [0] }) : { p: Array.from({ length: n }, (_, k) => Math.max(0, n - 1 - k)) };
  const rel = midisRel(modo, c.p), media = rel.reduce((s, x) => s + x, 0) / rel.length;
  const [letra, pc] = elegir(TONICAS[modo], rng, [0, 0] as const);
  let tonica = pc + 12 * 4;                                                                   // la tónica en la octava que centra la melodía cerca de Sol4
  while (tonica + media > 73) tonica -= 12;
  while (tonica + media < 61) tonica += 12;
  const ini = inicios(d), notas: NotaDictado[] = rel.map((x, i) => ({ midi: tonica + x, en: en(ini, i), dur: en(d, i) }));
  const nombres = c.p.map((x, i) => nombreDe(letra + x, mod(tonica + en(rel, i), 12)));
  const tono = nombreDe(letra, pc) + (modo === 'M' ? ' mayor' : ' menor');
  return { modo, tonica, tono, bpm: 64 + Math.floor(rng() * 25), notas, acordes: acordesDe(modo, prog, tonica), nombres };
}
export const elegirModo = (m: ModoElegido, rng: () => number = Math.random): ModoDictado => (m === 'ambos' ? (rng() < 0.5 ? 'M' : 'm') : m);

// --- sonido (solo los datos; quien toca es la pantalla) ---
export const midis = (m: MelodiaDictado): number[] => m.notas.map(n => n.midi);
const ms = (m: MelodiaDictado, pulsos: number): number => Math.round(pulsos * 60000 / m.bpm);
const seg = (m: MelodiaDictado, pulsos: number): number => pulsos * 60 / m.bpm;
export function pasos(m: MelodiaDictado, notas: readonly number[] = midis(m)): PasoAudio[] {
  return m.notas.slice(0, notas.length).map((n, i) => ({ midis: [en(notas, i)], en: ms(m, n.en), dur: Math.max(0.3, seg(m, n.dur) * 0.97), vel: 0.85 }));
}
/** La melodía con una armonía suave debajo: así se oye cómo se sostiene. */
export const pasosConAcordes = (m: MelodiaDictado): PasoAudio[] =>
  [...m.acordes.map(a => ({ midis: a.midis, en: ms(m, a.en), dur: seg(m, a.dur) * 1.05, vel: 0.4 })), ...pasos(m)].sort((a, b) => (a.en ?? 0) - (b.en ?? 0));
export const pasoTonica = (m: MelodiaDictado): PasoAudio[] => [{ midis: [m.tonica], en: 0, dur: 1.8, vel: 0.85 }];

// --- calificar ---
export function calificar(correcta: readonly number[], dada: readonly number[]): Calificacion {
  const ok = correcta.map((x, i) => dada[i] === x), octava = correcta.map((x, i) => dada[i] !== undefined && dada[i] !== x && mod(en(dada, i), 12) === mod(x, 12));
  const aciertos = ok.filter(Boolean).length;
  return { ok, octava, aciertos, perfecta: aciertos === correcta.length && dada.length === correcta.length };
}
/** Cómo se llega a cada nota: la primera, repetida, por paso (1–2 semitonos), tercera (3–4) o salto (5 o más). */
export function tiposDe(correcta: readonly number[]): TipoNota[] {
  return correcta.map((x, i) => { if (!i) return 'ini'; const d = Math.abs(x - en(correcta, i - 1)); return d === 0 ? 'rep' : d <= 2 ? 'paso' : d <= 4 ? 'ter' : 'sal'; });
}

// --- estadísticas ---
const TEXTO_TIPO: Record<TipoNota, string> = { ini: 'La primera nota', rep: 'Notas repetidas', paso: 'Pasos a la nota vecina', ter: 'Saltos de tercera', sal: 'Saltos de cuarta o más' };
export const TIPOS = Object.keys(TEXTO_TIPO) as TipoNota[];
export const textoTipo = (t: TipoNota): string => TEXTO_TIPO[t];
export const vacias = (): EstadDictado => ({ v: 1, pref: { nivel: 1, modo: 'M' }, niv: {}, tipos: {} });

export function registrar(est: EstadDictado, r: IntentoDictado): EstadDictado {
  const cal = calificar(r.correcta, r.dada), k = String(r.nivel), prev = est.niv[k] ?? { n: 0, a: 0, ult: [] };
  const niv = { ...est.niv, [k]: { n: prev.n + 1, a: prev.a + (cal.perfecta ? 1 : 0), ult: [...prev.ult, cal.perfecta ? 1 : 0].slice(-ULT) as Array<0 | 1> } };
  const tipos: Record<string, RegistroTipo> = { ...est.tipos };
  tiposDe(r.correcta).forEach((t, i) => { const x = tipos[t] ?? { v: 0, a: 0 }; tipos[t] = { v: x.v + 1, a: x.a + (cal.ok[i] ? 1 : 0) }; });
  return { ...est, niv, tipos };
}
/** Fracción de melodías perfectas del nivel (null si aún no hay ninguna). */
export function precision(est: EstadDictado, nivel: number): number | null {
  const r = est.niv[String(nivel)];
  return r && r.n ? r.a / r.n : null;
}
/** El nivel siguiente, si en las últimas 10 melodías de este nivel hiciste al menos 8 perfectas. */
export function sugerirNivel(est: EstadDictado, nivel: number): number | null {
  const r = est.niv[String(nivel)];
  if (!r || r.ult.length < ULT || nivel >= NIVELES.length) return null;
  return r.ult.reduce<number>((s, x) => s + x, 0) >= PARA_SUBIR ? nivel + 1 : null;
}
/** Lo que más fallas (con al menos 6 notas y menos del 80 % bien), de peor a menos malo. */
export function debiles(est: EstadDictado, max = 3): TipoDebil[] {
  return TIPOS.flatMap(t => { const r = est.tipos[t]; return r && r.v >= 6 && r.a / r.v < 0.8 ? [{ tipo: t, texto: TEXTO_TIPO[t], acierto: r.a / r.v, intentos: r.v }] : []; })
    .sort((a, b) => a.acierto - b.acierto).slice(0, max);
}

/** Lo guardado puede venir dañado o de otra versión: se queda solo con lo que tiene la forma esperada. */
export function limpiar(x: unknown): EstadDictado {
  const e = vacias();
  if (!esMapa(x)) return e;
  const p = x['pref'];
  if (esMapa(p)) {
    if (NIVELES.some(n => n.id === p['nivel'])) e.pref.nivel = p['nivel'] as number;
    if (p['modo'] === 'M' || p['modo'] === 'm' || p['modo'] === 'ambos') e.pref.modo = p['modo'];
  }
  if (esMapa(x['niv'])) {
    for (const [k, r] of Object.entries(x['niv'])) {
      if (!NIVELES.some(n => String(n.id) === k) || !esMapa(r)) continue;
      const n = entero(r['n']), ult = (Array.isArray(r['ult']) ? r['ult'] : []).filter((v): v is 0 | 1 => v === 0 || v === 1).slice(-ULT);
      e.niv[k] = { n, a: Math.min(n, entero(r['a'])), ult };
    }
  }
  if (esMapa(x['tipos'])) {
    for (const [k, r] of Object.entries(x['tipos'])) {
      if (!(TIPOS as string[]).includes(k) || !esMapa(r)) continue;
      const v = entero(r['v']);
      e.tipos[k] = { v, a: Math.min(v, entero(r['a'])) };
    }
  }
  return e;
}
