/**
 * Lógica pura de Practicar (sin DOM): notas, claves, niveles, generador de preguntas, dibujo del pentagrama
 * (texto SVG) y cálculo de estadísticas. Viene del código anterior en JavaScript; no se portó lo que ya no existe
 * (dibujo del teclado y del acorde, que solo usaban las lecciones y los retos de acordes).
 * Fuente musical: "Atril Notas", subconjunto de Bravura (SIL OFL 1.1, Steinberg). Ver vendor/OFL-Bravura.txt.
 */
import type {
  BotonesRespuesta, CeldaCalor, Calidad, Clave, ClaveId, DatoOido, DiaSemana, Estadisticas, FilaCalor, Letra, NivelBasico, NivelIds,
  NivelPos, NivelTon, Nota, PasoAudio, Pregunta, PuntoDebil, PuntoLento, RespuestaDada, SesionPractica, TemaId, Temas
} from '../types';

export const LETRAS: readonly Letra[] = ['C', 'D', 'E', 'F', 'G', 'A', 'B'];
export const PC: Record<Letra, number> = { C: 0, D: 2, E: 4, F: 5, G: 7, A: 9, B: 11 };
const ALT: Record<string, string> = { '-1': 'b', '0': '', '1': '#' };
const BONITO: Record<string, string> = { '-1': '♭', '0': '', '1': '♯' };
const letraEn = (i: number): Letra => LETRAS[((i % 7) + 7) % 7] ?? 'C';

// --- notas ---
export const nota = (l: Letra, a: number, o: number): Nota => ({ l, a, o });
export const indice = (n: Nota): number => n.o * 7 + LETRAS.indexOf(n.l);   // posición diatónica absoluta
export const deIndice = (d: number, a = 0): Nota => nota(letraEn(d), a, Math.floor(d / 7));
export const midi = (n: Nota): number => 12 * (n.o + 1) + PC[n.l] + n.a;
export const nombre = (n: Nota, conOctava = true): string => n.l + (ALT[String(n.a)] ?? '') + (conOctava ? n.o : '');
export const bonito = (n: { l: string; a: number }): string => n.l + (BONITO[String(n.a)] ?? '');

// --- claves (solo sol y fa: las del piano); base = nota de la línea inferior; linea = posición (0 = línea inferior) donde "se apoya" el símbolo ---
export const CLAVES: Record<ClaveId, Clave> = {
  sol: { nombre: 'Clave de sol', base: indice(nota('E', 0, 4)), glifo: '\uE050', linea: 2 },
  fa: { nombre: 'Clave de fa', base: indice(nota('G', 0, 2)), glifo: '\uE062', linea: 6 }
};
export const posicion = (clave: ClaveId, n: Nota): number => indice(n) - CLAVES[clave].base;
export const notaEnPos = (clave: ClaveId, pos: number, a = 0): Nota => deIndice(CLAVES[clave].base + pos, a);

