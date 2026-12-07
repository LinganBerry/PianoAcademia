// Recorrido real del editor (jsdom): al guardar una canción con el tono mal puesto, la página pregunta y cambia el tono.
// Necesita jsdom (npm i --no-save jsdom@30). Ejecutar: node test/tonalidad-editor-prueba.mjs
import test from 'node:test';
import assert from 'node:assert/strict';
import { navegador, esperar, memoria, PASE } from './navegador.mjs';

async function guardar({ tono, partes, letra = '', acepta }) {
  memoria.clear();
  const n = await navegador('?editar');
  const { d, $, w } = n;
  const escribir = (el, v) => { el.value = v; el.dispatchEvent(new w.Event('input', { bubbles: true })); el.dispatchEvent(new w.Event('change', { bubbles: true })); };
  const boton = t => [...d.querySelectorAll('button')].find(b => b.textContent.trim() === t);
  const pass = await esperar(() => d.querySelector('.capa input[type=password]'), 'contraseña');
  escribir(pass, PASE); boton('Entrar').click();
  await esperar(() => !d.querySelector('.capa'), 'cierra login');
  boton('+ Nueva').click(); await esperar(() => $('f-titulo'), 'formulario');
  escribir($('f-titulo'), 'Prueba'); escribir($('f-tono'), tono); escribir($('f-partes'), partes); if (letra) escribir($('f-letra'), letra);
  const preguntas = []; w.confirm = t => { preguntas.push(t); return acepta; };
  boton('Guardar').click();
  await esperar(() => !d.querySelector('.capa'), 'se guarda');
  const guardada = JSON.parse(memoria.get('repertorio/canciones.json').texto).canciones[0];
  n.cerrar();
  return { preguntas, guardada };
}

test('tono mal puesto en las partes: pregunta y, al aceptar, guarda el tono sugerido', async () => {
  const r = await guardar({ tono: 'D', partes: 'Verso: Eb Bb | Cm Ab\nCoro: Eb Bb | Cm Ab', acepta: true });
  assert.equal(r.preguntas.length, 1); assert.match(r.preguntas[0], /Eb/);
  assert.equal(r.guardada.tono, 'Eb');
});
test('tono mal puesto: al cancelar se queda con el tuyo', async () => {
  const r = await guardar({ tono: 'D', partes: 'Verso: Eb Bb | Cm Ab', acepta: false });
  assert.equal(r.preguntas.length, 1); assert.equal(r.guardada.tono, 'D');
});
test('tono bien puesto: no pregunta nada', async () => {
  const r = await guardar({ tono: 'G', partes: 'Verso: G D | Em C', acepta: true });
  assert.equal(r.preguntas.length, 0); assert.equal(r.guardada.tono, 'G');
});
test('acordes solo en la letra ([Am]...): también se revisan', async () => {
  const r = await guardar({ tono: 'D', partes: 'Intro: N.C.', letra: '[Coro]\n[Eb]Cuando salga el [Bb]sol\n[Cm]y la noche [Ab]cante', acepta: true });
  assert.equal(r.preguntas.length, 1); assert.equal(r.guardada.tono, 'Eb');
});

test('el caso real: la canción es D#m (G#m, A#...) y está con Bb mezclado: sugiere D#m y deja todo con A#', async () => {
  const r = await guardar({ tono: 'B', partes: 'Coro/Verso: D#m C# B-G#m A#\nPuente: B C# G#m B Bb', acepta: true });
  assert.equal(r.guardada.tono, 'D#m');
  assert.equal(r.guardada.partes[1].prog, 'B C# G#m B A#');
  assert.ok(r.preguntas.some(t => /Bb\s+→\s+A#/.test(t)), r.preguntas.join(' | '));
});
test('el tono G#m ya se puede elegir y se guarda tal cual', async () => {
  const r = await guardar({ tono: 'G#m', partes: 'Verso: G#m E B F#', acepta: true });
  assert.equal(r.guardada.tono, 'G#m'); assert.equal(r.preguntas.length, 0, r.preguntas.join('|'));
});

test('parte con tono propio mal puesto: pregunta y cambia solo ese (tono)', async () => {
  const r = await guardar({ tono: 'G', partes: 'Verso: G D | Em C\nCoro (D): Eb Bb | Cm Ab', acepta: true });
  assert.ok(r.preguntas.some(t => /Coro: \(D\) → \(Eb\)/.test(t)), r.preguntas.join(' | '));
  assert.equal(r.guardada.partes[1].tono, 'Eb'); assert.equal(r.guardada.tono, 'G');
});
