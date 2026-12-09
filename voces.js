// Conducción de voces (voice leading): dada una progresión de acordes, elige cómo tocar cada uno con la mano derecha para que las
// notas se muevan lo mínimo de un acorde al siguiente (las notas comunes se quedan quietas) y el bajo con la izquierda.
// Todo es lógica pura (sin DOM ni audio) y se prueba en test/. La pantalla de los retos de progresiones la usa al mostrar la respuesta.
(function (raiz) {
  'use strict';
  const LETRA = { C: 0, D: 2, E: 4, F: 5, G: 7, A: 9, B: 11 };
  const pcDe = s => { const m = /^([A-G])([#b]?)$/.exec(s || ''); return m ? (LETRA[m[1]] + (m[2] === '#' ? 1 : m[2] === 'b' ? -1 : 0) + 12) % 12 : null; };
  // Intervalos (desde la raíz) de cada tipo de acorde; el orden importa: la raíz va primero.
  const CALIDAD = {
    '': [0, 4, 7], m: [0, 3, 7], dim: [0, 3, 6], aug: [0, 4, 8], sus4: [0, 5, 7], sus2: [0, 2, 7], '6': [0, 4, 7, 9], m6: [0, 3, 7, 9],
    '7': [0, 4, 7, 10], maj7: [0, 4, 7, 11], m7: [0, 3, 7, 10], mmaj7: [0, 3, 7, 11], dim7: [0, 3, 6, 9], m7b5: [0, 3, 6, 10], '7sus4': [0, 5, 7, 10],
    add9: [0, 4, 7, 14], madd9: [0, 3, 7, 14], '9': [0, 4, 7, 10, 14], m9: [0, 3, 7, 10, 14], maj9: [0, 4, 7, 11, 14]
  };
  const ALIAS = { M: '', min: 'm', '-': 'm', '°': 'dim', o: 'dim', '+': 'aug', sus: 'sus4', M7: 'maj7', '∆': 'maj7', '△': 'maj7', Δ: 'maj7', ma7: 'maj7', min7: 'm7', '-7': 'm7', 'ø': 'm7b5', 'm7(b5)': 'm7b5', '°7': 'dim7', 'm(maj7)': 'mmaj7', '2': 'sus2', '4': 'sus4', '5': '', M9: 'maj9', 'maj7(9)': 'maj9' };
  /** 'F#m7/C#' → { nombre, raiz, bajo, intervalos, pcs }; null si no se entiende. */
  function acorde(sim) {
    const m = /^([A-G][#b]?)([^/]*)(?:\/([A-G][#b]?))?$/.exec(String(sim || '').trim());
    if (!m) return null;
    const raiz = pcDe(m[1]); if (raiz === null) return null;
    let q = m[2].replace(/\(.*\)$/, ''); if (q in ALIAS) q = ALIAS[q];
    if (!(q in CALIDAD)) q = /^m(?!aj)/.test(q) ? 'm' : /^dim/.test(q) ? 'dim' : /^aug/.test(q) ? 'aug' : /^(maj|M)7/.test(q) ? 'maj7' : /^\d/.test(q) || /^7/.test(q) ? '7' : '';
    const intervalos = CALIDAD[q], bajo = m[3] ? pcDe(m[3]) : raiz;
    return { nombre: String(sim).trim(), raiz, bajo: bajo === null ? raiz : bajo, intervalos, pcs: [...new Set(intervalos.map(i => (raiz + i) % 12))] };
  }
  const dentro = (pc, min, max) => { const r = []; for (let m = min; m <= max; m++) if (m % 12 === pc) r.push(m); return r; };
  function candidatos(pcs, min, max, tope) {
    let res = [[]];
    for (const pc of pcs) { const pos = dentro(pc, min, max); res = res.flatMap(v => pos.map(p => [...v, p])); }
    return res.map(v => v.sort((a, b) => a - b)).filter(v => v[v.length - 1] - v[0] <= tope);
  }
  // Distancia entre dos voicings: cada nota va a la más cercana del otro (en los dos sentidos), así importa poco cuántas notas tenga cada acorde.
  const mueve = (a, b) => a.reduce((s, x) => s + Math.min(...b.map(y => Math.abs(x - y))), 0) + b.reduce((s, y) => s + Math.min(...a.map(x => Math.abs(x - y))), 0);
  const centro = v => Math.abs(v.reduce((s, x) => s + x, 0) / v.length - 64);
  /**
   * Devuelve, para cada acorde, { nombre, mano: [midi…] (derecha, de grave a agudo), bajo: midi (izquierda), comunes: notas que no se mueven }.
   * Los acordes que no se entienden salen con mano vacía. Rango de la derecha: Sol3–Sol5 por defecto.
   */
  function conducir(simbolos, op = {}) {
    const min = op.min || 55, max = op.max || 79, out = []; let previo = null;
    for (const s of simbolos) {
      const ac = acorde(s);
      if (!ac) { out.push({ nombre: String(s), mano: [], bajo: null, comunes: 0 }); continue; }
      const tope = ac.pcs.length >= 5 ? 14 : 12;
      let cand = candidatos(ac.pcs, min, max, tope);
      if (!cand.length) cand = candidatos(ac.pcs, min - 5, max + 5, 16);
      const mejor = cand.map(v => ({ v, c: previo ? mueve(previo, v) * 10 + centro(v) * 0.5 + (v[v.length - 1] - v[0]) * 0.2 : centro(v) + (v[0] % 12 === ac.raiz ? 0 : 6) })).sort((p, q) => p.c - q.c || p.v[0] - q.v[0])[0].v;
      const bajo = dentro(ac.bajo, 36, 47)[0];   // el bajo, siempre en la misma octava grave
      out.push({ nombre: ac.nombre, mano: mejor, bajo, comunes: previo ? mejor.filter(x => previo.includes(x)).length : 0 });
      previo = mejor;
    }
    return out;
  }
  const SOSTENIDOS = ['C', 'C#', 'D', 'D#', 'E', 'F', 'F#', 'G', 'G#', 'A', 'A#', 'B'], BEMOLES = ['C', 'Db', 'D', 'Eb', 'E', 'F', 'Gb', 'G', 'Ab', 'A', 'Bb', 'B'];
  const TONOS_BEMOL = new Set(['F', 'Bb', 'Eb', 'Ab', 'Db', 'Gb', 'Dm', 'Gm', 'Cm', 'Fm', 'Bbm', 'Ebm']);
  /** Nombre de una nota midi según el tono (bemoles en tonos con bemoles, sostenidos en el resto). */
  const nombreNota = (midi, tono) => (TONOS_BEMOL.has(tono) ? BEMOLES : SOSTENIDOS)[((midi % 12) + 12) % 12];
  raiz.Voces = { acorde, conducir, nombreNota, mueve };
})(typeof window !== 'undefined' ? window : globalThis);
