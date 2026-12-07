// Pruebas de extremo a extremo en un navegador simulado (jsdom): el servidor real (api/) con almacén falso.
// Ejecutar: npm i --no-save jsdom@30 && npm run test:e2e   (probado con jsdom 30.1.3)
// Limitación: jsdom no es un navegador real (no dibuja, no hay audio, no aplica CSS ni el atributo inert):
// comprueba la lógica y el DOM, no el aspecto ni el sonido.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
import { join } from 'node:path';

process.env.ADMIN_PASSWORD = 'clave-de-prueba-larga-123';
process.env.SESSION_SECRET = 's'.repeat(40);
let jsdom;
try { jsdom = await import('jsdom'); } catch { console.error('Falta jsdom: ejecuta  npm i --no-save jsdom@30'); process.exit(2); }
const { JSDOM, VirtualConsole, requestInterceptor } = jsdom.JSDOM ? jsdom : jsdom.default;
const { memoria } = await import('./blob-falso.mjs');
const canciones = await import('../api/canciones.js');
const entrar = await import('../api/entrar.js');
const progreso = await import('../api/progreso.js');

const RAIZ = fileURLToPath(new URL('..', import.meta.url));
// Sirve los archivos del proyecto como si fueran el sitio publicado (y omite Tone.js, que necesita audio real).
const TIPOS = { '.js': 'application/javascript', '.css': 'text/css', '.html': 'text/html', '.json': 'application/json' };
const interceptor = requestInterceptor(async request => {
  const { pathname } = new URL(request.url);
  const tipo = { 'Content-Type': TIPOS[pathname.slice(pathname.lastIndexOf('.'))] || 'application/octet-stream' };
  if (pathname === '/vendor/Tone.js') return new Response('/* Tone.js se omite: jsdom no tiene audio */', { headers: tipo });
  try { return new Response(await readFile(join(RAIZ, pathname)), { headers: tipo }); }
  catch { return new Response('no existe', { status: 404 }); }
});
const esperar = async (cond, que, ms = 6000) => {
  const fin = Date.now() + ms;
  for (;;) { try { const v = await cond(); if (v) return v; } catch { /* aún no */ } if (Date.now() > fin) throw new Error('Se agotó la espera: ' + que); await new Promise(r => setTimeout(r, 15)); }
};

async function navegador(busqueda = '', red = {}) {
  const html = await readFile(join(RAIZ, 'index.html'), 'utf8');
  const errores = [], vc = new VirtualConsole();
  vc.on('jsdomError', e => { if (!/Not implemented/.test(e.message)) errores.push(e.stack || e.message); });
  const dom = new JSDOM(html, {
    url: 'http://prueba.local/' + busqueda, runScripts: 'dangerously', resources: { interceptors: [interceptor] }, pretendToBeVisual: true, virtualConsole: vc,
    beforeParse(w) {
      if (red.antes) red.antes(w);                       // para preparar el dispositivo antes de que cargue la página (datos guardados, etc.)
      w.matchMedia = () => ({ matches: false, addEventListener() {}, removeEventListener() {}, addListener() {}, removeListener() {} });
      w.fetch = async (url, opts = {}) => {
        if (red.caido) throw new TypeError('sin red');
        const u = new URL(url, 'http://prueba.local');
        const req = () => new Request(u.href, { method: opts.method || 'GET', headers: { 'x-vercel-forwarded-for': '7.7.7.7', ...(opts.headers || {}) }, body: opts.body });
        let r;
        if (u.pathname === '/api/canciones') r = opts.method === 'POST' ? await canciones.POST(req()) : await canciones.GET();
        else if (u.pathname === '/api/entrar') r = await entrar.POST(req());
        else if (u.pathname === '/api/progreso') r = await progreso.POST(req());
        else return new Response('no existe', { status: 404 });
        if (red.copia && r.ok) { const h = new Headers(r.headers); h.set('X-Copia', '1'); return new Response(await r.text(), { status: r.status, headers: h }); }
        return r;
      };
    }
  });
  const w = dom.window, d = w.document, $ = id => d.getElementById(id);
  await new Promise(ok => (d.readyState === 'complete' ? ok() : w.addEventListener('load', ok)));
  await esperar(() => $('cuenta').textContent !== '…' && $('cuenta').textContent !== '', 'que cargue el repertorio');
  const escribir = (el, v) => { el.value = v; el.dispatchEvent(new w.Event('input', { bubbles: true })); el.dispatchEvent(new w.Event('change', { bubbles: true })); };
  const tecla = (objetivo, key) => objetivo.dispatchEvent(new w.KeyboardEvent('keydown', { key, bubbles: true, cancelable: true }));
  const boton = (texto, raiz = d) => [...raiz.querySelectorAll('button')].find(b => b.textContent.trim() === texto);
  return { dom, w, d, $, errores, escribir, tecla, boton, cerrar: () => w.close() };
}
const sinErrores = n => assert.deepEqual(n.errores, [], 'errores de JavaScript en la página:\n' + n.errores.join('\n'));

test('estructura de index.html: etiquetas, un solo h1, OG, manifest y salto al contenido', async () => {
  const html = await readFile(join(RAIZ, 'index.html'), 'utf8');
  assert.equal((html.match(/<h1\b/g) || []).length, 1);
  for (const f of [/<html lang="es"/, /name="description"/, /property="og:title" content="EarPiano"/, /rel="manifest"/, /rel="apple-touch-icon"/, /class="saltar"/, /id="practica-btn"/, /src="notacion\.js"/, /src="practicar\.js"/, /id="q"[^>]*aria-label=/, /viewport-fit=cover/, /noindex/])
    assert.match(html, f, String(f));
  assert.doesNotMatch(html, /og:image|twitter:image/, 'sin imágenes de vista previa para compartir');
  assert.doesNotMatch(html, /\sstyle=/, 'sin estilos en línea (la CSP los bloquea)');
  const m = JSON.parse(await readFile(join(RAIZ, 'manifest.webmanifest'), 'utf8'));
  for (const i of m.icons) assert.ok(await readFile(join(RAIZ, i.src)), 'existe ' + i.src);
  assert.ok(m.icons.some(i => i.sizes === '192x192') && m.icons.some(i => i.sizes === '512x512') && m.icons.some(i => i.purpose === 'maskable'));
});

test('primera visita sin datos: lista vacía, sin aviso de "sin conexión" y sin errores', async () => {
  memoria.clear();
  const n = await navegador();
  assert.equal(n.$('sin-red').hidden, true);
  assert.equal(n.d.querySelectorAll('#lista .fila').length, 0);
  sinErrores(n); n.cerrar();
});

let titulo = 'Cuán grande es Él';
test('TELÉFONO: entrar al editor, validar y agregar una canción', async () => {
  const n = await navegador('?editar');
  const { d, $, escribir, tecla, boton, w } = n;
  const pass = await esperar(() => d.querySelector('.capa input[type=password]'), 'ventana de contraseña');
  assert.equal(d.querySelector('.capa').getAttribute('role'), 'dialog');
  assert.equal(d.activeElement, pass, 'el foco va a la contraseña');
  assert.equal($('app').inert, true, 'el fondo queda inerte');
  escribir(pass, 'incorrecta'); boton('Entrar').click();
  await esperar(() => /incorrecta/.test(d.querySelector('.capa .aviso-e').textContent), 'mensaje de contraseña incorrecta');
  escribir(pass, process.env.ADMIN_PASSWORD); boton('Entrar').click();
  await esperar(() => !d.querySelector('.capa'), 'que cierre la ventana de entrada');
  assert.equal($('app').inert, false, 'el fondo vuelve a estar activo');

  const nueva = boton('+ Nueva'); nueva.click();
  await esperar(() => $('f-titulo'), 'formulario');
  assert.equal(d.querySelector('.capa').getAttribute('aria-label'), 'Nueva canción');
  assert.equal($('f-titulo').maxLength, 200); assert.equal($('f-nota').maxLength, 300); assert.equal($('f-enlace').maxLength, 300);
  escribir($('f-titulo'), titulo); escribir($('f-artista'), 'Zaenlly'); escribir($('f-tono'), 'G');

  escribir($('f-partes'), 'Verso: ' + 'G D '.repeat(130));                      // 520 caracteres: pasa el límite
  assert.match($('avisos').textContent, /pasan de 500/);
  boton('Guardar').click();
  await esperar(() => /Corrige los errores/.test($('f-msg').textContent), 'bloqueo por exceso de longitud');
  assert.equal(JSON.parse(memoria.get('repertorio/canciones.json')?.texto || '{"canciones":[]}').canciones.length, 0, 'nada se guardó');

  escribir($('f-partes'), 'Verso: G D | Em C // entra suave\nCoro (A): A E | F#m D');
  assert.equal($('avisos').textContent, '');
  boton('Guardar').click();
  await esperar(() => !d.querySelector('.capa'), 'que se guarde y cierre');
  await esperar(() => [...d.querySelectorAll('#lista .fila')].some(f => f.textContent.includes(titulo)), 'que aparezca en la lista');
  const guardada = JSON.parse(memoria.get('repertorio/canciones.json').texto).canciones[0];
  assert.deepEqual(guardada.partes.map(p => [p.nombre, p.tono, p.prog]), [['Verso', '', 'G D | Em C'], ['Coro', 'A', 'A E | F#m D']]);

  // Esc cierra la ventana y devuelve el foco al botón que la abrió
  boton('+ Nueva').click(); await esperar(() => $('f-titulo'), 'formulario otra vez');
  tecla(d.querySelector('.capa'), 'Escape');
  await esperar(() => !d.querySelector('.capa'), 'Esc cierra el formulario');
  assert.equal(d.activeElement.textContent.trim(), '+ Nueva');
  sinErrores(n); n.cerrar();
});

test('PC: la canción guardada desde el teléfono se ve, se busca, se abre y se cierra con Esc', async () => {
  const n = await navegador();
  const { d, $, escribir, tecla, w } = n;
  await esperar(() => d.querySelectorAll('#lista .fila').length === 1, 'la lista con 1 canción');
  assert.equal($('sin-red').hidden, true);

  tecla(d, '/');
  assert.equal(d.activeElement, $('q'), 'el atajo / enfoca el buscador');
  escribir($('q'), 'zzzz'); await esperar(() => d.querySelectorAll('#lista .fila').length === 0, 'sin resultados');
  escribir($('q'), 'grande'); await esperar(() => d.querySelectorAll('#lista .fila').length === 1, 'resultado de buscar');

  const abrir = d.querySelector('#lista .fila button'); abrir.focus(); abrir.click();
  const caja = $('cancion');
  await esperar(() => !caja.hidden && !caja.classList.contains('oculta'), 'que abra la canción');
  assert.ok(d.body.classList.contains('fija'));
  assert.equal($('app').inert, true);
  assert.equal(d.activeElement, caja, 'el foco pasa al panel');
  assert.equal(caja.getAttribute('aria-label'), titulo);
  assert.match(caja.textContent, /Verso.*Em.*entra suave.*Coro/s);

  const parte = caja.querySelector('.parte');
  assert.equal(parte.tabIndex, 0); assert.equal(parte.getAttribute('role'), 'button');
  assert.equal(parte.getAttribute('aria-pressed'), 'false');
  tecla(parte, 'Enter'); assert.equal(parte.getAttribute('aria-pressed'), 'true', 'Enter activa el enfoque de la parte');
  tecla(parte, ' ');     assert.equal(parte.getAttribute('aria-pressed'), 'false', 'Espacio lo desactiva');

  const zoomAntes = caja.style.getPropertyValue('--z');
  tecla(d, '+'); assert.notEqual(caja.style.getPropertyValue('--z'), zoomAntes, '+ agranda la letra');

  tecla(d, 'Escape');
  await esperar(() => caja.hidden || caja.classList.contains('oculta'), 'Esc cierra la canción');
  assert.equal($('app').inert, false);
  await esperar(() => d.activeElement === abrir, 'el foco vuelve a la canción de la lista');
  sinErrores(n); n.cerrar();
});

