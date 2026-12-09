// Ayudas comunes del navegador, en un solo lugar (antes cada archivo tenía su copia):
//  - leer / guardar: datos de este dispositivo en localStorage (si no hay espacio o está bloqueado, no pasa nada grave)
// Se carga primero en index.html. Los demás archivos la usan como window.RepertorioLocal.
(function (raiz) {
  'use strict';
  const leer = (k, def = null) => { try { const v = JSON.parse(localStorage.getItem(k)); return v === null || v === undefined ? def : v; } catch (e) { return def; } };
  // Devuelve true si quedó guardado. Si falla (sin espacio o almacenamiento bloqueado) NO se calla: sale un aviso visible.
  let avisoFallo = null;
  function avisarFallo() {
    if (typeof document === 'undefined' || !document.body) return;
    if (avisoFallo && avisoFallo.isConnected) return;
    avisoFallo = document.createElement('div');
    avisoFallo.setAttribute('role', 'alert');
    avisoFallo.className = 'aviso-guardado';
    avisoFallo.textContent = 'No se pudo guardar en este dispositivo (sin espacio o bloqueado). Descarga una copia en Practicar antes de cerrar. Toca para ocultar.';
    avisoFallo.onclick = () => avisoFallo.remove();
    document.body.append(avisoFallo);
  }
  const guardar = (k, v) => { try { localStorage.setItem(k, JSON.stringify(v)); return true; } catch (e) { avisarFallo(); return false; } };

  // Cuántas preguntas respondiste cada día en Reconocer acordes, Progresiones y Escalas. Clave aparte: no toca dónde ni cómo guardan sus estadísticas.
  const DIA = 'repertorio-dia-v1';
  function diasContados() {
    const d = leer(DIA, {}), out = {};
    if (d && typeof d === 'object' && !Array.isArray(d)) for (const [f, n] of Object.entries(d)) if (/^\d{4}-\d{2}-\d{2}$/.test(f) && Number.isInteger(n) && n > 0 && n < 1e6) out[f] = n;
    return out;
  }
  function contarHoy() {
    const d = diasContados(), f = new Date().toLocaleDateString('en-CA');
    d[f] = (d[f] || 0) + 1;
    guardar(DIA, Object.fromEntries(Object.keys(d).sort().slice(-60).map(k => [k, d[k]])));
  }

  // Copia del progreso (archivo .json). Solo entran las claves de progreso: nunca el pase de sesión ni las preferencias.
  const PROGRESO = ['repertorio-practica-v1', 'repertorio-reconocer-v1', 'repertorio-retos-v1', 'repertorio-prog-v1', 'repertorio-esc-v1', 'repertorio-ritmo-v1', 'repertorio-dia-v1', 'repertorio-timer-v1', 'repertorio-timer-totales-v1', 'repertorio-servicios-v1', 'repertorio-tonos-v1'];
  const crudo = (alm, k) => { try { const v = JSON.parse(alm.getItem(k)); return v === undefined ? null : v; } catch (e) { return null; } };
  function copiaProgreso(alm = raiz.localStorage) {
    const datos = {};
    for (const k of PROGRESO) { const v = crudo(alm, k); if (v !== null) datos[k] = v; }
    return { app: 'PianoAcademia', tipo: 'progreso', version: 1, fecha: new Date().toISOString(), datos };
  }
  function leerCopiaProgreso(texto) {
    if (typeof texto !== 'string' || texto.length > 8e6) return { ok: false, motivo: 'El archivo es demasiado grande.' };
    let c; try { c = JSON.parse(texto); } catch (e) { return { ok: false, motivo: 'No se pudo leer: no es una copia válida.' }; }
    if (!c || c.tipo !== 'progreso' || !c.datos || typeof c.datos !== 'object' || Array.isArray(c.datos)) return { ok: false, motivo: 'Ese archivo no es una copia de progreso de PianoAcademia.' };
    const datos = {}; for (const k of PROGRESO) if (k in c.datos && c.datos[k] !== null) datos[k] = c.datos[k];
    return Object.keys(datos).length ? { ok: true, datos } : { ok: false, motivo: 'La copia no trae progreso.' };
  }
  const esSes = s => !!s && typeof s === 'object' && typeof s.id === 'string' && typeof s.t === 'string' && Array.isArray(s.q);
  /** Suma lo que falta sin pisar nada: sesiones nuevas (por id), el mayor conteo de cada día, y las demás estadísticas solo si aquí no había. */
  function restaurarProgreso(datos, alm = raiz.localStorage) {
    const puso = []; let sesionesNuevas = 0;
    const escribir = (k, v) => { try { alm.setItem(k, JSON.stringify(v)); return true; } catch (e) { return false; } };
    for (const [k, v] of Object.entries(datos || {})) {
      if (!PROGRESO.includes(k)) continue;
      const local = crudo(alm, k);
      if (k === 'repertorio-practica-v1') {
        if (!v || typeof v !== 'object') continue;
        const base = local && typeof local === 'object' ? local : {}, servidor = Array.isArray(base.servidor) ? base.servidor : [], pend = Array.isArray(base.pend) ? base.pend : [];
        const ids = new Set([...servidor, ...pend].map(s => s && s.id));
        const nuevas = [...(Array.isArray(v.servidor) ? v.servidor : []), ...(Array.isArray(v.pend) ? v.pend : [])].filter(s => esSes(s) && !ids.has(s.id));
        if (!nuevas.length) continue;
        const aPend = nuevas.slice(-200), resto = nuevas.slice(0, -200);
        if (escribir(k, { servidor: [...servidor, ...resto].slice(-500), pend: [...pend, ...aPend].slice(-200), apartadas: Array.isArray(base.apartadas) ? base.apartadas : [] })) { sesionesNuevas += nuevas.length; puso.push(k); }
      } else if (k === 'repertorio-dia-v1') {
        if (!v || typeof v !== 'object' || Array.isArray(v)) continue;
        const mezcla = { ...(local && typeof local === 'object' && !Array.isArray(local) ? local : {}) }; let cambio = false;
        for (const [f, n] of Object.entries(v)) if (/^\d{4}-\d{2}-\d{2}$/.test(f) && Number.isInteger(n) && n > 0 && n < 1e6 && n > (mezcla[f] || 0)) { mezcla[f] = n; cambio = true; }
        if (cambio && escribir(k, mezcla)) puso.push(k);
      } else if (k === 'repertorio-servicios-v1') {
        if (!v || typeof v !== 'object' || !Array.isArray(v.servicios)) continue;
        const base = local && typeof local === 'object' && Array.isArray(local.servicios) ? local.servicios : [];
        const ids = new Set(base.map(s => s && s.id)), nuevos = v.servicios.filter(s => s && typeof s.id === 'string' && !ids.has(s.id));
        if (nuevos.length && escribir(k, { servicios: [...base, ...nuevos].slice(0, 40) })) puso.push(k);
      } else if (k === 'repertorio-tonos-v1') {
        if (!v || typeof v !== 'object' || Array.isArray(v)) continue;
        const base = local && typeof local === 'object' && !Array.isArray(local) ? { ...local } : {}; let cambio = false;
        for (const [t, r] of Object.entries(v)) if (r && typeof r.n === 'number' && (!base[t] || base[t].n < r.n)) { base[t] = r; cambio = true; }
        if (cambio && escribir(k, base)) puso.push(k);
      } else if (local === null && escribir(k, v)) puso.push(k);
    }
    return { puso, sesionesNuevas };
  }

  raiz.RepertorioLocal = { leer, guardar, diasContados, contarHoy, copiaProgreso, leerCopiaProgreso, restaurarProgreso };
})(typeof window !== 'undefined' ? window : globalThis);