// --- temas y niveles ---
const rango = (a: number, b: number): number[] => Array.from({ length: b - a + 1 }, (_, i) => a + i);
// Clave de sol: ya la dominas en la academia, así que aquí solo se trabajan las líneas adicionales (arriba y abajo).
const LINEAS_3 = [...rango(-6, -1), ...rango(9, 14)], TODO = rango(-6, 14);
export const NIVELES_SOL: NivelPos[] = [
  { id: 1, nombre: 'Líneas adicionales (arriba y abajo)', pos: LINEAS_3 }
];
// Clave de fa: la que más se trabaja. Se empieza por lo básico y se llega a las líneas adicionales y a todo el registro.
export const NIVELES_FA: NivelPos[] = [
  { id: 1, nombre: 'Líneas', pos: [0, 2, 4, 6, 8] },
  { id: 2, nombre: 'Espacios', pos: [1, 3, 5, 7] },
  { id: 3, nombre: 'Pentagrama completo', pos: rango(0, 8) },
  { id: 4, nombre: 'Líneas adicionales (hasta tres)', pos: LINEAS_3 },
  { id: 5, nombre: 'Todo el registro', pos: TODO }
];
// --- oído: intervalos y acordes (semitonos desde la nota más grave) ---
export const INTERVALOS: DatoOido[] = [
  { id: '2m', n: 1, nombre: '2ª menor' }, { id: '2M', n: 2, nombre: '2ª mayor' }, { id: '3m', n: 3, nombre: '3ª menor' }, { id: '3M', n: 4, nombre: '3ª mayor' },
  { id: '4J', n: 5, nombre: '4ª justa' }, { id: 'TT', n: 6, nombre: 'Tritono' }, { id: '5J', n: 7, nombre: '5ª justa' }, { id: '6m', n: 8, nombre: '6ª menor' },
  { id: '6M', n: 9, nombre: '6ª mayor' }, { id: '7m', n: 10, nombre: '7ª menor' }, { id: '7M', n: 11, nombre: '7ª mayor' }, { id: '8J', n: 12, nombre: 'Octava' }
];
export const ACORDES: DatoOido[] = [
  { id: 'mayor', nombre: 'Mayor', pasos: [0, 4, 7] }, { id: 'menor', nombre: 'Menor', pasos: [0, 3, 7] },
  { id: 'dim', nombre: 'Disminuido', pasos: [0, 3, 6] }, { id: 'aum', nombre: 'Aumentado', pasos: [0, 4, 8] },
  { id: 'maj7', nombre: 'Mayor 7ª', pasos: [0, 4, 7, 11] }, { id: 'dom7', nombre: 'Dominante 7ª', pasos: [0, 4, 7, 10] },
  { id: 'm7', nombre: 'Menor 7ª', pasos: [0, 3, 7, 10] }, { id: 'm7b5', nombre: 'Semidisminuido', pasos: [0, 3, 6, 10] }
];
// Niveles de intervalos, de menos a más: primero solo los 5 que mejor se distinguen (y que más se oyen en canciones), después las segundas y al final todos.
const NIVELES_INTERVALOS: NivelIds[] = [
  { id: 1, nombre: 'Fácil: 5 intervalos', ids: ['3m', '3M', '4J', '5J', '8J'] },
  { id: 2, nombre: 'Medio: 7 (con las segundas)', ids: ['2m', '2M', '3m', '3M', '4J', '5J', '8J'] },
  { id: 3, nombre: 'Todos (12)', ids: INTERVALOS.map(i => i.id) }
];
const NIVELES_ACORDES: NivelIds[] = [
  { id: 1, nombre: 'Mayor y menor', ids: ['mayor', 'menor'] },
  { id: 2, nombre: '+ disminuido y aumentado', ids: ['mayor', 'menor', 'dim', 'aum'] },
  { id: 3, nombre: 'Séptimas', ids: ['maj7', 'dom7', 'm7', 'm7b5'] },
  { id: 4, nombre: 'Todos', ids: ACORDES.map(a => a.id) }
];
// --- oído: progresiones (acordes de tres notas sobre un tono al azar; se reconocen por su sonido, no por las notas) ---
// Cada símbolo: raíz en semitonos desde la tónica, y las notas del acorde. Los ids van en ASCII (b = bemol) porque se guardan en el progreso.
interface AcordeOido { raiz: number; pasos: number[]; r: string }
const ACORDE_OIDO: Record<string, AcordeOido> = {
  I: { raiz: 0, pasos: [0, 4, 7], r: 'I' }, ii: { raiz: 2, pasos: [2, 5, 9], r: 'ii' }, iii: { raiz: 4, pasos: [4, 7, 11], r: 'iii' }, IV: { raiz: 5, pasos: [5, 9, 12], r: 'IV' },
  V: { raiz: 7, pasos: [7, 11, 14], r: 'V' }, vi: { raiz: 9, pasos: [9, 12, 16], r: 'vi' }, bVII: { raiz: 10, pasos: [10, 14, 17], r: '♭VII' }, iv: { raiz: 5, pasos: [5, 8, 12], r: 'iv' },
  i: { raiz: 0, pasos: [0, 3, 7], r: 'i' }, bIII: { raiz: 3, pasos: [3, 7, 10], r: '♭III' }, bVI: { raiz: 8, pasos: [8, 12, 15], r: '♭VI' }
};
const acordeOido = (tk: string): AcordeOido => { const a = ACORDE_OIDO[tk]; if (!a) throw new Error('Acorde desconocido: ' + tk); return a; };
const progOido = (id: string, menor = false): DatoOido => ({ id, nombre: id.split('-').map(t => acordeOido(t).r).join(' – '), menor });
export const PROGRESIONES_OIDO: DatoOido[] = [
  progOido('I-IV-V-I'), progOido('I-V-vi-IV'), progOido('I-vi-IV-V'), progOido('vi-IV-I-V'),
  progOido('I-vi-ii-V'), progOido('ii-V-I'), progOido('I-IV-vi-V'),
  progOido('I-bVII-IV-I'), progOido('I-iv-I'), progOido('i-bVII-bVI-V', true), progOido('i-bVI-bIII-bVII', true)
];
const NIVELES_PROG: NivelIds[] = [
  { id: 1, nombre: 'Las 4 más comunes', ids: ['I-IV-V-I', 'I-V-vi-IV', 'I-vi-IV-V', 'vi-IV-I-V'] },
  { id: 2, nombre: '+ ii-V-I y vueltas', ids: ['I-IV-V-I', 'I-V-vi-IV', 'I-vi-IV-V', 'vi-IV-I-V', 'I-vi-ii-V', 'ii-V-I', 'I-IV-vi-V'] },
  { id: 3, nombre: '+ prestados y menores', ids: PROGRESIONES_OIDO.map(p => p.id) }
];
// --- armaduras y escalas escritas ---
// La armadura se cuenta en quintas: f > 0 son sostenidos y f < 0 bemoles (0 = C mayor / A menor). En la "línea de quintas"
// F C G D A E B, la tónica mayor está en la posición f y la menor relativa 3 quintas más arriba. Se llega hasta 6 alteraciones:
// la 7ª (C♯ / C♭) casi no se usa y su posición en clave de fa no está verificada.
const QUINTAS: readonly Letra[] = ['F', 'C', 'G', 'D', 'A', 'E', 'B'];
const ORDEN_SOST = QUINTAS, ORDEN_BEM: readonly Letra[] = ['B', 'E', 'A', 'D', 'G', 'C', 'F'];
export const tonica = (f: number, modo: Calidad): Nota => { const p = f + (modo === 'm' ? 3 : 0); return nota(QUINTAS[(((p + 1) % 7) + 7) % 7] ?? 'C', Math.floor((p + 1) / 7), 0); };
export const nombreTon = (f: number, modo: Calidad, lindo = false): string => { const t = tonica(f, modo); return (lindo ? bonito(t) : t.l + (ALT[String(t.a)] ?? '')) + (modo === 'm' ? 'm' : ''); };
export const nombreLargo = (f: number, modo: Calidad): string => bonito(tonica(f, modo)) + (modo === 'm' ? ' menor' : ' mayor');
export const altEnArmadura = (f: number, letra: Letra): number => (f > 0 && ORDEN_SOST.slice(0, f).includes(letra) ? 1 : f < 0 && ORDEN_BEM.slice(0, -f).includes(letra) ? -1 : 0);
export const gradoDeEscala = (f: number, modo: Calidad, grado: number): Nota => { const l = letraEn(LETRAS.indexOf(tonica(f, modo).l) + grado - 1); return nota(l, altEnArmadura(f, l), 0); };
export const textoAlt = (f: number): string => (f === 0 ? '0' : Math.abs(f) + (f > 0 ? '♯' : '♭'));
export const letrasAlt = (f: number): string => (f === 0 ? 'sin alteraciones' : (f > 0 ? ORDEN_SOST.slice(0, f) : ORDEN_BEM.slice(0, -f)).map(l => l + (f > 0 ? '♯' : '♭')).join(' '));
export const NIVELES_TONALIDAD: NivelTon[] = [
  { id: 1, nombre: 'Mayores hasta 2', modo: 'M', max: 2 },
  { id: 2, nombre: 'Mayores hasta 4', modo: 'M', max: 4 },
  { id: 3, nombre: 'Mayores hasta 6', modo: 'M', max: 6 },
  { id: 4, nombre: 'Menores hasta 4', modo: 'm', max: 4 },
  { id: 5, nombre: 'Menores hasta 6', modo: 'm', max: 6 }
];
const GRADOS = [2, 3, 4, 5, 6, 7];
// Posición (0 = línea inferior) de cada sostenido / bemol en la armadura, en el orden en que se escriben.
export const POS_ARMADURA: Record<ClaveId, { s: number[]; b: number[] }> = {
  sol: { s: [8, 5, 9, 6, 3, 7], b: [4, 7, 3, 6, 2, 5] },
  fa: { s: [6, 3, 7, 4, 1, 5], b: [2, 5, 1, 4, 0, 3] }
};
// Cómo se muestra un ejercicio en "Para repasar" y en los fallos.
export function rotulo(item: string): string {
  const i = item.indexOf(':');
  if (i < 0) return item;
  const pre = item.slice(0, i), r = item.slice(i + 1), bello = (x: string): string => x.replace(/^([A-G])#/, '$1♯').replace(/^([A-G])b/, '$1♭');
  if (pre === 'as' || pre === 'af') return 'Armadura ' + bello(r);
  if (pre === 'an') return 'Alteraciones de ' + bello(r);
  if (pre === 'eg') { const [t = '', g = ''] = r.split('.'); return bello(t) + ' · grado ' + g; }
  return r;
}

const SOST = ['C', 'C#', 'D', 'D#', 'E', 'F', 'F#', 'G', 'G#', 'A', 'A#', 'B'];
const sost = (m: number): string => SOST[((m % 12) + 12) % 12] ?? 'C';
export const nombreMidi = (m: number): string => sost(m) + (Math.floor(m / 12) - 1);

export const TEMAS: Temas = {
  sol: { grupo: 'Pentagrama', nombre: 'Clave de sol', tipo: 'pentagrama', niveles: NIVELES_SOL },
  fa: { grupo: 'Pentagrama', nombre: 'Clave de fa', tipo: 'pentagrama', niveles: NIVELES_FA },
  'int-asc': { grupo: 'Oído', nombre: 'Intervalos que suben', tipo: 'oido', modo: 'asc', prefijo: 'ia', niveles: NIVELES_INTERVALOS, datos: INTERVALOS },
  'int-desc': { grupo: 'Oído', nombre: 'Intervalos que bajan', tipo: 'oido', modo: 'desc', prefijo: 'id', niveles: NIVELES_INTERVALOS, datos: INTERVALOS },
  'int-arm': { grupo: 'Oído', nombre: 'Intervalos a la vez', tipo: 'oido', modo: 'arm', prefijo: 'ih', niveles: NIVELES_INTERVALOS, datos: INTERVALOS },
  acordes: { grupo: 'Oído', nombre: 'Acordes', tipo: 'oido', modo: 'acorde', prefijo: 'ac', niveles: NIVELES_ACORDES, datos: ACORDES },
  'prog-oido': { grupo: 'Oído', nombre: 'Progresiones de acordes', tipo: 'oido', modo: 'prog', prefijo: 'ap', niveles: NIVELES_PROG, datos: PROGRESIONES_OIDO },
  arm: { grupo: 'Armaduras y escalas', nombre: 'Armadura → tonalidad', tipo: 'armadura', niveles: NIVELES_TONALIDAD },
  'arm-num': { grupo: 'Armaduras y escalas', nombre: 'Tonalidad → alteraciones', tipo: 'cuantas', prefijo: 'an', niveles: NIVELES_TONALIDAD },
  escala: { grupo: 'Armaduras y escalas', nombre: 'Nota de una escala', tipo: 'escala', prefijo: 'eg', niveles: NIVELES_TONALIDAD }
};
export const TEMA_IDS = Object.keys(TEMAS) as TemaId[];
export const nivelesDe = (tema: TemaId): readonly NivelBasico[] => TEMAS[tema].niveles;

// --- estadísticas (a partir de las sesiones guardadas) ---
// sesión: { id, t: tema, l: nivel, f: 'AAAA-MM-DD', n, a, ms, q: [[item, 1|0, ms], ...] }
export function estadisticas(sesiones: readonly SesionPractica[] | null | undefined): Estadisticas {
  const items: Estadisticas['items'] = {}, temas: Estadisticas['temas'] = {};
  for (const s of sesiones ?? []) {
    const k = s.t + ':' + s.l;
    const t = temas[k] ?? (temas[k] = { sesiones: 0, n: 0, a: 0, ms: 0, ultimas: [] });
    t.sesiones++; t.n += s.n; t.a += s.a; t.ms += s.ms; t.ultimas.push(s.n ? s.a / s.n : 0);
    for (const [item, ok, ms] of s.q ?? []) {
      const i = items[item] ?? (items[item] = { v: 0, a: 0, ms: 0 });
      i.v++; i.a += ok ? 1 : 0; i.ms += ms || 0;
    }
  }
  return { items, temas };
}
// Precisión reciente de un tema+nivel: media de sus últimas 3 sesiones (o null si no hay).
export function precision(est: Estadisticas, tema: string, nivel: number): number | null {
  const t = est.temas[tema + ':' + nivel];
  if (!t || !t.ultimas.length) return null;
  const u = t.ultimas.slice(-3);
  return u.reduce((x, y) => x + y, 0) / u.length;
}
// Racha de días seguidos con práctica, terminando hoy o ayer. 'hoy' = 'AAAA-MM-DD'.
export function racha(sesiones: ReadonlyArray<{ f: string }> | null | undefined, hoy: string): number {
  const dias = new Set((sesiones ?? []).map(s => s.f));
  const ant = (f: string): string => { const d = new Date(f + 'T12:00:00Z'); d.setUTCDate(d.getUTCDate() - 1); return d.toISOString().slice(0, 10); };
  let dia = dias.has(hoy) ? hoy : ant(hoy), n = 0;
  while (dias.has(dia)) { n++; dia = ant(dia); }
  return n;
}

// --- resumen ---
const sumarDias = (f: string, d: number): string => { const x = new Date(f + 'T12:00:00Z'); x.setUTCDate(x.getUTCDate() + d); return x.toISOString().slice(0, 10); };
// Los últimos 7 días (el último es hoy): preguntas y aciertos de cada uno.
export function resumenSemana(sesiones: ReadonlyArray<{ f: string; n: number; a: number }> | null | undefined, hoy: string): DiaSemana[] {
  return rango(0, 6).map(i => {
    const f = sumarDias(hoy, i - 6); let n = 0, a = 0;
    for (const s of sesiones ?? []) if (s.f === f) { n += s.n; a += s.a; }
    return { f: f as DiaSemana['f'], n, a };
  });
}
// Puntos débiles: ejercicios con 3 o más intentos y menos de 80 % de aciertos, los peores primero.
export function debiles(est: Estadisticas, max = 8): PuntoDebil[] {
  return Object.entries(est.items).filter(([, i]) => i.v >= 3 && i.a / i.v < 0.8).sort((x, y) => x[1].a / x[1].v - y[1].a / y[1].v || y[1].v - x[1].v).slice(0, max)
    .map(([item, i]) => ({ item, rotulo: rotulo(item), acierto: i.a / i.v, intentos: i.v }));
}
// Mapa de calor: acierto por intervalo (subiendo, bajando y a la vez) y por tipo de acorde. acierto = null: aún sin datos.
const CORTA_ACORDE: Record<string, string> = { mayor: 'M', menor: 'm', dim: 'dim', aum: 'aum', maj7: 'M7', dom7: '7', m7: 'm7', m7b5: 'ø' };
export function mapaCalor(est: Estadisticas): FilaCalor[] {
  const fila = (titulo: string, prefijo: string, datos: readonly DatoOido[], corta?: Record<string, string>): FilaCalor => ({
    titulo,
    celdas: datos.map((d): CeldaCalor => {
      const i = est.items[prefijo + ':' + d.id];
      return { id: d.id, rotulo: d.nombre, corta: corta ? (corta[d.id] ?? d.id) : d.id, v: i ? i.v : 0, acierto: i && i.v ? i.a / i.v : null };
    })
  });
  return [fila('Intervalos que suben', 'ia', INTERVALOS), fila('Intervalos que bajan', 'id', INTERVALOS), fila('Intervalos a la vez', 'ih', INTERVALOS), fila('Acordes', 'ac', ACORDES, CORTA_ACORDE)];
}
// Los más lentos: ejercicios con 3 o más intentos, por tiempo medio de respuesta.
export function lentos(est: Estadisticas, max = 5): PuntoLento[] {
  return Object.entries(est.items).filter(([, i]) => i.v >= 3 && i.ms > 0).sort((x, y) => y[1].ms / y[1].v - x[1].ms / x[1].v).slice(0, max)
    .map(([item, i]) => ({ item, rotulo: rotulo(item), seg: Math.round(i.ms / i.v / 100) / 10, intentos: i.v }));
}

// --- preguntas ---
// Peso de cada ejercicio: lo que fallas o no has visto sale más. rng = () => número en [0,1).
// Repaso espaciado (opcional): si est.repaso existe (lo calcula music/repaso), lo que toca repasar y ya fallaste sale más,
// lo que está bien espaciado sale menos y lo que acabas de fallar vuelve pronto. Sin est.repaso todo queda como antes.
const factorRepaso = (est: Estadisticas | null | undefined, item: string): number => {
  const r = est?.repaso?.[item];
  if (!r) return 1;
  if (r.atraso >= 0) return r.fallos > 0 ? 1.5 + Math.min(r.atraso, 7) * 0.3 : 1;
  return r.racha > 0 ? 0.35 : 1.5;
};
export const peso = (est: Estadisticas | null | undefined, item: string): number => { const i = est?.items[item]; return (i && i.v ? 1 + 4 * (1 - i.a / i.v) : 2) * factorRepaso(est, item); };
function elegir<C extends { item: string }>(cands: readonly C[], est: Estadisticas, rng: () => number, evitar?: string | null): C {
  const lista = cands.length > 1 ? cands.filter(c => c.item !== evitar) : cands;
  const total = lista.reduce((s, c) => s + peso(est, c.item), 0);
  let r = rng() * total;
  for (const c of lista) { r -= peso(est, c.item); if (r <= 0) return c; }
  const u = lista[lista.length - 1];
  if (!u) throw new Error('Sin candidatos');
  return u;
}

interface CandOido { item: string; id: string; dato: DatoOido }
interface CandArmadura { item: string; f: number; clave: ClaveId }
interface CandCuantas { item: string; f: number }
interface CandEscala { item: string; f: number; g: number }
interface CandPentagrama { item: string; nota: Nota; pos: number }
export type Candidato = CandOido | CandArmadura | CandCuantas | CandEscala | CandPentagrama;

const temaDe = (tema: TemaId) => { const T = TEMAS[tema]; if (!T) throw new Error('Tema desconocido: ' + tema); return T; };
const nivelDeTema = <N extends { id: number }>(niveles: readonly N[], nivel: number): N => { const N = niveles.find(n => n.id === nivel); if (!N) throw new Error('Nivel desconocido: ' + nivel); return N; };

const candOido = (prefijo: string, datos: readonly DatoOido[], N: NivelIds): CandOido[] =>
  N.ids.map(id => { const dato = datos.find(d => d.id === id); if (!dato) throw new Error('Dato desconocido: ' + id); return { item: prefijo + ':' + id, id, dato }; });
// La armadura sale en las dos claves mezcladas. Se conservan los prefijos 'as' (sol) y 'af' (fa) para no perder el progreso ya guardado.
const candArmadura = (N: NivelTon): CandArmadura[] => (['sol', 'fa'] as const).flatMap(clave => rango(-N.max, N.max).map(f => ({ item: (clave === 'sol' ? 'as' : 'af') + ':' + nombreTon(f, N.modo), f, clave })));
const candCuantas = (prefijo: string, N: NivelTon): CandCuantas[] => rango(-N.max, N.max).map(f => ({ item: prefijo + ':' + nombreTon(f, N.modo), f }));
const candEscala = (prefijo: string, N: NivelTon): CandEscala[] => rango(-N.max, N.max).flatMap(f => GRADOS.map(g => ({ item: prefijo + ':' + nombreTon(f, N.modo) + '.' + g, f, g })));
const candPentagrama = (tema: ClaveId, N: NivelPos): CandPentagrama[] => N.pos.map(pos => { const n = notaEnPos(tema, pos); return { item: tema + ':' + nombre(n), nota: n, pos }; });

export function candidatos(tema: TemaId, nivel: number): Candidato[] {
  const T = temaDe(tema);
  switch (T.tipo) {
    case 'oido': return candOido(T.prefijo, T.datos, nivelDeTema(T.niveles, nivel));
    case 'armadura': return candArmadura(nivelDeTema(T.niveles, nivel));
    case 'cuantas': return candCuantas(T.prefijo, nivelDeTema(T.niveles, nivel));
    case 'escala': return candEscala(T.prefijo, nivelDeTema(T.niveles, nivel));
    case 'pentagrama': return candPentagrama(tema as ClaveId, nivelDeTema(T.niveles, nivel));
  }
}

export function crearPregunta(tema: TemaId, nivel: number, est: Estadisticas, rng: () => number, evitar?: string | null): Pregunta {
  const T = temaDe(tema);
  switch (T.tipo) {
    case 'armadura': {
      const NV = nivelDeTema(T.niveles, nivel), c = elegir(candArmadura(NV), est, rng, evitar), f = c.f, modo = NV.modo;
      return { tema, nivel, tipo: 'armadura', item: c.item, clave: c.clave, f, pedido: modo === 'M' ? '¿Qué tonalidad mayor es?' : '¿Qué tonalidad menor es?', respuesta: { id: String(f) }, etiqueta: nombreTon(f, modo, true), detalle: '(' + textoAlt(f) + (f ? ': ' + letrasAlt(f) : '') + ')' };
    }
    case 'cuantas': {
      const NV = nivelDeTema(T.niveles, nivel), c = elegir(candCuantas(T.prefijo, NV), est, rng, evitar), f = c.f, modo = NV.modo;
      return { tema, nivel, tipo: 'cuantas', item: c.item, f, pedido: '¿Cuántas alteraciones lleva ' + nombreLargo(f, modo) + '?', respuesta: { id: String(f) }, etiqueta: textoAlt(f), detalle: '(' + letrasAlt(f) + ')', contexto: nombreTon(f, modo, true) };
    }
    case 'escala': {
      const NV = nivelDeTema(T.niveles, nivel), c = elegir(candEscala(T.prefijo, NV), est, rng, evitar), f = c.f, modo = NV.modo, largo = nombreLargo(f, modo);
      const g = gradoDeEscala(f, modo, c.g), escala = [1, 2, 3, 4, 5, 6, 7].map(x => bonito(gradoDeEscala(f, modo, x))).join(' ');
      return { tema, nivel, tipo: 'escala', item: c.item, f, grado: c.g, pedido: '¿Qué nota es el ' + c.g + 'º grado de ' + largo + (modo === 'm' ? ' natural' : '') + '?', respuesta: { l: g.l, a: g.a }, etiqueta: bonito(g), detalle: '(' + escala + ')', contexto: nombreTon(f, modo, true) + ' · ' + c.g + 'º' };
    }
    case 'oido': {
      const c = elegir(candOido(T.prefijo, T.datos, nivelDeTema(T.niveles, nivel)), est, rng, evitar), d = c.dato, n = d.n ?? 0;
      const r = T.modo === 'asc' || T.modo === 'arm' ? 48 + Math.floor(rng() * 25) : T.modo === 'desc' ? 60 + Math.floor(rng() * 25) : T.modo === 'prog' ? 48 + Math.floor(rng() * 12) : 48 + Math.floor(rng() * 20);
      let pasos: PasoAudio[], notas: number[];
      if (T.modo === 'prog') {   // un acorde cada 1,1 s, con su fundamental una octava más abajo; la respuesta dice el tono y los acordes
        const toks = d.id.split('-'); notas = [];
        pasos = toks.map((tk, i) => { const a = acordeOido(tk), ms = [r + a.raiz - 12, ...a.pasos.map(x => r + x)]; notas.push(...ms); return { midis: ms, en: i * 1100, dur: 1.5 }; });
        const nom = (x: number): string => sost(r + x).replace('#', '♯');
        const acordes = toks.map(tk => { const a = acordeOido(tk), m = (a.pasos[1] ?? 0) - (a.pasos[0] ?? 0) === 3; return nom(a.raiz) + (m ? 'm' : ''); }).join(' ');
        return { tema, nivel, tipo: 'oido', item: c.item, pasos, notas, respuesta: { id: c.id }, etiqueta: d.nombre, corto: c.id, detalle: '(en ' + nom(0) + (d.menor ? ' menor' : ' mayor') + ': ' + acordes + ')' };
      }
      if (T.modo === 'asc') { pasos = [{ midis: [r], en: 0, dur: 1.3 }, { midis: [r + n], en: 950, dur: 1.6 }]; notas = [r, r + n]; }
      else if (T.modo === 'desc') { pasos = [{ midis: [r], en: 0, dur: 1.3 }, { midis: [r - n], en: 950, dur: 1.6 }]; notas = [r, r - n]; }
      else if (T.modo === 'arm') { pasos = [{ midis: [r, r + n], en: 0, dur: 2.2 }]; notas = [r, r + n]; }
      else { notas = (d.pasos ?? []).map(x => r + x); pasos = [{ midis: notas, en: 0, dur: 2.2 }]; }
      return { tema, nivel, tipo: 'oido', item: c.item, pasos, notas, respuesta: { id: c.id }, etiqueta: d.nombre, corto: c.id };
    }
    case 'pentagrama': {
      const c = elegir(candPentagrama(tema as ClaveId, nivelDeTema(T.niveles, nivel)), est, rng, evitar);
      return { tema, nivel, tipo: 'pentagrama', item: c.item, clave: tema as ClaveId, nota: c.nota, respuesta: { l: c.nota.l, a: c.nota.a }, etiqueta: nombre(c.nota, false) };
    }
  }
}
export function comprobar(preg: Pregunta, resp: RespuestaDada): boolean {
  switch (preg.tipo) {
    case 'oido': case 'armadura': case 'cuantas': return 'id' in resp && resp.id === preg.respuesta.id;
    case 'pentagrama': case 'escala': return 'l' in resp && resp.l === preg.respuesta.l && (resp.a || 0) === preg.respuesta.a;
  }
}
// Botones de respuesta que corresponden a (tema, nivel).
export function botones(tema: TemaId, nivel: number): BotonesRespuesta {
  const T = temaDe(tema);
  switch (T.tipo) {
    // Intervalos: el botón dice el nombre completo ("3ª mayor") y debajo cuántas teclas del piano hay entre las dos notas (antes decía solo "3M").
    case 'oido': {
      const N = nivelDeTema(T.niveles, nivel), interv = T.modo === 'asc' || T.modo === 'desc' || T.modo === 'arm';
      return { tipo: 'opciones', opciones: N.ids.map(id => { const d = T.datos.find(x => x.id === id); if (!d) throw new Error('Dato desconocido: ' + id); const n = d.n ?? 0; return { id, texto: d.nombre, ...(interv ? { sub: n + (n === 1 ? ' tecla' : ' teclas') } : {}), titulo: d.nombre }; }) };
    }
    case 'armadura': { const N = nivelDeTema(T.niveles, nivel); return { tipo: 'opciones', opciones: rango(-N.max, N.max).map(f => ({ id: String(f), texto: nombreTon(f, N.modo, true), titulo: nombreLargo(f, N.modo) })) }; }
    case 'cuantas': { const N = nivelDeTema(T.niveles, nivel); return { tipo: 'opciones', opciones: rango(-N.max, N.max).map(f => ({ id: String(f), texto: textoAlt(f), titulo: letrasAlt(f) })) }; }
    case 'escala': return { tipo: 'letras', letras: LETRAS.slice(), alteraciones: true };
    case 'pentagrama': return { tipo: 'letras', letras: LETRAS.slice(), alteraciones: false };
  }
}

// --- dibujo (texto SVG; los colores salen de currentColor y de las clases de estilos.css) ---
const S = 12, MITAD = S / 2, YB = 100;                  // espacio entre líneas, y de la línea inferior
const fuente = 'font-family="Atril Notas, Bravura, Noto Music, serif"';
const yPos = (pos: number): number => YB - pos * MITAD;
export function svgPentagrama(clave: ClaveId, n: Nota): string {
  const C = CLAVES[clave], pos = posicion(clave, n), X = 150, partes: string[] = [];
  for (const p of [0, 2, 4, 6, 8]) partes.push(`<line x1="8" y1="${yPos(p)}" x2="252" y2="${yPos(p)}" stroke="currentColor" stroke-width="1.2"/>`);
  partes.push(`<text x="16" y="${yPos(C.linea)}" font-size="${S * 4}" ${fuente} fill="currentColor" aria-hidden="true">${C.glifo}</text>`);
  const extra: number[] = [];
  if (pos <= -2) for (let p = -2; p >= (pos % 2 === 0 ? pos : pos + 1); p -= 2) extra.push(p);
  if (pos >= 10) for (let p = 10; p <= (pos % 2 === 0 ? pos : pos - 1); p += 2) extra.push(p);
  for (const p of extra) partes.push(`<line x1="${X - 16}" y1="${yPos(p)}" x2="${X + 16}" y2="${yPos(p)}" stroke="currentColor" stroke-width="1.2"/>`);
  if (n.a) partes.push(`<text x="${X - 26}" y="${yPos(pos)}" font-size="${S * 4}" ${fuente} fill="currentColor" text-anchor="middle" aria-hidden="true">${n.a > 0 ? '\uE262' : '\uE260'}</text>`);
  partes.push(`<text x="${X}" y="${yPos(pos)}" font-size="${S * 4}" ${fuente} fill="currentColor" text-anchor="middle" aria-hidden="true">\uE0A2</text>`);
  return `<svg xmlns="http://www.w3.org/2000/svg" class="pentagrama" viewBox="0 0 260 150" role="img" aria-label="${C.nombre}: una nota en el pentagrama">${partes.join('')}</svg>`;
}
// Pentagrama con clave y armadura (sin nota). f > 0 sostenidos, f < 0 bemoles, hasta 6.
export function svgArmadura(clave: ClaveId, f: number): string {
  const C = CLAVES[clave], P = POS_ARMADURA[clave][f > 0 ? 's' : 'b'], partes: string[] = [];
  if (!Number.isInteger(f) || Math.abs(f) > P.length) throw new Error('Armadura no admitida: ' + f);
  for (const p of [0, 2, 4, 6, 8]) partes.push(`<line x1="8" y1="${yPos(p)}" x2="252" y2="${yPos(p)}" stroke="currentColor" stroke-width="1.2"/>`);
  partes.push(`<text x="16" y="${yPos(C.linea)}" font-size="${S * 4}" ${fuente} fill="currentColor" aria-hidden="true">${C.glifo}</text>`);
  const glifo = f > 0 ? '\uE262' : '\uE260', paso = f > 0 ? 14 : 12;
  for (let i = 0; i < Math.abs(f); i++) partes.push(`<text x="${62 + i * paso}" y="${yPos(P[i] ?? 0)}" font-size="${S * 4}" ${fuente} fill="currentColor" aria-hidden="true">${glifo}</text>`);
  return `<svg xmlns="http://www.w3.org/2000/svg" class="pentagrama" viewBox="0 0 260 150" role="img" aria-label="${C.nombre}: una armadura">${partes.join('')}</svg>`;
}