test('TEORÍA: abrir, calcular tonalidades (armadura, relativa, acordes) y cerrar con Esc', async () => {
  const n = await navegador();
  const { d, $, boton, tecla } = n;
  const btn = $('teoria-btn'); btn.focus(); btn.click();
  const t = $('teoria');
  await esperar(() => !t.hidden && boton('Círculo', t), 'pantalla de Teoría con pestañas');
  assert.equal(t.getAttribute('role'), 'dialog'); assert.equal(d.activeElement, t);
  assert.equal(boton('Tonalidades', t), undefined, 'ya no hay una pestaña Tonalidades repetida');
  boton('Círculo', t).click();
  const toca = nombre => t.querySelector(`[aria-label="${nombre}"]`).dispatchEvent(new n.w.Event('click', { bubbles: true }));
  await esperar(() => /Sin alteraciones/.test(t.textContent), 'C mayor: sin alteraciones');
  toca('A mayor');
  await esperar(() => /3 sostenidos: F♯ C♯ G♯/.test(t.textContent), 'A mayor: 3 sostenidos');
  assert.match(t.textContent, /Relativa: F#m/); assert.doesNotMatch(t.textContent, /Relativa: F#m \(menor\)/, 'texto corto');
  assert.equal(t.querySelectorAll('.parte .chips .chip').length >= 7, true);
  toca('A menor');
  await esperar(() => /A menor/.test(t.querySelector('h2').textContent), 'A menor');
  assert.match(t.textContent, /Relativa: C mayor/); assert.match(t.textContent, /0 alteraciones|Sin alteraciones/);
  assert.match(t.textContent, /Armónica.*G#/); assert.ok(boton('▶ i–iv–V–i', t));
  toca('F sostenido menor');
  await esperar(() => /F# menor/.test(t.querySelector('h2').textContent), 'F# menor');
  assert.match(t.textContent, /3 sostenidos: F♯ C♯ G♯/, 'F#m comparte armadura con A mayor');
  tecla(d, 'Escape');
  await esperar(() => t.hidden, 'Esc cierra Teoría');
  await esperar(() => d.activeElement === btn, 'el foco vuelve al botón Teoría');
  sinErrores(n); n.cerrar();
});

test('SIN CONEXIÓN: muestra el aviso de copia y lo quita al volver la señal', async () => {
  const red = { copia: true };
  const n = await navegador('', red);
  const { d, $, w } = n;
  assert.equal($('sin-red').hidden, false);
  assert.match($('sin-red').textContent, /copia guardada/); assert.doesNotMatch($('sin-red').textContent, /actualizada:/);
  assert.match($('sin-red').textContent, /Se actualiza sola al volver la señal/);
  assert.equal(d.querySelectorAll('#lista .fila').length, 1, 'la copia muestra las canciones');
  red.copia = false; w.dispatchEvent(new w.Event('online'));
  await esperar(() => $('sin-red').hidden, 'que el aviso desaparezca al volver la señal');
  sinErrores(n); n.cerrar();

  const caido = await navegador('', { caido: true });          // sin red y sin copia guardada: usa canciones.js
  assert.equal(caido.$('sin-red').hidden, false);
  sinErrores(caido); caido.cerrar();
});

// --- Practicar ---
const PASE = process.env.ADMIN_PASSWORD;
async function abrirPractica(n) {
  n.w.RepertorioPractica.CFG.pausa = 0;                       // sin esperas en las pruebas
  const btn = n.$('practica-btn'); btn.focus(); btn.click();
  await esperar(() => !n.$('practica').hidden && n.$('practica').querySelector('.pr-tema'), 'pantalla de Practicar');
  return n.$('practica');
}
const pregunta = n => n.w.RepertorioPractica.estadoSesion().preg;
async function contestar(n, bien, { teclado = false } = {}) {
  const ses = n.w.RepertorioPractica.estadoSesion(), p = ses.preg, i = ses.i;
  if (p.tipo === 'pentagrama' || p.tipo === 'escala') {
    const letra = bien ? p.respuesta.l : n.w.Notacion.LETRAS[(n.w.Notacion.LETRAS.indexOf(p.respuesta.l) + 3) % 7];
    if (p.respuesta.a !== undefined && n.d.querySelector('[data-mod]') && bien) n.d.querySelector(`[data-mod="${p.respuesta.a}"]`).click();
    n.d.querySelector(`[data-letra="${letra}"]`).click();
  } else if (p.tipo === 'oido' || p.tipo === 'armadura' || p.tipo === 'cuantas') {
    const otro = n.w.Notacion.botones(ses.tema, ses.nivel).opciones.find(o => o.id !== p.respuesta.id).id;
    n.d.querySelector(`[data-op="${bien ? p.respuesta.id : otro}"]`).click();
  }
  await esperar(() => n.w.RepertorioPractica.estadoSesion()?.i > i || !n.w.RepertorioPractica.estadoSesion(), 'que se registre la respuesta');
}
async function sesionCompleta(n, total, fallos) {
  for (let i = 0; i < total; i++) {
    await esperar(() => n.w.RepertorioPractica.estadoSesion()?.preg && n.w.RepertorioPractica.estadoSesion().fase === 'pregunta', 'siguiente pregunta');
    await contestar(n, i >= fallos);
    if (n.w.RepertorioPractica.estadoSesion()?.fase === 'feedback' && n.$('pr-sig')) n.$('pr-sig').click();
  }
}

test('PRACTICAR (teléfono): sesión de 10 preguntas en clave de sol, resultado y guardado local', async () => {
  memoria.clear();
  const n = await navegador();
  const cuerpo = await abrirPractica(n);
  assert.equal(cuerpo.getAttribute('role'), 'dialog'); assert.equal(n.d.activeElement, cuerpo); assert.equal(n.$('app').inert, true);
  assert.match(cuerpo.textContent, /solo en este dispositivo/i);
  assert.doesNotMatch(cuerpo.textContent, /Entrar0|^0|\b0Pentagrama/, 'no se cuelan ceros en la pantalla');
  [...n.d.querySelectorAll('[data-tema="sol"] button')].find(b => /Empezar · 10/.test(b.textContent)).click();
  await esperar(() => n.w.RepertorioPractica.estadoSesion()?.preg, 'primera pregunta');
  assert.ok(n.d.querySelector('#practica svg.pentagrama'), 'se ve el pentagrama');
  assert.equal(n.d.querySelectorAll('#practica [data-letra]').length, 7);
  await sesionCompleta(n, 10, 2);
  await esperar(() => n.$('pr-resultado'), 'pantalla de resultado');
  assert.match(n.$('pr-resultado').textContent, /8 de 10 · 80%/);
  assert.equal(n.d.activeElement, n.$('pr-resultado'));
  assert.match(n.$('practica').textContent, /Fallos de esta sesión/);
  const { pend } = n.w.RepertorioPractica.datos;
  assert.equal(pend.length, 1); assert.equal(pend[0].n, 10); assert.equal(pend[0].a, 8); assert.equal(pend[0].t, 'sol');
  assert.ok(JSON.parse(n.w.localStorage.getItem('repertorio-practica-v1')).pend.length === 1, 'quedó guardado en el dispositivo');
  assert.equal(memoria.has('repertorio/progreso.json'), false, 'sin contraseña no se sube nada');
  sinErrores(n); n.cerrar();
});

test('PRACTICAR: una sesión inválida no traba la cola: las buenas se guardan y la mala se aparta', async () => {
  memoria.clear();
  const a = await navegador('');
  await abrirPractica(a);
  [...a.d.querySelectorAll('[data-tema="fa"] button')].find(b => /Empezar · 10/.test(b.textContent)).click();
  await esperar(() => a.w.RepertorioPractica.estadoSesion()?.preg, 'sesión en clave de fa');
  await sesionCompleta(a, 10, 0);
  await esperar(() => a.$('pr-resultado'), 'resultado');
  [...a.d.querySelectorAll('#practica button')].find(b => b.textContent === 'Otro ejercicio').click();
  await esperar(() => a.d.querySelector('#practica details'), 'formulario de entrada');
  a.d.querySelector('#pr-pass').value = PASE; a.d.querySelector('#practica details .primario').click();
  await esperar(() => /Sincronizado/.test(a.$('pr-estado')?.textContent || ''), 'estado sincronizado');
  const P = a.w.RepertorioPractica;
  const buena = id => ({ id, t: 'fa', l: 1, f: '2026-11-05', n: 2, a: 1, ms: 5000, q: [['fa:c4', 1, 1000], ['fa:d4', 0, 2000]] });
  P.datos.pend.push(buena('buenauno1'), { ...buena('mala'), id: 'x' }, buena('buenados2'));   // el id 'x' no es válido
  await P.sincronizar();
  await esperar(() => /apartada/.test(a.$('pr-estado')?.textContent || ''), 'aviso de sesión apartada');
  assert.equal(P.datos.pend.length, 0, 'la cola quedó vacía: la mala no la traba');
  assert.deepEqual([...P.datos.apartadas.map(s => s.id)], ['x'], 'la mala quedó apartada, no perdida');
  const ids = JSON.parse(memoria.get('repertorio/progreso.json').texto).sesiones.map(s => s.id);
  assert.ok(ids.includes('buenauno1') && ids.includes('buenados2') && !ids.includes('x'), 'las dos buenas llegaron al servidor: ' + ids);
  assert.match(a.$('pr-estado').textContent, /1 sesión no era válida/);
  assert.equal(JSON.parse(a.w.localStorage.getItem('repertorio-practica-v1')).apartadas.length, 1, 'la apartada sobrevive al recargar');
  sinErrores(a); a.cerrar();
});

test('PRACTICAR: entrar con la contraseña sincroniza, y otro dispositivo ve el mismo progreso', async () => {
  memoria.clear();
  const a = await navegador('');
  await abrirPractica(a);
  [...a.d.querySelectorAll('[data-tema="fa"] button')].find(b => /Empezar · 10/.test(b.textContent)).click();
  await esperar(() => a.w.RepertorioPractica.estadoSesion()?.preg, 'sesión en clave de fa');
  await sesionCompleta(a, 10, 0);
  await esperar(() => a.$('pr-resultado'), 'resultado');
  assert.match(a.$('pr-resultado').textContent, /10 de 10 · 100%/);
  [...a.d.querySelectorAll('#practica button')].find(b => b.textContent === 'Otro ejercicio').click();
  await esperar(() => a.d.querySelector('#practica details'), 'formulario de entrada');
  a.d.querySelector('#pr-pass').value = PASE; a.d.querySelector('#practica details .primario').click();
  await esperar(() => /Sincronizado/.test(a.$('pr-estado')?.textContent || ''), 'estado sincronizado');
  assert.equal(a.w.RepertorioPractica.datos.pend.length, 0);
  const guardado = JSON.parse(memoria.get('repertorio/progreso.json').texto);
  assert.equal(guardado.sesiones.length, 1); assert.equal(guardado.sesiones[0].t, 'fa');
  sinErrores(a); a.cerrar();

  const b = await navegador('');                              // "la laptop": otro navegador, sin nada guardado
  assert.equal(b.w.RepertorioPractica.todas().length, 0);
  await abrirPractica(b);
  b.d.querySelector('#practica details summary').click();
  b.d.querySelector('#pr-pass').value = PASE; b.d.querySelector('#practica details .primario').click();
  await esperar(() => /Sincronizado/.test(b.$('pr-estado')?.textContent || '') && /Hoy: 10 preguntas/.test(b.$('practica').textContent), 'el otro dispositivo ve las 10 preguntas de hoy');
  assert.match(b.$('practica').textContent, /Racha: 1 día/);
  assert.match(b.d.querySelector('[data-tema="fa"]').textContent, /100%/);
  sinErrores(b); b.cerrar();
});

test('PRACTICAR: teclado del ordenador (letras, # y -), alteraciones y salir con Esc guarda la sesión a medias', async () => {
  memoria.clear();
  const n = await navegador('');
  await abrirPractica(n);
  [...n.d.querySelectorAll('[data-tema="escala"] .tg button')].find(b => /^3 /.test(b.textContent)).click();
  await esperar(() => n.d.querySelector('[data-tema="escala"] [aria-pressed="true"]')?.textContent.startsWith('3'), 'nivel 3 (mayores hasta 6 alteraciones) elegido');
  [...n.d.querySelectorAll('[data-tema="escala"] button')].find(b => /Empezar · 20/.test(b.textContent)).click();
  await esperar(() => n.w.RepertorioPractica.estadoSesion()?.preg, 'pregunta con alteraciones');
  assert.ok(n.d.querySelector('[data-mod]'), 'aparecen los botones de alteración');
  for (let i = 0; i < 4; i++) {
    await esperar(() => n.w.RepertorioPractica.estadoSesion().fase === 'pregunta', 'turno de responder');
    const p = pregunta(n);
    n.tecla(n.d, p.respuesta.a === 1 ? '#' : p.respuesta.a === -1 ? '-' : '0');
    assert.equal(n.d.querySelector(`[data-mod="${p.respuesta.a}"]`).getAttribute('aria-pressed'), 'true');
    n.tecla(n.d, p.respuesta.l.toLowerCase());
    await esperar(() => n.w.RepertorioPractica.estadoSesion().hechas.length === i + 1, 'respuesta por teclado');
    assert.equal(n.w.RepertorioPractica.estadoSesion().hechas[i][1], 1, 'la respuesta por teclado es correcta: ' + p.item);
  }
  n.tecla(n.d, 'Escape');
  await esperar(() => n.$('pr-diaria'), 'Esc sale de la sesión y vuelve al menú de Practicar');
  assert.equal(n.$('practica').hidden, false, 'Practicar sigue abierto: solo se salió de la sesión');
  assert.equal(n.w.RepertorioPractica.datos.pend.length, 1, 'se guardó la sesión a medias');
  assert.equal(n.w.RepertorioPractica.datos.pend[0].n, 4);
  n.tecla(n.d, 'Escape');
  await esperar(() => n.$('practica').hidden, 'Esc desde el menú cierra Practicar');
  assert.equal(n.$('app').inert, false);
  await esperar(() => n.d.activeElement === n.$('practica-btn'), 'el foco vuelve al botón Practicar');
  sinErrores(n); n.cerrar();
});

const audioFalso = (n, { falla = false } = {}) => {
  const a = { llamadas: [], async tocar(p) { if (falla) throw new Error('sin sonido'); this.llamadas.push(p); }, detener() {}, esPiano: () => true };
  n.w.RepertorioAudio = a; return a;
};
// Los temas de oído viven en Retos → Oído (una sola pantalla con chips); los demás, en "Ejercicios por tema".
const OIDO_TEMAS = { 'int-asc': ['int', 'int-asc'], 'int-desc': ['int', 'int-desc'], 'int-arm': ['int', 'int-arm'], acordes: ['acorde'], 'prog-oido': ['prog'] };
const irAOido = async (n, tema) => {
  const [tipo, modo] = OIDO_TEMAS[tema];
  if (!n.d.querySelector('#practica [data-g="tipo"]')) { n.$('pr-oido-ir').click(); await esperar(() => n.d.querySelector('#practica [data-g="tipo"]'), 'pantalla Oído'); }
  const clic = (g, v) => { const b = n.d.querySelector(`#practica [data-g="${g}"][data-sel="${v}"]`); assert.ok(b, 'chip ' + v); if (b.getAttribute('aria-pressed') !== 'true') b.click(); };
  clic('tipo', tipo); if (modo) clic('modo', modo);
  await esperar(() => n.d.querySelector(`#practica [data-tema="${tema}"]`), 'tema ' + tema + ' en Oído');
};
const nivelOido = async (n, tema) => { await irAOido(n, tema); return n.d.querySelector(`[data-tema="${tema}"] [aria-pressed="true"]`)?.textContent.trim().split(' ')[0]; };
const empezarTema = async (n, tema, total = 10, nivel = 0) => {
  if (OIDO_TEMAS[tema]) await irAOido(n, tema);
  if (nivel) { [...n.d.querySelectorAll(`[data-tema="${tema}"] .tg button`)].find(b => b.textContent.startsWith(nivel + ' ')).click(); await esperar(() => n.d.querySelector(`[data-tema="${tema}"] [aria-pressed="true"]`)?.textContent.startsWith(nivel + ' '), 'nivel elegido'); }
  [...n.d.querySelectorAll(`[data-tema="${tema}"] button`)].find(b => new RegExp('Empezar · ' + total).test(b.textContent)).click();
  await esperar(() => n.w.RepertorioPractica.estadoSesion()?.preg, 'primera pregunta de ' + tema);
};


test('PRACTICAR (oído): intervalos que suben: suena al empezar, se repite con R, y al fallar suena de nuevo y muestra las notas', async () => {
  memoria.clear();
  const n = await navegador('');
  await abrirPractica(n);
  const audio = audioFalso(n);
  await empezarTema(n, 'int-asc', 10);
  assert.equal(audio.llamadas.length, 1, 'suena sola al aparecer la pregunta');
  assert.equal(audio.llamadas[0].length, 2, 'dos notas, una después de la otra');
  assert.equal(n.d.querySelectorAll('#practica [data-op]').length, 5, 'nivel fácil: 5 intervalos'); assert.match(n.d.querySelector('#practica [data-op="3M"]').textContent, /3ª mayor.*4 teclas/s, 'nombre completo y número de teclas'); assert.ok(n.$('pr-oir')); assert.equal(n.d.querySelector('#practica svg'), null, 'sin dibujos que den la respuesta');
  n.tecla(n.d, 'r'); assert.equal(audio.llamadas.length, 2, 'R repite');
  n.$('pr-oir').click(); assert.equal(audio.llamadas.length, 3, 'el botón repite');
  await contestar(n, false);
  assert.match(n.d.querySelector('.pr-feedback').textContent, /Era .*\(.*→.*\).*dijiste/s);
  assert.equal(audio.llamadas.length, 4, 'al fallar vuelve a sonar la respuesta correcta');
  n.$('pr-sig').click();
  await esperar(() => n.w.RepertorioPractica.estadoSesion().fase === 'pregunta', 'siguiente');
  const opciones = n.w.Notacion.botones('int-asc', 1).opciones, p = pregunta(n);
  n.tecla(n.d, String(opciones.findIndex(o => o.id === p.respuesta.id) + 1));
  await esperar(() => n.w.RepertorioPractica.estadoSesion().hechas.length === 2, 'respuesta con el número');
  assert.equal(n.w.RepertorioPractica.estadoSesion().hechas[1][1], 1, 'la tecla de número elige esa opción');
  await sesionCompleta(n, 8, 0);
  await esperar(() => n.$('pr-resultado'), 'resultado');
  assert.match(n.$('pr-resultado').textContent, /9 de 10 · 90%/);
  const s = n.w.RepertorioPractica.datos.pend[0];
  assert.equal(s.t, 'int-asc'); assert.ok(s.q.every(x => x[0].startsWith('ia:')));
  sinErrores(n); n.cerrar();
});

test('PRACTICAR (oído): acordes (un solo golpe de varias notas) y sonido que no carga', async () => {
  memoria.clear();
  const n = await navegador('');
  await abrirPractica(n);
  const audio = audioFalso(n);
  await empezarTema(n, 'acordes', 10, 3);
  assert.equal(audio.llamadas[0].length, 1); assert.ok(audio.llamadas[0][0].midis.length >= 3, 'las notas del acorde suenan juntas');
  assert.deepEqual([...n.d.querySelectorAll('#practica [data-op]')].map(b => b.title), ['Mayor 7ª', 'Dominante 7ª', 'Menor 7ª', 'Semidisminuido']);
  await sesionCompleta(n, 10, 0);
  await esperar(() => n.$('pr-resultado'), 'resultado');
  assert.match(n.$('pr-resultado').textContent, /10 de 10 · 100%/);
  [...n.d.querySelectorAll('#practica button')].find(b => b.textContent === 'Otro ejercicio').click();
  await esperar(() => n.d.querySelector('#practica [data-g="tipo"]'), 'vuelve a Oído');
  audioFalso(n, { falla: true });
  await empezarTema(n, 'int-arm', 10);
  await esperar(() => /No se pudo cargar el sonido/.test(n.$('pr-audio').textContent), 'aviso de sonido que no carga');
  await contestar(n, true);                                   // se puede seguir practicando
  assert.equal(n.w.RepertorioPractica.estadoSesion().hechas.length, 1);
  sinErrores(n); n.cerrar();
});

test('AUDIO compartido (RepertorioAudio) con un Tone simulado: espera al piano, programa las notas y cancela lo anterior', async () => {
  const n = await navegador('');
  const sonidos = [];
  class Instrumento {
    constructor(op = {}) { this.volume = { value: 0 }; this.op = op; if (op.onload) setTimeout(op.onload, 40); }
    connect() { return this; } toDestination() { return this; } releaseAll() {}
    triggerAttackRelease(freqs, dur, t, vel) { sonidos.push({ quien: this.op.urls ? 'piano' : 'respaldo', freqs, dur, vel }); }
  }
  n.w.Tone = { start: async () => {}, Frequency: m => ({ toFrequency: () => 440 * 2 ** ((m - 69) / 12) }), Sampler: Instrumento, Reverb: Instrumento, PolySynth: Instrumento, Synth: class {}, getContext: () => ({}) };
  const A = n.w.RepertorioAudio;
  assert.equal(A.esPiano(), false);
  await A.tocar([{ midis: [60], en: 10, dur: 1 }, { midis: [64, 67], en: 60, dur: 1.5 }]);
  assert.equal(A.esPiano(), true, 'esperó a que cargara el piano');
  await esperar(() => sonidos.length === 2, 'las dos notas programadas');
  assert.deepEqual(sonidos.map(x => x.quien), ['piano', 'piano']);
  assert.equal(sonidos[0].freqs.length, 1); assert.equal(sonidos[1].freqs.length, 2);
  assert.ok(Math.abs(sonidos[0].freqs[0] - 261.63) < 0.01, 'C4 = 261.63 Hz');
  sonidos.length = 0;
  A.tocar([{ midis: [60], en: 80 }]);                          // se pide una y, enseguida, otra: la primera se cancela
  await new Promise(r => setTimeout(r, 5));
  await A.tocar([{ midis: [72], en: 20 }]);
  await new Promise(r => setTimeout(r, 200));
  assert.equal(sonidos.length, 1, 'solo suena la última petición'); assert.ok(Math.abs(sonidos[0].freqs[0] - 523.25) < 0.01);
  sinErrores(n); n.cerrar();
});

test('PRACTICAR (armaduras y escalas): dibuja la armadura, acepta respuestas, explica los fallos y guarda la sesión', async () => {
  memoria.clear();
  const n = await navegador('');
  await abrirPractica(n);
  await empezarTema(n, 'arm', 10, 2);
  assert.equal(n.d.querySelectorAll('#practica svg.pentagrama').length, 1, 'se dibuja la armadura');
  assert.equal(n.d.querySelectorAll('#practica [data-op]').length, 9, 'nivel 2: 9 tonalidades mayores');
  assert.match(n.d.querySelector('.pr-pedido').textContent, /tonalidad mayor/);
  await contestar(n, false);
  assert.match(n.d.querySelector('.pr-feedback').textContent, /Era .*\(.*\).*dijiste/s);
  n.$('pr-sig').click();
  await esperar(() => n.w.RepertorioPractica.estadoSesion().fase === 'pregunta', 'siguiente');
  const opciones = n.w.Notacion.botones('arm', 2).opciones, p = pregunta(n);
  n.tecla(n.d, String(opciones.findIndex(o => o.id === p.respuesta.id) + 1));
  await esperar(() => n.w.RepertorioPractica.estadoSesion().hechas.length === 2, 'respuesta con el número');
  assert.equal(n.w.RepertorioPractica.estadoSesion().hechas[1][1], 1);
  sinErrores(n); n.cerrar();

  const n2 = await navegador('');
  await abrirPractica(n2);
  await empezarTema(n2, 'arm-num', 10);
  assert.equal(n2.d.querySelector('#practica svg'), null); assert.match(n2.d.querySelector('.pr-pedido').textContent, /¿Cuántas alteraciones lleva .+ mayor\?/);
  await contestar(n2, true); sinErrores(n2); n2.cerrar();

  const n3 = await navegador('');
  await abrirPractica(n3);
  await empezarTema(n3, 'escala', 10, 3);
  assert.match(n3.d.querySelector('.pr-pedido').textContent, /grado de .+ mayor/); assert.ok(n3.d.querySelector('[data-mod]'), 'con selector de alteración');
  await contestar(n3, true);
  await esperar(() => n3.w.RepertorioPractica.estadoSesion().fase === 'pregunta', 'siguiente');
  await contestar(n3, false);
  assert.match(n3.d.querySelector('.pr-feedback').textContent, /Era .*\(.* .*\).*dijiste/s);
  sinErrores(n3); n3.cerrar();
});

test('PRACTICAR (lecciones): cada tema tiene su botón, la lección se abre, vuelve y lleva directo al ejercicio', async () => {
  memoria.clear();
  const n = await navegador('');
  await abrirPractica(n);
  const temas = Object.keys(n.w.Notacion.TEMAS);
  for (const t of temas.filter(t => !OIDO_TEMAS[t])) assert.ok([...n.d.querySelectorAll(`[data-tema="${t}"] button`)].some(b => /Lección/.test(b.textContent)), 'sin botón de lección en ' + t);
  for (const t of temas.filter(t => OIDO_TEMAS[t])) { await irAOido(n, t); assert.ok([...n.d.querySelectorAll(`[data-tema="${t}"] button`)].some(b => /Lección/.test(b.textContent)), 'sin botón de lección en ' + t); }
  n.boton('← Practicar', n.$('practica')).click(); await esperar(() => n.$('pr-oido-ir'), 'menú');
  [...n.d.querySelectorAll('[data-tema="sol"] button')].find(b => /Lección/.test(b.textContent)).click();
  await esperar(() => n.$('pr-leccion'), 'lección abierta');
  assert.equal(n.$('pr-leccion').textContent, 'Clave de sol'); assert.equal(n.d.activeElement, n.$('pr-leccion'));
  assert.ok(n.d.querySelectorAll('#practica .pr-puntos li').length >= 3); assert.ok(n.d.querySelectorAll('#practica svg.pentagrama').length >= 1);
  [...n.d.querySelectorAll('#practica button')].find(b => /← Practicar/.test(b.textContent)).click();
  await esperar(() => n.d.querySelector('#practica .pr-tema'), 'vuelve a Practicar');
  await irAOido(n, 'int-desc');
  [...n.d.querySelectorAll('[data-tema="int-desc"] button')].find(b => /Lección/.test(b.textContent)).click();
  await esperar(() => n.$('pr-leccion'), 'lección de intervalos');
  assert.equal(n.d.querySelectorAll('#practica [data-practicar]').length, 3, 'una lección de intervalos con sus 3 ejercicios');
  n.d.querySelector('#practica [data-practicar="int-arm"]').click();
  await esperar(() => n.w.RepertorioPractica.estadoSesion()?.preg, 'empieza el ejercicio');
  assert.equal(n.w.RepertorioPractica.estadoSesion().tema, 'int-arm');
  sinErrores(n); n.cerrar();
});

test('PRACTICAR (sesión diaria): mezcla temas, se guarda por tema y termina al acabarse el tiempo; las estadísticas la reflejan', async () => {
  memoria.clear();
  const n = await navegador('');
  await abrirPractica(n); audioFalso(n);
  const P = n.w.RepertorioPractica;
  assert.equal(P.CFG.minutos, 15);
  n.$('pr-diaria-ir').click();
  await esperar(() => P.estadoSesion()?.preg, 'primera pregunta diaria');
  const vistos = new Set(); let respondidas = 0;
  for (let i = 0; i < 30; i++) {
    await esperar(() => P.estadoSesion()?.preg && P.estadoSesion().fase === 'pregunta', 'siguiente pregunta');
    vistos.add(P.estadoSesion().tema);
    assert.match(n.d.querySelector('#practica .cbarra').textContent, /Diaria · \d+:\d\d · \d+/);
    await contestar(n, i % 4 !== 0); respondidas++;
    if (P.estadoSesion()?.fase === 'feedback' && n.$('pr-sig')) n.$('pr-sig').click();
  }
  assert.ok(vistos.size >= 4, 'se mezclan temas: ' + [...vistos]);
  await esperar(() => P.estadoSesion()?.preg && P.estadoSesion().fase === 'pregunta', 'última pregunta');
  P.CFG.minutos = 0;                                           // se acaba el tiempo: tras esta respuesta, termina
  await contestar(n, true); respondidas++;
  if (P.estadoSesion()?.fase === 'feedback' && n.$('pr-sig')) n.$('pr-sig').click();
  await esperar(() => n.$('pr-resultado'), 'resultado');
  assert.match(n.$('pr-resultado').textContent, new RegExp(`de ${respondidas} ·`));
  assert.ok(n.d.querySelector('#practica .parte h3') && /Por tema/.test(n.d.querySelector('#practica').textContent));
  const pend = P.datos.pend;
  assert.ok(pend.length >= vistos.size && pend.every(s => n.w.Notacion.TEMAS[s.t]), 'una sesión guardada por cada tema que salió');
  assert.equal(pend.reduce((x, s) => x + s.n, 0), respondidas); assert.equal(new Set(pend.map(s => s.id)).size, pend.length);
  // estadísticas
  [...n.d.querySelectorAll('#practica button')].find(b => /Otro ejercicio/.test(b.textContent)).click();
  await esperar(() => n.$('pr-stats-ir'), 'inicio'); n.$('pr-stats-ir').click();
  await esperar(() => n.$('pr-stats'), 'estadísticas');
  const txt = n.$('practica').textContent;
  assert.match(n.$('pr-stats').textContent, new RegExp(`^${respondidas} preguntas ·`)); assert.match(txt, /Últimos 7 días/); assert.match(txt, /Por tema/);
  // "Puntos débiles" solo sale si algún ejercicio tuvo 3 o más intentos con menos de 80 % de aciertos; con preguntas al azar eso no siempre pasa
  // (por eso esta prueba fallaba a veces): se comprueba que la pantalla coincide con lo que calcula la lógica, sea cual sea el azar.
  const hayDebiles = n.w.Notacion.debiles(n.w.Notacion.estadisticas(P.todas()), 8).length > 0;
  assert.equal(/Puntos débiles/.test(txt), hayDebiles, 'Puntos débiles aparece exactamente cuando hay ejercicios débiles');
  // diseño nuevo: 4 tarjetas, 7 barras (la última es hoy, con las preguntas respondidas) y una barra de acierto por cada tema practicado
  const tarjetas = [...n.d.querySelectorAll('#practica .est-tarjeta')].map(t => t.textContent);
  assert.equal(tarjetas.length, 4); assert.match(tarjetas[0], new RegExp(`^${respondidas}hoy$`)); assert.match(tarjetas[2], /^\d+%aciertos$/);
  const cols = n.d.querySelectorAll('#practica .est-col');
  assert.equal(cols.length, 7); assert.ok(cols[6].classList.contains('hoy')); assert.equal(cols[6].querySelector('i').textContent, String(respondidas));
  assert.ok(n.d.querySelectorAll('#practica .est-medidor').length >= 1 && n.d.querySelector('#practica .est-medidor').getAttribute('aria-label').startsWith('Acierto reciente'));
  [...n.d.querySelectorAll('#practica button')].find(b => /← Practicar/.test(b.textContent)).click();
  await esperar(() => n.d.querySelector('#practica .pr-tema'), 'vuelve a Practicar');
  sinErrores(n); n.cerrar();

  const v = await navegador('');                               // sin historial: las estadísticas lo dicen y no fallan
  await abrirPractica(v); v.$('pr-stats-ir').click();
  await esperar(() => v.$('pr-stats'), 'estadísticas vacías'); assert.equal(v.$('pr-stats').textContent, 'Aún no hay práctica');
  sinErrores(v); v.cerrar();
});

test('PRACTICAR: Atrás desde una sesión, una lección o las estadísticas vuelve al menú de Practicar y recuerda dónde estabas', async () => {
  memoria.clear();
  const n = await navegador('');
  const caja = await abrirPractica(n);
  const alMenu = () => esperar(() => n.$('pr-diaria') && !n.$('practica').hidden, 'el menú de Practicar');
  caja.scrollTop = 240;
  [...caja.querySelectorAll('[data-tema="fa"] button')].find(b => /Empezar · 10/.test(b.textContent)).click();
  await esperar(() => n.w.RepertorioPractica.estadoSesion()?.preg, 'sesión');
  n.w.history.back(); await alMenu();
  assert.equal(n.w.RepertorioPractica.estadoSesion(), null, 'la sesión terminó');
  assert.equal(caja.scrollTop, 240, 'vuelves al mismo lugar del menú, no arriba del todo');
  caja.querySelector('.b-leccion').click();
  await esperar(() => n.$('pr-leccion'), 'lección');
  n.w.history.back(); await alMenu();
  assert.equal(caja.scrollTop, 240);
  n.$('pr-stats-ir').click(); await esperar(() => n.$('pr-stats'), 'estadísticas');
  n.w.history.back(); await alMenu();
  assert.equal(n.$('practica').hidden, false, 'Practicar sigue abierto');
  n.w.history.back();
  await esperar(() => n.$('practica').hidden, 'desde el menú, Atrás sí sale de Practicar');
  assert.equal(n.$('app').inert, false);
  sinErrores(n); n.cerrar();
});



// Estas pruebas reemplazan los datos del almacén falso: van al final para no alterar a las demás.
const sembrar = lista => memoria.set('repertorio/canciones.json', { texto: JSON.stringify({ version: 2, nombre: 'EarPiano', intro: '', canciones: lista.map(([t, tono, ...partes], i) => ({ id: 'id' + i + 'x' + t.length, titulo: t, artista: 'Artista ' + i, tono, partes: partes.map(([nombre, prog]) => ({ nombre, tono: '', prog, letra: '', pista: '' })) })) }), etag: '"e0"' });

test('CANCIÓN: canciones con la misma progresión, clickeables, con "Volver a" y sin callejón sin salida', async () => {
  memoria.clear();
  sembrar([
    ['Aleluya', 'G', ['Verso', 'G D Em C'], ['Puente', 'C G Am F']],
    ['Brillas', 'C', ['Coro', 'C G Am F']],
    ['Cristo', 'D', ['Verso', 'Bm G D A']],
    ['Distinta', 'G', ['Verso', 'G C D G']],
    ['Vacía', 'G'],
  ]);
  const n = await navegador();
  const { d, $, tecla } = n;
  await esperar(() => d.querySelectorAll('#lista .fila').length === 5, 'las 5 canciones');
  const fila = t => [...d.querySelectorAll('#lista .fila .abrir')].find(b => b.querySelector('.t').textContent === t);
  const caja = $('cancion');
  fila('Aleluya').click();
  await esperar(() => !caja.hidden, 'abrir Aleluya');

  const rel = caja.querySelector('.rel');
  assert.ok(rel, 'hay canciones con la misma progresión');
  const filas = [...rel.querySelectorAll('.fila')];
  assert.deepEqual(filas.map(f => f.querySelector('.t').textContent), ['Brillas', 'Cristo'], 'las iguales primero, luego las del mismo ciclo; Distinta y Vacía no salen');
  assert.match(filas[0].textContent, /Coro · I V vi IV/); assert.doesNotMatch(filas[0].textContent, /mismo ciclo/);
  assert.match(filas[1].textContent, /Verso · vi IV I V · mismo ciclo/);
  assert.equal(rel.querySelector('.rel-mas'), null, 'con pocas no hay botón "Ver las"');
  assert.equal(caja.querySelector('.volver-rel'), null, 'aún no vienes de otra canción');

  filas[0].querySelector('.abrir').click();
  await esperar(() => caja.getAttribute('aria-label') === 'Brillas', 'saltar a Brillas');
  assert.match(caja.querySelector('.volver-rel').textContent, /Volver a «Aleluya»/);
  assert.deepEqual([...caja.querySelectorAll('.rel .fila .t')].map(x => x.textContent).sort(), ['Aleluya', 'Cristo'], 'desde Brillas se ven las demás: no hay callejón sin salida');
  assert.equal(caja.scrollTop, 0);

  [...caja.querySelectorAll('.rel .fila .abrir')].find(b => b.textContent.includes('Cristo')).click();
  await esperar(() => caja.getAttribute('aria-label') === 'Cristo', 'saltar a Cristo');
  caja.querySelector('.volver-rel').click();
  await esperar(() => caja.getAttribute('aria-label') === 'Brillas', 'volver a Brillas');
  caja.querySelector('.volver-rel').click();
  await esperar(() => caja.getAttribute('aria-label') === 'Aleluya', 'volver a Aleluya');
  assert.equal(caja.querySelector('.volver-rel'), null, 'ya no hay a dónde volver');

  tecla(d, 'Escape');
  await esperar(() => caja.hidden || caja.classList.contains('oculta'), 'Esc cierra todo de una vez');
  fila('Brillas').click(); await esperar(() => !caja.hidden, 'abrir Brillas desde la lista');
  assert.equal(caja.querySelector('.volver-rel'), null, 'al abrir desde la lista no arrastra el camino anterior');
  tecla(d, 'Escape');

  fila('Distinta').click(); await esperar(() => !caja.hidden, 'abrir Distinta');
  assert.equal(caja.querySelector('.rel'), null, 'sin canciones iguales no se muestra la sección vacía');
  tecla(d, 'Escape');
  fila('Vacía').click(); await esperar(() => !caja.hidden, 'abrir Vacía');
  assert.equal(caja.querySelector('.rel'), null);
  sinErrores(n); n.cerrar();
});

test('CANCIÓN: con muchas canciones iguales se muestran 3 y "Ver las N" abre el resto', async () => {
  memoria.clear();
  sembrar(['A', 'B', 'C', 'D', 'E', 'F'].map((t, i) => ['Canción ' + t, ['G', 'C', 'D', 'A', 'E', 'F'][i], ['Coro', ['G D Em C', 'C G Am F', 'D A Bm G', 'A E F#m D', 'E B C#m A', 'F C Dm Bb'][i]]]));
  const n = await navegador();
  const { d, $ } = n;
  await esperar(() => d.querySelectorAll('#lista .fila').length === 6, 'las 6 canciones');
  d.querySelector('#lista .fila .abrir').click();
  const caja = $('cancion'); await esperar(() => !caja.hidden, 'abrir una');
  const visibles = () => [...caja.querySelectorAll('.rel .fila')].filter(f => !f.hidden).length;
  assert.equal(caja.querySelectorAll('.rel .fila').length, 5); assert.equal(visibles(), 3);
  const mas = caja.querySelector('.rel-mas');
  assert.equal(mas.textContent, 'Ver las 5'); assert.equal(mas.getAttribute('aria-expanded'), 'false');
  mas.click(); assert.equal(visibles(), 5); assert.equal(mas.textContent, 'Ver menos'); assert.equal(mas.getAttribute('aria-expanded'), 'true');
  mas.click(); assert.equal(visibles(), 3);
  sinErrores(n); n.cerrar();
});

test('PRACTICAR · Progresiones: el nombre de la canción abre la canción encima, y Esc o atrás vuelve al reto sin salir de Practicar', async () => {
  memoria.clear();
  sembrar([['Aleluya', 'G', ['Coro', 'G D Em C']], ['Brillas', 'C', ['Coro', 'C G Am F']]]);
  const n = await navegador();
  const { d, $, tecla, w } = n;
  await esperar(() => d.querySelectorAll('#lista .fila').length === 2, 'las 2 canciones');
  const pr = await abrirPractica(n);
  pr.querySelector('#pr-progs-ir').click();
  await esperar(() => $('pg-empezar-5') && !$('pg-empezar-5').disabled, 'menú de progresiones');
  $('pg-empezar-5').click();
  await esperar(() => $('pg-toque'), 'primer reto');
  assert.equal($('pg-abrir'), null, 'antes de ver la respuesta no se muestra de qué canción es');
  $('pg-toque').click();
  await esperar(() => $('pg-abrir'), 'respuesta revelada');
  const titulo = $('pg-revela').textContent.match(/Es «([^»]+)»/)[1];
  assert.equal($('pg-abrir').textContent, 'Abrir «' + titulo + '»');
  $('pg-abrir').click();
  const caja = $('cancion');
  await esperar(() => !caja.hidden && caja.getAttribute('aria-label') === titulo, 'se abre ' + titulo);
  tecla(d, 'Escape');
  await esperar(() => caja.hidden, 'Esc cierra la canción');
  await new Promise(r => setTimeout(r, 400));
  assert.equal(pr.hidden, false, 'Practicar sigue abierto');
  assert.ok($('pg-revela'), 'y el reto sigue en pantalla, con su respuesta');
  assert.ok(w.RepertorioApp.cerroCancionEn > 0);
  sinErrores(n); n.cerrar();
});

test('TEORÍA · Círculo de quintas: se elige una tonalidad tocando, sus 6 acordes marcados con número romano, relativa menor y teclado', async () => {
  const n = await navegador();
  const { d, $, boton, tecla } = n;
  const btn = $('teoria-btn'); btn.focus(); btn.click();
  const t = $('teoria');
  await esperar(() => !t.hidden && boton('Círculo', t), 'pestaña Círculo');
  boton('Círculo', t).click();
  await esperar(() => t.querySelector('svg.cq'), 'se dibuja el círculo');
  const sectores = [...t.querySelectorAll('.cq-s')];
  assert.equal(sectores.length, 24, '12 mayores y 12 menores');
  assert.equal(t.querySelectorAll('.cq-M').length, 12); assert.equal(t.querySelectorAll('.cq-m').length, 12);
  assert.ok(sectores.every(g => g.getAttribute('role') === 'button' && g.getAttribute('tabindex') === '0' && g.getAttribute('aria-label')), 'todos son botones con nombre');
  const sel = () => [...t.querySelectorAll('.cq-s.sel')].map(g => g.getAttribute('aria-label'));
  const vec = () => [...t.querySelectorAll('.cq-s.vec')].map(g => g.getAttribute('aria-label')).sort();
  assert.deepEqual(sel(), ['C mayor']); assert.deepEqual(vec(), ['A menor', 'D menor', 'E menor', 'F mayor', 'G mayor']);
  const romanos = () => Object.fromEntries([...t.querySelectorAll('.cq-s')].filter(g => g.querySelector('.cq-r')).map(g => [g.getAttribute('aria-label'), g.querySelector('.cq-r').textContent]));
  assert.deepEqual(romanos(), { 'F mayor': 'IV', 'C mayor': 'I', 'G mayor': 'V', 'D menor': 'ii', 'A menor': 'vi', 'E menor': 'iii' }, 'los 6 acordes de C mayor, con su número romano');
  assert.equal(t.querySelectorAll('.cq-r').length, 6, 'solo los 6 acordes llevan número');
  assert.equal(t.querySelector('.cq-c').textContent, 'C'); assert.equal(t.querySelector('.cq-c2').textContent, '0');
  assert.match(t.textContent, /Sin alteraciones/);

  // Tocar G mayor (una quinta arriba): 1 sostenido, vecinas C y D, relativa Em
  t.querySelector('[aria-label="G mayor"]').dispatchEvent(new n.w.Event('click', { bubbles: true }));
  await esperar(() => sel()[0] === 'G mayor', 'se elige G');
  assert.deepEqual(vec(), ['A menor', 'B menor', 'C mayor', 'D mayor', 'E menor']);   // G mayor: IV V arriba; ii vi iii abajo
  assert.equal(t.querySelector('.cq-c2').textContent, '1♯');
  assert.match(t.textContent, /Relativa: Em/);
  // Menos texto: lo largo de antes ya no está y lo menos usado queda plegado en "Más" (recordando si lo abres)
  for (const largo of [/Paralela/, /Una quinta arriba/, /T = tónica/, /Toca una tonalidad: afuera/]) assert.doesNotMatch(t.textContent, largo, String(largo));
  assert.match(t.textContent, /Toca una tonalidad · se iluminan sus 6 acordes/);
  assert.equal(t.querySelectorAll('.cq-arco').length, 12, 'franja de color en las 12 mayores'); assert.ok(t.querySelector('.cq-centro'));
  const mas = t.querySelector('details.cq-mas');
  assert.ok(mas && !mas.open && mas.querySelector('summary').textContent === 'Más', 'Más plegado'); assert.match(mas.textContent, /Dominantes secundarios/);
  mas.open = true; mas.dispatchEvent(new n.w.Event('toggle'));
  t.querySelector('[aria-label="D mayor"]').dispatchEvent(new n.w.Event('click', { bubbles: true }));
  await esperar(() => /D mayor/.test(t.querySelector('h2').textContent), 'D mayor');
  assert.equal(t.querySelector('details.cq-mas').open, true, 'si lo abriste, sigue abierto al cambiar de tonalidad');
  t.querySelector('[aria-label="G mayor"]').dispatchEvent(new n.w.Event('click', { bubbles: true }));
  await esperar(() => /G mayor/.test(t.querySelector('h2').textContent), 'G mayor otra vez');
  assert.ok(boton('▶ I–IV–V–I', t), 'sigue habiendo sonido');
  assert.ok(t.querySelector('svg.teclado'), 'y el teclado con las notas');

  // Un bemol: F mayor está a la izquierda de C (IV); con teclado (Enter) sobre su sector
  const f = t.querySelector('[aria-label="F mayor"]');
  tecla(f, 'Enter');
  await esperar(() => sel()[0] === 'F mayor', 'Enter elige F');
  assert.equal(t.querySelector('.cq-c2').textContent, '1♭');
  assert.deepEqual(vec(), ['A menor', 'B bemol mayor', 'C mayor', 'D menor', 'G menor']);

  // Relativa menor (anillo de adentro): F♯m comparte armadura con A mayor (3 sostenidos)
  t.querySelector('[aria-label="F sostenido menor"]').dispatchEvent(new n.w.Event('click', { bubbles: true }));
  await esperar(() => sel()[0] === 'F sostenido menor', 'se elige F♯m');
  assert.equal(t.querySelector('.cq-c2').textContent, '3♯'); assert.equal(t.querySelector('.cq-c').textContent, 'F♯m');
  assert.deepEqual(vec(), ['A mayor', 'B menor', 'C sostenido menor', 'D mayor', 'E mayor']);
  assert.deepEqual(romanos(), { 'D mayor': 'VI', 'A mayor': 'III', 'E mayor': 'VII', 'B menor': 'iv', 'F sostenido menor': 'i', 'C sostenido menor': 'v' }, 'en menor: i iv v abajo; III VI VII arriba');
  assert.match(t.textContent, /Relativa: A mayor/);

  // Otra pestaña y de vuelta: el círculo conserva la tonalidad
  boton('Acordes', t).click();
  await esperar(() => !t.querySelector('svg.cq'), 'sale del círculo');

  // Extremos del círculo: 6 sostenidos (F♯) y 5 bemoles (D♭); D♯m = 6 sostenidos
  boton('Círculo', t).click();
  await esperar(() => t.querySelector('svg.cq'), 'otra vez el círculo');
  t.querySelector('[aria-label="D sostenido menor"]').dispatchEvent(new n.w.Event('click', { bubbles: true }));
  await esperar(() => sel()[0] === 'D sostenido menor', 'D♯m');
  assert.equal(t.querySelector('.cq-c2').textContent, '6♯');
  t.querySelector('[aria-label="D bemol mayor"]').dispatchEvent(new n.w.Event('click', { bubbles: true }));
  await esperar(() => sel()[0] === 'D bemol mayor', 'D♭');
  assert.equal(t.querySelector('.cq-c2').textContent, '5♭');
  sinErrores(n); n.cerrar();
});

test('TIMERPIANO: llega con una sesión, avisa, no se repite, se ve en Estadísticas y la fila abre TimerPiano con el plan', async () => {
  memoria.clear();
  const h = new Date(), f = `${h.getFullYear()}-${String(h.getMonth() + 1).padStart(2, '0')}-${String(h.getDate()).padStart(2, '0')}`;
  const hash = `#timer=abc123def456.${f}.300-120-0-60`;
  let n = await navegador(hash);
  await esperar(() => n.$('aviso-timer'), 'aviso de TimerPiano');
  assert.equal(n.$('aviso-timer').textContent, 'TimerPiano: se sumaron 8 min a tu práctica.');
  assert.equal(n.w.location.hash, '', 'la dirección queda limpia (recargar no lo repite)');
  assert.equal(JSON.parse(n.w.localStorage.getItem('repertorio-timer-v1')).ses.length, 1);
  n.$('aviso-timer').click(); assert.equal(n.$('aviso-timer'), null, 'un toque cierra el aviso');

  n.w.location.hash = hash;                                    // el mismo enlace otra vez (con la página abierta): no se suma de nuevo
  await esperar(() => n.$('aviso-timer'), 'aviso repetido');
  assert.equal(n.$('aviso-timer').textContent, 'Esa práctica de TimerPiano ya estaba guardada.');
  assert.equal(JSON.parse(n.w.localStorage.getItem('repertorio-timer-v1')).ses.length, 1);
  n.$('aviso-timer').click();
  n.w.location.hash = '#timer=roto';                           // enlace dañado: avisa y no guarda nada
  await esperar(() => n.$('aviso-timer'), 'aviso de enlace roto');
  assert.match(n.$('aviso-timer').textContent, /No pude leer/); assert.equal(n.w.location.hash, '');
  assert.equal(JSON.parse(n.w.localStorage.getItem('repertorio-timer-v1')).ses.length, 1);
  n.$('aviso-timer').click();

  await abrirPractica(n);
  assert.equal(n.$('pr-timer'), null, 'TimerPiano ya no tiene fila en Herramientas');
  n.$('pr-stats-ir').click();
  await esperar(() => n.$('pr-timer-stats'), 'tarjeta de TimerPiano en Estadísticas');
  const tarjeta = n.$('pr-timer-stats').textContent;
  assert.match(tarjeta, /Hoy: 8 min · 7 días: 8 min · Racha: 1 día/);
  assert.match(tarjeta, /Solfeo5 min/); assert.match(tarjeta, /Hanon2 min/); assert.match(tarjeta, /John Thompson1 min/); assert.doesNotMatch(tarjeta, /Canción a oído/);
  sinErrores(n); n.cerrar();

  memoria.clear();                                             // sin sesiones de TimerPiano: la fila sugiere y no hay tarjeta
  n = await navegador('');
  await abrirPractica(n);
  n.$('pr-stats-ir').click(); await esperar(() => n.$('pr-stats'), 'estadísticas vacías');
  assert.equal(n.$('pr-timer-stats'), null);
  sinErrores(n); n.cerrar();
});

test('PRACTICAR · menú ordenado: la tarjeta de hoy, Retos y Herramientas arriba; los temas sueltos plegados (y se recuerda si los abres); sin línea de atajos', async () => {
  memoria.clear();
  const n = await navegador('');
  await abrirPractica(n);
  const grupos = [...n.d.querySelectorAll('#practica h2.pr-grupo')].map(h => h.textContent);
  assert.deepEqual(grupos.slice(0, 2), ['Retos', 'Herramientas']);
  assert.ok(n.$('pr-diaria') && n.$('pr-diaria-ir') && n.$('pr-stats-ir'), 'la tarjeta de hoy trae Sesión diaria y Estadísticas (sin título "Hoy" aparte ni párrafo largo)');
  assert.ok(n.$('pr-diaria').compareDocumentPosition(n.$('pr-g-retos')) & 4, 'la tarjeta de hoy va antes que Retos');
  assert.equal(n.$('pr-timer'), null, 'TimerPiano ya no está en Herramientas'); assert.equal(n.$('pr-reconocer'), null); assert.equal(n.$('pr-escalas'), null);
  assert.ok(n.$('pr-g-retos').contains(n.$('pr-oido')), 'Oído está en Retos'); assert.equal(n.$('pr-ritmo'), null, 'el dictado rítmico va dentro de Oído');
  const temas = n.$('pr-g-temas');
  assert.equal(temas.tagName, 'DETAILS'); assert.equal(temas.open, false, 'plegado al entrar'); assert.equal(temas.querySelector('summary').textContent, 'Ejercicios por tema');
  assert.ok(temas.querySelector('[data-tema="sol"]'), 'los temas siguen ahí dentro'); assert.equal(temas.querySelector('[data-tema="int-asc"]'), null, 'el oído tiene su propia pantalla');
  assert.doesNotMatch(n.$('practica').textContent, /Atajos:/);
  temas.open = true; temas.dispatchEvent(new n.w.Event('toggle'));
  n.$('pr-stats-ir').click(); await esperar(() => n.$('pr-stats'), 'estadísticas');
  n.boton('← Practicar', n.$('practica')).click(); await esperar(() => n.$('pr-g-temas'), 'vuelve al menú');
  assert.equal(n.$('pr-g-temas').open, true, 'sigue abierto si lo habías abierto');
  sinErrores(n); n.cerrar();
});

test('ENCABEZADO: el nombre del sitio sale en la pestaña junto al de la app, el logo es la corchea y el aviso sin conexión dice "último cambio"', async () => {
  memoria.clear(); sembrar([['Aquí estás', 'A', ['Coro', 'A E F#m D']]]);
  const doc = JSON.parse(memoria.get('repertorio/canciones.json').texto); doc.nombre = 'Zaenlly'; doc.intro = 'Santo sea Jesús'; doc.actualizado = '8 de noviembre de 2026';
  memoria.set('repertorio/canciones.json', { texto: JSON.stringify(doc), etag: '"e1"' });
  const n = await navegador('');
  await esperar(() => n.$('titulo').textContent === 'Zaenlly', 'nombre del sitio');
  assert.equal(n.d.title, 'Zaenlly · EarPiano'); assert.equal(n.d.querySelector('header .logo').tagName.toLowerCase(), 'img', 'el logo es el ícono de la app (icono.svg), no una letra'); assert.equal(n.$('intro').textContent, 'Santo sea Jesús');
  n.cerrar();
  memoria.clear(); sembrar([['Aquí estás', 'A', ['Coro', 'A E F#m D']]]);                 // sin nombre propio: solo el de la app
  const m = await navegador('');
  await esperar(() => m.d.querySelectorAll('#lista .fila').length === 1, 'lista');
  assert.equal(m.d.title, 'EarPiano'); assert.equal(m.$('titulo').textContent, 'EarPiano');
  m.cerrar();
});

test('DATOS GUARDADOS: dañados, de versiones viejas o con tipos raros no rompen la página ni Practicar', async () => {
  memoria.clear(); sembrar([['Aleluya', 'G', ['Coro', 'G D Em C']]]);
  const RAROS = [null, 7, true, 'texto', '{"servidor":[', [], [1, 2, 3], {}, { servidor: 5, pend: 'x', apartadas: {} }, { servidor: [null, 3, {}], pend: [{ id: 1 }], apartadas: [null] }, { nivel: 5 }, { nivel: [1] }, { nivel: { sol: 'a', fa: null, xx: 9 } }];
  for (const clave of ['repertorio-practica-v1', 'repertorio-practica-pref', 'repertorio-retos-v1', 'repertorio-timer-v1']) for (const v of RAROS) {
    const n = await navegador('', { antes: w => w.localStorage.setItem(clave, typeof v === 'string' ? v : JSON.stringify(v)) });
    await abrirPractica(n);
    n.$('pr-stats-ir').click(); await esperar(() => n.$('pr-stats'), 'estadísticas con ' + clave);
    assert.deepEqual(n.errores, [], `${clave} = ${JSON.stringify(v)}\n` + n.errores.join('\n'));
    n.cerrar();
  }
});

test('NIVELES GUARDADOS: los de antes de quitar los niveles fáciles se convierten y los que ya no existen se corrigen', async () => {
  memoria.clear();
  const nivelEn = (n, tema) => n.d.querySelector(`[data-tema="${tema}"] [aria-pressed="true"]`)?.textContent.trim().split(' ')[0];
  // sin versión = de antes: sol 5 -> 2, que ya no existe y pasa al nivel más alto (1); intervalos 4 (todos) -> 3; intervalos 1 se queda en 1; fa no cambia; un tema que no existe se descarta
  let n = await navegador('', { antes: w => w.localStorage.setItem('repertorio-practica-pref', JSON.stringify({ nivel: { sol: 5, 'int-asc': 4, 'int-desc': 1, fa: 3, xx: 2 } })) });
  await abrirPractica(n);
  { const sol = nivelEn(n, 'sol'), fa = nivelEn(n, 'fa'), a = await nivelOido(n, 'int-asc'), d = await nivelOido(n, 'int-desc'); assert.deepEqual([sol, a, d, fa], ['1', '3', '1', '3']); }
  assert.deepEqual(JSON.parse(n.w.localStorage.getItem('repertorio-practica-pref')), { v: 2, nivel: { sol: 1, 'int-asc': 3, 'int-desc': 1, fa: 3 } }, 'se guarda ya convertido (y una sola vez)');
  sinErrores(n); n.cerrar();
  // ya convertidas (v: 2) no se vuelven a bajar; las que se salen del rango pasan al nivel más alto; las raras vuelven al 1
  n = await navegador('', { antes: w => w.localStorage.setItem('repertorio-practica-pref', JSON.stringify({ v: 2, nivel: { sol: 2, 'int-asc': 99, fa: 'x', 'int-arm': 2.5 } })) });
  await abrirPractica(n);
  { const sol = nivelEn(n, 'sol'), fa = nivelEn(n, 'fa'), a = await nivelOido(n, 'int-asc'), m = await nivelOido(n, 'int-arm'); assert.deepEqual([sol, a, fa, m], ['1', '3', '1', '1']); }
  // y se puede practicar de verdad en esos niveles (sol 1 con líneas adicionales, intervalos 3 con todos)
  n.boton('← Practicar', n.$('practica')).click(); await esperar(() => n.$('pr-diaria'), 'vuelve al menú');
  await empezarTema(n, 'sol', 10);
  assert.ok(n.w.RepertorioPractica.estadoSesion().preg, 'sale una pregunta de sol'); n.w.history.back();
  await esperar(() => n.$('pr-diaria'), 'vuelve al menú');
  await empezarTema(n, 'int-asc', 10);
  assert.ok(n.w.RepertorioPractica.estadoSesion().preg, 'sale un intervalo');
  assert.deepEqual(n.errores, [], n.errores.join('\n')); n.cerrar();
});

test('TEORÍA · Escalas: 12 tónicas (una por tono), nombre más limpio, 5 otras escalas útiles y solo el crédito del piano', async () => {
  const n = await navegador();
  const { $, boton } = n;
  const btn = $('teoria-btn'); btn.focus(); btn.click();
  const t = $('teoria');
  await esperar(() => !t.hidden && boton('Eólico', t), 'pestaña Escalas');
  for (const x of ['C', 'Db', 'D', 'Eb', 'E', 'F', 'F#', 'G', 'Ab', 'A', 'Bb', 'B']) assert.ok(boton(x, t), 'tónica ' + x);
  for (const x of ['C#', 'Gb', 'D#', 'G#', 'A#']) assert.equal(boton(x, t), undefined, 'sin nombres repetidos: ' + x);

  // Ab eólico llevaría 7 bemoles: se escribe G♯ eólico (5 sostenidos) y se avisa
  boton('Ab', t).click();
  boton('Eólico', t).click();
  await esperar(() => /G# eólico/.test(t.querySelector('h2').textContent), 'G# eólico');
  assert.match(t.textContent, /Se escribe G♯ y no A♭/);
  boton('Jónico', t).click();
  await esperar(() => /Ab jónico/.test(t.querySelector('h2').textContent), 'Ab jónico se queda como Ab');
  assert.doesNotMatch(t.textContent, /Se escribe/);

  // Otras escalas: solo las 5 que se usan, en español, sin lista de 90 nombres en inglés
  assert.equal(t.querySelector('select[aria-label="Otras escalas"]'), null);
  for (const x of ['Pentatónica mayor', 'Pentatónica menor', 'Blues', 'Menor armónica', 'Menor melódica']) assert.ok(boton(x, t), x);
  boton('Pentatónica menor', t).click();
  await esperar(() => /pentatónica menor/.test(t.querySelector('h2').textContent), 'pentatónica menor');
  boton('Blues', t).click();
  await esperar(() => /blues/.test(t.querySelector('h2').textContent), 'blues');

  // Una tónica que viene del círculo con otro nombre (G♯) marca su botón (Ab)
  boton('Círculo', t).click();
  await esperar(() => t.querySelector('svg.cq'), 'círculo');
  t.querySelector('[aria-label="G sostenido menor"]').dispatchEvent(new n.w.Event('click', { bubbles: true }));
  await esperar(() => t.querySelector('.cq-s.sel[aria-label="G sostenido menor"]'), 'G♯m');
  boton('Escalas y modos', t).click();
  await esperar(() => boton('Eólico', t), 'vuelve a Escalas');
  assert.equal(boton('Ab', t).getAttribute('aria-pressed'), 'true', 'el botón del mismo tono queda marcado');

  // Crédito: solo lo que exige la licencia del piano
  assert.match(t.textContent, /Salamander Grand Piano de Alexander Holm/); assert.match(t.textContent, /CC BY 3\.0/);
  assert.doesNotMatch(t.textContent, /librería Tonal|Tone\.js/);
  sinErrores(n); n.cerrar();
});

test('EDITOR · Copia de seguridad: el archivo lleva la fecha y Ajustes recuerda cuándo fue la última', async () => {
  memoria.clear();
  sembrar([['Aleluya', 'G', ['Coro', 'G D | Em C']]]);
  const n = await navegador('?editar');
  const { d, $, escribir, boton, w } = n;
  const pass = await esperar(() => d.querySelector('.capa input[type=password]'), 'ventana de contraseña');
  escribir(pass, process.env.ADMIN_PASSWORD); boton('Entrar').click();
  await esperar(() => !d.querySelector('.capa'), 'entrada');
  const bajadas = [];
  w.URL.createObjectURL = blob => { bajadas.push(blob); return 'blob:prueba'; };
  w.URL.revokeObjectURL = () => {};
  const clic = w.HTMLAnchorElement.prototype.click;
  let nombre = '';
  w.HTMLAnchorElement.prototype.click = function () { nombre = this.download; };
  boton('Ajustes').click();
  await esperar(() => $('copia-ultima'), 'Ajustes');
  assert.match($('copia-ultima').textContent, /Aún no has descargado una copia/);
  boton('Descargar copia').click();
  const hoy = new Date().toLocaleDateString('en-CA');
  assert.equal(nombre, 'repertorio-copia-' + hoy + '.json');
  assert.equal(bajadas.length, 1);
  const copia = JSON.parse(await bajadas[0].text());
  assert.equal(copia.canciones.length, 1); assert.equal(copia.canciones[0].titulo, 'Aleluya');
  assert.match($('copia-ultima').textContent, /Última copia descargada en este dispositivo: hoy \(\d{4}-\d{2}-\d{2}\)\./);
  assert.doesNotMatch($('copia-ultima').textContent, /Ya pasó más de un mes/);
  // Con una copia vieja, avisa
  w.localStorage.setItem('repertorio-ultima-copia', JSON.stringify('2020-01-01'));
  d.querySelector('.capa-t button').click();
  boton('Ajustes').click();
  await esperar(() => /Ya pasó más de un mes/.test(($('copia-ultima') || { textContent: '' }).textContent), 'aviso de copia vieja');
  w.HTMLAnchorElement.prototype.click = clic;
  sinErrores(n); n.cerrar();
});

test('CANCIÓN · Nashville: Letras, Romanos o Números; el acorde sigue en el chip y la elección se recuerda', async () => {
  memoria.clear();
  sembrar([['Aleluya', 'G', ['Verso', 'G D Em C'], ['Puente', 'C G Am F']], ['Sola', 'Am', ['Coro', 'Am F C G']], ['Vacía', 'G']]);
  const n = await navegador();
  const { d, $, w } = n;
  await esperar(() => d.querySelectorAll('#lista .fila').length === 3, 'las 3 canciones');
  const fila = t => [...d.querySelectorAll('#lista .fila .abrir')].find(b => b.querySelector('.t').textContent === t);
  const caja = $('cancion');
  const abrir = async t => { fila(t).click(); await esperar(() => !caja.hidden && caja.querySelector('.ccuerpo'), 'se abre ' + t); };
  await abrir('Vacía');
  assert.equal(caja.querySelector('.n-sel'), null, 'sin acordes no hay selector');
  caja.querySelector('.cbarra button').click();
  await esperar(() => caja.hidden, 'cerrada');
  await abrir('Aleluya');
  const cuerpo = () => caja.querySelector('.ccuerpo');
  const pastillas = [...caja.querySelectorAll('.n-sel button')];
  assert.deepEqual(pastillas.map(b => b.textContent), ['Letras', 'Romanos', 'Números']);
  assert.match(cuerpo().className, /n-letras/); assert.equal(pastillas[0].getAttribute('aria-pressed'), 'true');
  const chips = () => [...caja.querySelectorAll('.parte')[0].querySelectorAll('.chip')];
  assert.deepEqual(chips().map(c => c.querySelector('b').textContent), ['G', 'D', 'Em', 'C']);
  assert.deepEqual(chips().map(c => c.querySelector('.rom').textContent), ['I', 'V', 'vi', 'IV']);
  assert.deepEqual(chips().map(c => c.querySelector('.nas').textContent), ['1', '5', '6m', '4']);
  assert.deepEqual(chips().map(c => c.firstChild.tagName + c.firstChild.textContent), ['BG', 'BD', 'BEm', 'BC'], 'el acorde sigue siendo lo primero del chip');
  pastillas[2].click();
  assert.match(cuerpo().className, /n-numeros/); assert.doesNotMatch(cuerpo().className, /n-letras/);
  assert.equal(pastillas[2].getAttribute('aria-pressed'), 'true'); assert.equal(pastillas[0].getAttribute('aria-pressed'), 'false');
  assert.deepEqual(chips().map(c => c.firstChild.textContent), ['G', 'D', 'Em', 'C'], 'el cambio es solo de vista: los acordes no se tocan');
  assert.equal(JSON.parse(w.localStorage.getItem('repertorio-acordes-vista')), 'numeros');
  pastillas[1].click();
  assert.match(cuerpo().className, /n-romanos/); assert.equal(JSON.parse(w.localStorage.getItem('repertorio-acordes-vista')), 'romanos');
  // Otra canción (tono menor) y el segundo bloque: se mantiene la vista elegida y se cuenta desde la tónica
  caja.querySelector('.cbarra button').click();
  await esperar(() => caja.hidden, 'cerrada');
  await abrir('Sola');
  assert.match(cuerpo().className, /n-romanos/, 'la vista se recuerda');
  assert.deepEqual(chips().map(c => c.querySelector('.nas').textContent), ['1m', '♭6', '♭3', '♭7']);
  assert.deepEqual(chips().map(c => c.querySelector('.rom').textContent), ['i', 'VI', 'III', 'VII']);
  sinErrores(n); n.cerrar();
});

test('PRACTICAR · Rearmonizar: nivel 5 (ciclo de dominantes y bajo caminando) y "Sumar niveles anteriores"', async () => {
  memoria.clear();
  sembrar([['Aleluya', 'C', ['Coro', 'C F | G C']]]);
  const n = await navegador();
  const { d, $, w } = n;
  await esperar(() => d.querySelectorAll('#lista .fila').length === 1, 'la canción');
  const pr = await abrirPractica(n);
  pr.querySelector('#pr-rearm-ir').click();
  await esperar(() => pr.querySelector('.rr-cancion') && !pr.querySelector('.rr-cancion').disabled, 'teoría cargada');
  pr.querySelector('.rr-cancion').click();
  await esperar(() => pr.querySelector('#rr-acordes'), 'la canción');
  assert.equal(pr.querySelectorAll('[data-nivel]').length, 5, 'cinco niveles');
  pr.querySelector('[data-nivel="5"]').click();
  await esperar(() => pr.querySelector('[data-nivel="5"][aria-pressed="true"]'), 'nivel 5');
  assert.match(pr.querySelector('#rr-nivel-texto').textContent, /Ciclos y bajo caminando/);
  pr.querySelector('[data-ix="0"]').click();
  await esperar(() => pr.querySelector('.rr-idea'), 'ideas del primer acorde');
  const reglas = () => [...pr.querySelectorAll('.rr-idea')].map(x => x.getAttribute('data-regla'));
  assert.deepEqual(reglas(), ['backCycle', 'bassWalk', 'bassPedal']);
  const texto = id => pr.querySelector(`.rr-idea[data-regla="${id}"] .rt-prog`).textContent;
  assert.equal(texto('backCycle'), 'D7 → G7 → C'); assert.equal(texto('bassWalk'), 'C → C/E'); assert.equal(texto('bassPedal'), 'C → F/C');
  assert.match(pr.querySelector('.rr-idea[data-regla="bassWalk"]').textContent, /bajo camina C → E → F/);
  // Sumar niveles anteriores: salen también las ideas de los niveles 1 a 4, marcadas con su nivel
  assert.equal(pr.querySelector('#rr-suma').getAttribute('aria-pressed'), 'false'); assert.match(pr.querySelector('#rr-suma-texto').textContent, /Apagado/);
  pr.querySelector('#rr-suma').click();
  await esperar(() => pr.querySelector('#rr-suma[aria-pressed="true"]'), 'suma encendida');
  await esperar(() => pr.querySelectorAll('.rr-idea').length > 2, 'más ideas');
  assert.ok(reglas().includes('backCycle') && reglas().some(r => !['backCycle', 'bassWalk'].includes(r)), 'ideas de otros niveles');
  assert.match(pr.querySelector('#rr-ideas').textContent, /· nivel [1-4]/); assert.match(pr.querySelector('#rr-suma-texto').textContent, /niveles 1 a 5/);
  assert.equal(w.localStorage.getItem('repertorio-rearm-suma'), '1');
  pr.querySelector('#rr-suma').click();
  await esperar(() => pr.querySelector('#rr-suma[aria-pressed="false"]'), 'suma apagada');
  assert.equal(w.localStorage.getItem('repertorio-rearm-suma'), '0');
  sinErrores(n); n.cerrar();
});


test('PRACTICAR (oído): progresiones de acordes con números romanos, cuatro acordes por pregunta y aviso con el tono', async () => {
  memoria.clear();
  const n = await navegador('');
  await abrirPractica(n);
  const audio = audioFalso(n);
  await irAOido(n, 'prog-oido');
  assert.ok(n.d.querySelector('[data-tema="prog-oido"]'), 'el tema aparece en Oído');
  await empezarTema(n, 'prog-oido', 10, 1);
  assert.equal(audio.llamadas[0].length, 4, 'un golpe por acorde'); assert.ok(audio.llamadas[0].every(p => p.midis.length === 4), 'bajo y tres notas');
  assert.deepEqual([...n.d.querySelectorAll('#practica [data-op]')].map(b => b.title), ['I – IV – V – I', 'I – V – vi – IV', 'I – vi – IV – V', 'vi – IV – I – V']);
  assert.match(n.$('practica').textContent, /¿Qué progresión suena\?/);
  await contestar(n, false);
  await esperar(() => /\(en [A-G][♯b]? mayor: /.test(n.$('practica').textContent), 'al fallar dice el tono y los acordes');
  n.$('pr-sig').click();
  await sesionCompleta(n, 9, 0);
  await esperar(() => n.$('pr-resultado'), 'resultado');
  assert.match(n.$('pr-resultado').textContent, /9 de 10 · 90%/);
  sinErrores(n); n.cerrar();
});

test('EDITOR · botón para entrar desde la página y botón Salir dentro del editor', async () => {
  memoria.clear();
  const normal = await navegador('');
  const entrar = normal.$('enlace-editor');
  assert.ok(entrar, 'hay un botón de editor en la página');
  assert.equal(entrar.getAttribute('href'), '?editar'); assert.equal(entrar.hidden, false);
  assert.ok(entrar.getAttribute('aria-label') && entrar.getAttribute('title'), 'con nombre accesible');
  const trazo = Number(entrar.querySelector('svg').getAttribute('stroke-width'));
  assert.ok(trazo >= 1 && trazo <= 3, 'el trazo del lápiz es fino (con 22 se veía como un cuadro negro): ' + trazo);
  assert.equal(entrar.querySelector('svg').getAttribute('width'), '22');
  sinErrores(normal); normal.cerrar();

  const ed = await navegador('?editar');
  await esperar(() => ed.d.querySelector('.capa input[type=password]'), 'contraseña');
  assert.equal(ed.$('enlace-editor').hidden, true, 'dentro del editor el botón de entrar se esconde');
  const salir = ed.$('e-salir');
  assert.ok(salir && /Salir/.test(salir.textContent), 'hay un botón Salir en la barra del editor');
  assert.ok(ed.d.querySelector('#editor .ebarra').contains(salir));
  sinErrores(ed); ed.cerrar();
});

test('TRANSPONER: un clic sube medio tono lo que se ve, sin tocar lo guardado, y se reinicia al cambiar de canción', async () => {
  sembrar([['Aleluya', 'G', ['Verso', 'G D Em C']], ['Brillas', 'C', ['Coro', 'C G Am F']]]);
  const n = await navegador();
  const { d, $ } = n;
  await esperar(() => d.querySelectorAll('#lista .fila').length === 2, 'las 2 canciones');
  const caja = $('cancion');
  const fila = t => [...d.querySelectorAll('#lista .fila .abrir')].find(b => b.querySelector('.t').textContent === t);
  fila('Aleluya').click();
  await esperar(() => !caja.hidden, 'abrir Aleluya');
  const acordes = () => [...caja.querySelectorAll('.parte .chip b')].map(x => x.textContent).join(' ');
  assert.equal(acordes(), 'G D Em C');
  $('tr-mas').click(); $('tr-mas').click();
  assert.equal(acordes(), 'A E F#m D', 'dos clics = un tono arriba');
  assert.match(caja.querySelector('#panel-tono .tono').textContent, /A/);
  assert.match(caja.querySelector('#panel-tono .panel-info').textContent, /\+2/);
  assert.equal(JSON.parse(memoria.get('repertorio/canciones.json').texto).canciones[0].partes[0].prog, 'G D Em C', 'lo guardado no cambia');
  $('tr-original').click();
  assert.equal(acordes(), 'G D Em C');
  $('tr-menos').click(); $('tr-menos').click(); $('tr-menos').click();
  assert.equal(acordes(), 'E B C#m A', 'tres clics abajo');
  $('tr-mas').click(); $('tr-mas').click(); $('tr-mas').click();
  assert.equal(acordes(), 'G D Em C', 'vuelve al original');
  $('tr-mas').click();
  n.tecla(d.body, 'ArrowRight');
  await esperar(() => caja.querySelector('h2').textContent === 'Brillas', 'siguiente canción');
  assert.equal(acordes(), 'C G Am F', 'otra canción: sin transposición');
  sinErrores(n);
});

test('METRÓNOMO: se ve solo si hay audio, suena, sube el tempo de 5 en 5 y se para', async () => {
  sembrar([['Aleluya', 'G', ['Verso', 'G D Em C']]]);
  const sin = await navegador();
  await esperar(() => sin.d.querySelectorAll('#lista .fila').length === 1, 'la canción');
  sin.d.querySelector('#lista .fila .abrir').click();
  await esperar(() => !sin.$('cancion').hidden, 'abrir');
  assert.equal(sin.d.getElementById('metro-ini'), null, 'sin audio en el navegador, no se muestra');

  const n = await navegador();
  const { d, $, w } = n;
  const clics = [];
  w.AudioContext = function () {
    return { currentTime: 0, destination: {}, resume() {},
      createGain: () => ({ gain: { setValueAtTime() {}, exponentialRampToValueAtTime() {} }, connect() {} }),
      createOscillator: () => ({ frequency: { value: 0 }, connect() {}, start() { clics.push(1); }, stop() {} }) };
  };
  await esperar(() => d.querySelectorAll('#lista .fila').length === 1, 'la canción');
  d.querySelector('#lista .fila .abrir').click();
  await esperar(() => !$('cancion').hidden, 'abrir');
  assert.equal($('metro-bpm').textContent, '100');
  $('metro-mas').click(); $('metro-mas').click();
  assert.equal($('metro-bpm').textContent, '110');
  $('metro-ini').click();
  assert.equal($('metro-ini').getAttribute('aria-label'), 'Parar el metrónomo'); assert.equal($('metro-ini').getAttribute('aria-pressed'), 'true');
  assert.ok(clics.length >= 1, 'programó el primer clic');
  $('tr-mas').click();   // cambiar el tono redibuja la pantalla: el metrónomo sigue sonando y el botón lo refleja
  assert.equal($('metro-ini').getAttribute('aria-pressed'), 'true');
  $('metro-ini').click();
  assert.equal($('metro-ini').getAttribute('aria-pressed'), 'false'); assert.equal($('metro-ini').getAttribute('aria-label'), 'Iniciar el metrónomo');
  assert.equal(w.localStorage.getItem('repertorio-metronomo-bpm'), '110');
  sinErrores(n);
});

test('REPASO ESPACIADO: "Repasar" muestra solo lo fallado que ya toca, no lo de hoy ni lo nunca fallado', async () => {
  const dia = atras => new Date(Date.now() - atras * 86400000).toLocaleDateString('en-CA');
  const sesion = (id, f, ...q) => ({ id, t: 'armadura', l: 1, f, n: q.length, a: q.filter(x => x[1]).length, ms: 4000, q: q.map(([i, ok]) => [i, ok ? 1 : 0, 1000]) });
  const pend = [
    sesion('aaaaaaaa01', dia(3), ['as:D', 0], ['as:G', 1]),   // D fallada hace 3 días: toca hoy; G nunca fallada
    sesion('aaaaaaaa02', dia(0), ['as:E', 0])                // E fallada hoy: toca mañana
  ];
  const n = await navegador('', { antes: w => w.localStorage.setItem('repertorio-practica-v1', JSON.stringify({ servidor: [], pend, apartadas: [] })) });
  const caja = await abrirPractica(n);
  const tarjeta = caja.querySelector('#pr-diaria .pr-repaso');
  assert.ok(tarjeta && tarjeta.querySelector('b').textContent === 'Repasar', 'hay línea de Repasar dentro de la tarjeta de hoy');
  const chips = [...tarjeta.querySelectorAll('.chip b')].map(x => x.textContent);
  assert.deepEqual(chips, ['Armadura D'], 'solo la que toca hoy: ' + chips);
  assert.match(tarjeta.querySelector('.chip i').textContent, /hace \d+ d|hoy/);
  sinErrores(n);
});

test('PAPELERA: "Vaciar papelera" pide dos confirmaciones y solo quita lo de la papelera', async () => {
  memoria.clear();
  const c = (id, titulo, extra = {}) => ({ id, titulo, artista: 'A', tono: 'G', partes: [{ nombre: 'Coro', tono: '', prog: 'G | C', letra: '', pista: '' }], ...extra });
  memoria.set('repertorio/canciones.json', { texto: JSON.stringify({ version: 2, nombre: 'EarPiano', intro: '', canciones: [c('idvivo0001', 'Viva'), c('idpapel001', 'Vieja', { borrada: true }), c('idpapel002', 'Otra vieja', { borrada: true })] }), etag: '"e1"' });
  const n = await navegador('?editar');
  const { d, $, escribir, boton } = n;
  const pass = await esperar(() => d.querySelector('.capa input[type=password]'), 'ventana de contraseña');
  escribir(pass, PASE); boton('Entrar').click();
  await esperar(() => !d.querySelector('.capa'), 'entró');
  boton('Ajustes').click();
  await esperar(() => $('copia-ultima'), 'Ajustes');
  boton('Ver papelera').click();
  await esperar(() => $('e-vaciar'), 'botón Vaciar papelera');
  assert.match($('e-vaciar').textContent, /\(2\)/);
  const respuestas = [false, true, false]; const textos = [];
  n.w.confirm = t => { textos.push(t); return respuestas.shift() ?? false; };
  $('e-vaciar').click();                                  // dice que no a la primera: no pasa nada
  assert.equal(textos.length, 1); assert.match(textos[0], /2 canciones/); assert.match(textos[0], /Vieja/);
  assert.equal(JSON.parse(memoria.get('repertorio/canciones.json').texto).canciones.length, 3);
  $('e-vaciar').click();                                  // sí a la primera, no a la última: tampoco
  assert.equal(textos.length, 3);
  assert.equal(JSON.parse(memoria.get('repertorio/canciones.json').texto).canciones.length, 3, 'sin la última confirmación no se borra');
  n.w.confirm = () => true;
  $('e-vaciar').click();
  await esperar(() => !$('e-vaciar'), 'la papelera quedó vacía');
  assert.deepEqual(JSON.parse(memoria.get('repertorio/canciones.json').texto).canciones.map(x => x.titulo), ['Viva']);
  sinErrores(n);
});

test('PRACTICAR · Oído: Salir, Atrás y "Otro ejercicio" de una sesión vuelven a Oído (y desde el menú vuelven al menú)', async () => {
  memoria.clear();
  const n = await navegador('');
  await abrirPractica(n);
  audioFalso(n);
  const enOido = () => n.d.querySelector('#practica [data-g="tipo"]');
  for (const tema of ['int-asc', 'acordes', 'prog-oido']) {
    await empezarTema(n, tema, 10);
    n.boton('← Salir', n.$('practica')).click();
    await esperar(() => enOido(), 'Salir desde ' + tema + ' vuelve a Oído');
    assert.equal(n.$('pr-diaria'), null, 'no cae en el menú de Practicar');
    // el mismo tema sigue elegido y se puede empezar otra vez
    assert.ok(n.d.querySelector(`#practica [data-tema="${tema}"]`), 'sigue el tema ' + tema);
  }
  // Atrás del teléfono desde una sesión también vuelve a Oído
  await empezarTema(n, 'int-desc', 10);
  n.w.history.back(); await esperar(() => enOido(), 'Atrás vuelve a Oído');
  // sesión completa y "Otro ejercicio"
  await empezarTema(n, 'int-asc', 10);
  await sesionCompleta(n, 10, 0);
  await esperar(() => n.$('pr-resultado'), 'resultado');
  [...n.d.querySelectorAll('#practica button')].find(b => b.textContent === 'Otro ejercicio').click();
  await esperar(() => enOido(), 'Otro ejercicio vuelve a Oído');
  // y desde Oído, "← Practicar" sigue yendo al menú; una sesión de un tema del menú sale al menú
  n.boton('← Practicar', n.$('practica')).click(); await esperar(() => n.$('pr-diaria'), 'menú');
  await empezarTema(n, 'sol', 10);
  n.boton('← Salir', n.$('practica')).click();
  await esperar(() => n.$('pr-diaria'), 'una sesión del menú vuelve al menú'); assert.equal(enOido(), null);
  sinErrores(n); n.cerrar();
});

test('PRACTICAR · Oído → Ritmo: abre el dictado, muestra niveles con su %, empieza de 10 o 20 y "← Oído" vuelve a Oído', async () => {
  memoria.clear();
  const n = await navegador('');
  await abrirPractica(n);
  n.$('pr-oido-ir').click(); await esperar(() => n.d.querySelector('#practica [data-g="tipo"]'), 'Oído');
  n.d.querySelector('#practica [data-g="tipo"][data-sel="ritmo"]').click();
  await esperar(() => n.$('pr-oido-ritmo'), 'chip Ritmo'); n.$('pr-oido-ritmo').click();
  await esperar(() => n.$('rd-empezar-10') && n.$('rd-empezar-20'), 'menú del dictado con 10 y 20');
  assert.equal(n.$('rd-empezar-6'), null);
  const niveles = [...n.d.querySelectorAll('#practica [data-op^="nivel:"]')];
  assert.equal(niveles.length, 4); assert.ok(niveles.every(b => /—/.test(b.textContent)), 'sin datos aún: guion en cada nivel');
  n.boton('← Oído', n.$('practica')).click();
  await esperar(() => n.d.querySelector('#practica [data-g="tipo"][data-sel="ritmo"][aria-pressed="true"]'), 'vuelve a Oído, con Ritmo elegido');
  assert.equal(n.$('pr-diaria'), null);
  sinErrores(n); n.cerrar();
});

test('TEORÍA · ninguna fila que se desliza vuelve al principio al elegir algo (tipo, tónica, modo, círculo)', async () => {
  const n = await navegador();
  const { d, $, boton } = n;
  const btn = $('teoria-btn'); btn.focus(); btn.click();
  const t = $('teoria');
  const cuadros = async () => { for (let i = 0; i < 4; i++) await new Promise(ok => n.w.requestAnimationFrame(() => ok())); };
  const filas = () => [...t.querySelectorAll('.tg, .teo-doble')];
  // Deslizar de verdad una fila: se cambia su posición y se avisa con el evento de scroll, como hace el navegador.
  const deslizar = (g, x) => { g.scrollLeft = x; g.dispatchEvent(new n.w.Event('scroll')); };
  const con = (texto, clase = '.tg') => [...t.querySelectorAll(clase)].find(g => [...g.querySelectorAll('button')].some(b => b.textContent === texto));
  // Acordes: tipo y tónica
  await esperar(() => !t.hidden && boton('Acordes', t), 'pestaña Acordes'); boton('Acordes', t).click();
  await esperar(() => con('Disminuido'), 'tipos de acorde');
  deslizar(con('Disminuido'), 180);
  [...con('Disminuido').children].find(b => b.textContent === 'Menor').click(); await cuadros();
  assert.equal(con('Disminuido').scrollLeft, 180, 'tipo de acorde');
  assert.equal([...con('Disminuido').children].find(b => b.getAttribute('aria-pressed') === 'true').textContent, 'Menor');
  deslizar(con('Eb'), 90); [...con('Eb').children].find(b => b.textContent === 'Eb').click(); await cuadros();
  assert.equal(con('Eb').scrollLeft, 90, 'tónica');
  // Escalas y modos: la fila de modos (dentro de .teo-doble)
  boton('Escalas y modos', t).click(); await esperar(() => t.querySelector('.teo-doble'), 'escalas y modos');
  deslizar(t.querySelector('.teo-doble'), 220);
  const modo = [...t.querySelectorAll('.teo-doble .tg')[0].children].find(b => b.getAttribute('aria-pressed') !== 'true');
  modo.click(); await cuadros();
  assert.equal(t.querySelector('.teo-doble').scrollLeft, 220, 'fila de modos');
  // Círculo: se recuerdan todas las filas que haya debajo del círculo al tocar una tonalidad
  boton('Círculo', t).click(); await esperar(() => t.querySelector('svg.cq'), 'círculo');
  const antes = filas(); assert.ok(antes.length >= 1, 'el círculo trae filas deslizables');
  antes.forEach((g, i) => deslizar(g, 40 + i));
  t.scrollTop = 300;
  const sector = [...t.querySelectorAll('.cq-s')].find(g => g.getAttribute('aria-pressed') !== 'true'); sector.dispatchEvent(new n.w.Event('click')); await cuadros();
  assert.deepEqual(filas().map(g => g.scrollLeft), antes.map((g, i) => 40 + i), 'filas del círculo');
  assert.equal(t.scrollTop, 300, 'la pantalla tampoco sube al tocar una tonalidad');
  sinErrores(n); n.cerrar();
});

test('INICIO · "Usar sin internet" es una fila corta: título, una línea de estado y el botón (sin párrafo explicativo)', async () => {
  memoria.clear();
  const n = await navegador('');
  const fila = n.d.querySelector('#sin-internet .pr-fila');
  assert.ok(fila, 'la fila está en la pantalla principal');
  assert.equal(fila.querySelector('.pr-fila-txt b').textContent, 'Usar sin internet');
  assert.ok(fila.textContent.length < 70, 'texto corto: ' + fila.textContent);
  assert.match(fila.querySelector('.pr-fila-txt .a, .pr-fila-txt p').textContent, /Aún sin preparar/);
  assert.equal(fila.querySelectorAll('button').length, 1);
  sinErrores(n); n.cerrar();
});

test('TEORÍA · Acordes muestra las inversiones: tríada (3), con séptima (4), cada una con su bajo y su grado', async () => {
  const n = await navegador();
  const { $, boton } = n;
  const btn = $('teoria-btn'); btn.focus(); btn.click();
  const t = $('teoria');
  await esperar(() => !t.hidden && boton('Acordes', t), 'pestaña Acordes'); boton('Acordes', t).click();
  await esperar(() => t.querySelector('.teo-inv'), 'inversiones');
  const inv = () => [...t.querySelectorAll('.teo-inv')];
  const elegir = txt => [...t.querySelectorAll('.tg button')].find(b => b.textContent === txt).click();
  elegir('C'); elegir('Mayor'); await esperar(() => inv().length === 3, 'tríada mayor');
  assert.equal(inv().length, 3, 'una tríada tiene fundamental y 2 inversiones');
  assert.deepEqual(inv().map(x => x.querySelector('.teo-inv-cab .a').textContent), ['C', 'C/E', 'C/G']);
  assert.deepEqual([...inv()[1].querySelectorAll('.chip b')].map(b => b.textContent), ['E', 'G', 'C'], 'la 1.ª inversión empieza por la 3ª en el bajo');
  assert.equal(inv()[1].querySelector('.chip i').textContent, '3', 'el grado del bajo es la 3ª');
  [...t.querySelectorAll('.tg button')].find(b => /7/.test(b.textContent)).click(); await esperar(() => inv().length === 4, 'cuatro notas, cuatro posiciones');
  assert.equal(inv().length, 4); assert.match(inv()[3].querySelector('.teo-inv-cab b').textContent, /3\.ª inversión/);
  sinErrores(n); n.cerrar();
});

test('TEMPORIZADOR · se abre desde Practicar, mezcla bloques, omite, termina y guarda la sesión en el historial', async () => {
  const n = await navegador();
  const p = await abrirPractica(n);
  n.$('pr-temp-ir').click();
  await esperar(() => n.$('tp-empezar'), 'pantalla del temporizador');
  assert.equal(n.$('tp-min-solfeo').textContent, '5 min'); assert.equal(n.$('tp-min-oido').textContent, '5 min');
  assert.match(n.$('tp-total').textContent, /10 min/);
  n.d.querySelector('[aria-label="Más minutos de Hanon"]').click();
  assert.equal(n.$('tp-min-hanon').textContent, '5 min'); assert.match(n.$('tp-total').textContent, /15 min/);
  n.d.querySelector('[aria-label="Menos minutos de Hanon"]').click(); n.d.querySelector('[aria-label="Menos minutos de Hanon"]').click();
  assert.equal(n.$('tp-min-hanon').textContent, '0 min', 'no baja de 0');
  n.$('tp-empezar').click();
  await esperar(() => n.$('tp-area'), 'primer bloque');
  const primero = n.$('tp-area').textContent;
  assert.ok(['Solfeo', 'Canción a oído'].includes(primero));
  assert.match(n.$('tp-reloj').textContent, /^5:00$|^4:5\d$/);
  n.$('tp-pausa').click(); assert.equal(n.$('tp-pausa').textContent, 'Seguir'); n.$('tp-pausa').click(); assert.equal(n.$('tp-pausa').textContent, 'Pausa');
  n.$('tp-omitir').click();
  await esperar(() => n.$('tp-area') && n.$('tp-area').textContent !== primero, 'el segundo bloque es de otra área');
  await new Promise(r => setTimeout(r, 1200));
  n.w.confirm = () => true;
  [...n.d.querySelectorAll('.cbarra button')].find(b => b.textContent === 'Terminar').click();
  await esperar(() => n.$('tp-guardado'), 'sesión guardada');
  assert.equal(n.w.RepertorioTimer.resumenActual().registros, 1);
  assert.ok(n.w.RepertorioTimer.resumenActual().hoy >= 1);
  [...n.d.querySelectorAll('.cbarra button')].find(b => /Practicar/.test(b.textContent)).click();
  await esperar(() => n.$('pr-diaria'), 'de vuelta en Practicar');
  assert.match(n.$('pr-diaria').textContent, /Hoy:/);
  sinErrores(n); n.cerrar();
});
