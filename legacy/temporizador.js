// Lógica del temporizador: reparte tus minutos en bloques cortos de áreas distintas y los mezcla, sin repetir la misma área
// dos veces seguidas. No usa el DOM y se prueba en test/. La pantalla es el apartado TimerPiano (timerpiano.js).
(function (raiz) {
  'use strict';
  const AREAS = [
    { id: 'solfeo', nombre: 'Solfeo', pista: 'Lectura y ritmo' },
    { id: 'hanon', nombre: 'Hanon', pista: 'Técnica de dedos' },
    { id: 'oido', nombre: 'Canción a oído', pista: 'Sacar de oído' },
    { id: 'thompson', nombre: 'John Thompson', pista: 'Repertorio' }
  ];
  const IDS = AREAS.map(a => a.id);
  const PASO = 5, MAX_MIN = 120, BLOQUES = [3, 5, 10];

  /** Reparte `minutos` en trozos parejos, ninguno mayor que `max`. */
  function dividir(minutos, max) {
    if (!(minutos > 0) || !(max > 0)) return [];
    const n = Math.ceil(minutos / max), base = Math.floor(minutos / n), extra = minutos % n;
    return Array.from({ length: n }, (_, i) => base + (i < extra ? 1 : 0));
  }

  /** minutos: { solfeo, hanon, oido, thompson }. Devuelve [{ area, seg }] mezclados, sin repetir área seguida si se puede. */
  function armarBloques(minutos, bloqueMin, azar) {
    const rnd = azar || Math.random, pools = {};
    for (const id of IDS) pools[id] = dividir(Number(minutos && minutos[id]) || 0, bloqueMin);
    const out = []; let ultimo = null, total = IDS.reduce((t, id) => t + pools[id].length, 0);
    while (total > 0) {
      const vivas = IDS.filter(id => pools[id].length > 0);
      // Si un área necesita este turno para poder evitar repeticiones, se elige ya.
      let pick = vivas.find(id => id !== ultimo && pools[id].length * 2 > total) || null;
      if (!pick) {
        const cand = vivas.filter(id => id !== ultimo), opciones = cand.length ? cand : vivas;
        let r = rnd() * opciones.reduce((t, id) => t + pools[id].length, 0);
        for (const id of opciones) { r -= pools[id].length; if (r < 0) { pick = id; break; } }
        pick = pick || opciones[opciones.length - 1];
      }
      out.push({ area: pick, seg: pools[pick].shift() * 60 });
      ultimo = pick; total--;
    }
    return out;
  }

  /** Minutos limpios: solo áreas conocidas, de 0 a 120, de 5 en 5. */
  function limpiarMinutos(x) {
    const out = {};
    for (const id of IDS) {
      const n = Math.round(Number(x && x[id]) / PASO) * PASO;
      out[id] = Number.isFinite(n) ? Math.min(MAX_MIN, Math.max(0, n)) : 0;
    }
    return out;
  }
  const totalMin = m => IDS.reduce((t, id) => t + (m[id] || 0), 0);
  /** Segundos hechos por área -> [s, h, o, t] en el orden que guarda RepertorioTimer. */
  const aVector = hechos => IDS.map(id => Math.max(0, Math.round((hechos && hechos[id]) || 0)));

  const api = { AREAS, IDS, PASO, MAX_MIN, BLOQUES, dividir, armarBloques, limpiarMinutos, totalMin, aVector };
  raiz.Temporizador = api;
})(typeof window !== 'undefined' ? window : globalThis);
