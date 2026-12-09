// Almacén de canciones en este dispositivo (sin servidor).
// Parte de la copia incluida (canciones.js) y guarda los cambios del editor en localStorage.
// "Borrar" solo manda a la papelera; vaciarla es lo único que quita canciones de verdad.
// Respaldo: Ajustes del editor -> descargar copia (.json) e importar.
(function (raiz) {
  'use strict';
  const CLAVE = 'repertorio-canciones-v1';
  const MAX_CANCIONES = 1000, MAX_IMPORTAR = 300;
  const LIM = { titulo: 200, artista: 200, nota: 300, enlace: 300, partes: 30, nombre: 60, prog: 500, pista: 200, letra: 1500, letraCancion: 12000 };
  const TONO = /^[A-G][#b]?m?$/, ID = /^[A-Za-z0-9_-]{1,40}$/;

  const texto = (v, max) => (typeof v === 'string' ? v.trim().slice(0, max) : '');
  const textoLargo = (v, max) => (typeof v === 'string'
    ? v.replace(/\r\n?/g, '\n').replace(/[\u0000-\u0008\u000B\u000C\u000E-\u001F\u007F]/g, '').split('\n').map(l => l.replace(/[ \t]+$/, '')).join('\n').trim().slice(0, max) : '');
  const urlHttp = v => { const t = texto(v, LIM.enlace); return /^https?:\/\/\S+$/i.test(t) ? t : ''; };
  const idValido = v => typeof v === 'string' && ID.test(v);
  function limpiarCancion(c) {
    const tono = texto(c && c.tono, 10);
    return {
      titulo: texto(c && c.titulo, LIM.titulo), artista: texto(c && c.artista, LIM.artista), tono: TONO.test(tono) ? tono : '',
      nota: texto(c && c.nota, LIM.nota), enlace: urlHttp(c && c.enlace), letra: textoLargo(c && c.letra, LIM.letraCancion),
      partes: (Array.isArray(c && c.partes) ? c.partes : []).slice(0, LIM.partes).map(p => {
        const pt = texto(p && p.tono, 10);
        return { nombre: texto(p && p.nombre, LIM.nombre), tono: TONO.test(pt) ? pt : '', prog: texto(p && p.prog, LIM.prog), pista: texto(p && p.pista, LIM.pista), letra: texto(p && p.letra, LIM.letra) };
      }).filter(p => p.prog)
    };
  }
  const guardable = c => Boolean(c.titulo && c.tono);
  const norm = s => (s || '').toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/[^a-z0-9]+/g, ' ').trim();
  const clave = c => norm(c.titulo) + '|' + norm(c.artista);
  const nuevoId = () => { try { return crypto.randomUUID().replace(/-/g, '').slice(0, 16); } catch (e) { return Array.from({ length: 16 }, () => Math.floor(Math.random() * 16).toString(16)).join(''); } };
  const hoy = () => new Date().toLocaleDateString('es-DO', { day: 'numeric', month: 'long', year: 'numeric' });
  const vacio = () => ({ version: 2, nombre: '', intro: '', actualizado: '', canciones: [] });

  let doc = null;
  function cargar() {
    let d = null;
    try { d = JSON.parse(localStorage.getItem(CLAVE)); } catch (e) { d = null; }
    if (!d || typeof d !== 'object' || !Array.isArray(d.canciones)) d = JSON.parse(JSON.stringify(raiz.REPERTORIO || vacio()));
    if (!Array.isArray(d.canciones)) d.canciones = [];
    const vistos = new Set();
    for (const c of d.canciones) { if (!idValido(c.id) || vistos.has(c.id)) c.id = nuevoId(); vistos.add(c.id); }
    return d;
  }
  const actual = () => doc || (doc = cargar());
  function persistir() {
    actual().version = 2; actual().actualizado = hoy();
    try { localStorage.setItem(CLAVE, JSON.stringify(actual())); return true; } catch (e) { return false; }
  }
  const publica = c => { const { borrada, ...resto } = c; return resto; };
  const publico = () => { const d = actual(); return { version: 2, nombre: d.nombre || '', intro: d.intro || '', actualizado: d.actualizado || '', canciones: d.canciones.filter(c => !c.borrada).map(publica) }; };
  const buscar = id => actual().canciones.findIndex(c => c.id === id);
  const contenido = c => JSON.stringify(limpiarCancion(c));

  const ACCIONES = {
    guardar(b) {
      const d = actual(), c = limpiarCancion(b.cancion);
      if (!guardable(c)) return { error: 'La canción necesita título y un tono válido.' };
      const id = b.cancion && b.cancion.id !== undefined ? b.cancion.id : nuevoId();
      if (!idValido(id)) return { error: 'Identificador inválido.' };
      const i = buscar(id), ahora = new Date().toISOString();
      if (i < 0 && d.canciones.length >= MAX_CANCIONES) return { error: 'Se llegó al máximo de canciones.' };
      const g = i >= 0 ? { ...d.canciones[i], ...c, id, actualizada: ahora } : { id, ...c, creada: ahora, actualizada: ahora };
      if (i >= 0) d.canciones[i] = g; else d.canciones.push(g);
      return { cancion: publica(g), enlaces: g.enlace ? 1 : 0 };
    },
    borrar(b) {
      const d = actual(), i = buscar(b.id);
      if (i < 0) return { error: 'No existe esa canción.' };
      if (!d.canciones[i].borrada) d.canciones[i] = { ...d.canciones[i], borrada: true, actualizada: new Date().toISOString() };
      return {};
    },
    restaurar(b) {
      const d = actual(), i = buscar(b.id);
      if (i < 0) return { error: 'No existe esa canción.' };
      const { borrada, ...resto } = d.canciones[i];
      d.canciones[i] = { ...resto, actualizada: new Date().toISOString() };
      return { cancion: publica(d.canciones[i]) };
    },
    papelera() { return { canciones: actual().canciones.filter(c => c.borrada).map(publica), solo: true }; },
    vaciarPapelera(b) {
      if (b.confirmar !== 'VACIAR-PAPELERA') return { error: 'Falta la confirmación para vaciar la papelera.' };
      const d = actual(), antes = d.canciones.length;
      d.canciones = d.canciones.filter(c => !c.borrada);
      return { quitadas: antes - d.canciones.length };
    },
    ajustes(b) { actual().nombre = texto(b.nombre, 120); actual().intro = texto(b.intro, 300); return {}; },
    // Sincronización: gana la versión más reciente de cada canción (también si fue a la papelera). Nunca borra de verdad.
    fusionar(b) {
      const d = actual();
      if (!b || !Array.isArray(b.canciones)) return { error: 'Datos de sincronización inválidos.' };
      let nuevas = 0, actualizadas = 0, omitidas = 0;
      const valido = t => typeof t === 'string' && !Number.isNaN(Date.parse(t));
      for (const o of b.canciones.slice(0, MAX_CANCIONES)) {
        const c = limpiarCancion(o);
        if (!o || !idValido(o.id) || !guardable(c)) { omitidas++; continue; }
        const ts = valido(o.actualizada) ? o.actualizada : '1970-01-01T00:00:00.000Z';
        const nueva = { id: o.id, ...c, creada: valido(o.creada) ? o.creada : ts, actualizada: ts, ...(o.borrada === true ? { borrada: true } : {}) };
        const i = buscar(o.id);
        if (i < 0) { if (d.canciones.length >= MAX_CANCIONES) { omitidas++; continue; } d.canciones.push(nueva); nuevas++; }
        else if (!valido(d.canciones[i].actualizada) || Date.parse(ts) > Date.parse(d.canciones[i].actualizada)) { d.canciones[i] = { ...nueva, creada: d.canciones[i].creada || nueva.creada }; actualizadas++; }
      }
      if (typeof b.nombre === 'string' && !d.nombre) d.nombre = texto(b.nombre, 120);
      if (typeof b.intro === 'string' && !d.intro) d.intro = texto(b.intro, 300);
      return { nuevas, actualizadas, omitidas };
    },
    importar(b) {
      const d = actual();
      if (!Array.isArray(b.canciones) || !b.canciones.length) return { error: 'La copia no trae canciones.' };
      if (b.canciones.length > MAX_IMPORTAR) return { error: `Máximo ${MAX_IMPORTAR} canciones por importación.` };
      const porClave = new Map(d.canciones.map((c, i) => [clave(c), i]));
      let nuevas = 0, actualizadas = 0, iguales = 0, omitidas = 0;
      const ahora = new Date().toISOString();
      for (const original of b.canciones) {
        const c = limpiarCancion(original);
        if (!guardable(c)) { omitidas++; continue; }
        let i = idValido(original && original.id) ? buscar(original.id) : -1;
        if (i < 0 && porClave.has(clave(c))) i = porClave.get(clave(c));
        if (i >= 0) {
          const previa = d.canciones[i];
          if (contenido(previa) === JSON.stringify(c) && !previa.borrada) { iguales++; continue; }
          const { borrada, ...resto } = previa;
          d.canciones[i] = { ...resto, ...c, actualizada: ahora }; actualizadas++;
        } else {
          if (d.canciones.length >= MAX_CANCIONES) return { error: 'Se llegó al máximo de canciones.' };
          const id = idValido(original && original.id) ? original.id : nuevoId();
          d.canciones.push({ id, ...c, creada: ahora, actualizada: ahora });
          porClave.set(clave(c), d.canciones.length - 1); nuevas++;
        }
      }
      if (typeof b.nombre === 'string' && !d.nombre) d.nombre = texto(b.nombre, 120);
      if (typeof b.intro === 'string' && !d.intro) d.intro = texto(b.intro, 300);
      return { nuevas, actualizadas, iguales, omitidas, ...(b.simular ? { simulado: true } : {}) };
    }
  };

  // Misma forma que antes devolvía el servidor: { ok, status, j }.
  function aplicar(b) {
    if (!b || !Object.hasOwn(ACCIONES, b.accion)) return { ok: false, status: 400, j: { error: 'Acción desconocida' } };
    const antes = b.accion === 'papelera' ? null : JSON.stringify(actual());
    const res = ACCIONES[b.accion](b);
    if (res.error) { if (antes !== null) doc = JSON.parse(antes); return { ok: false, status: 400, j: { error: res.error } }; }   // un error no deja nada a medias
    if (b.simular) { doc = JSON.parse(antes); }                                                                                   // una simulación no deja huella
    else if (antes !== null && !persistir()) { doc = JSON.parse(antes); return { ok: false, status: 507, j: { error: 'No hay espacio para guardar en este dispositivo.' } }; }
    const { solo, ...salida } = res;
    return { ok: true, status: 200, j: { ok: true, ...salida } };
  }
  raiz.AlmacenCanciones = { crudo: () => JSON.parse(JSON.stringify(actual())), publico, aplicar, limpiarCancion, idValido, texto, guardable, LIM };
})(typeof window !== 'undefined' ? window : globalThis);
