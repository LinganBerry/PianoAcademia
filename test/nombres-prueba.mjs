// Los mismos acordes se reconocen en la transposición, la hoja y la revisión de grafía; y el oído nombra cada grado con su letra.
import test from 'node:test';
import assert from 'node:assert/strict';
const H = await import('../src/music/hoja.ts');
const A = await import('../src/music/analisis.ts');
const N = await import('../src/music/notacion.ts');

test('la hoja no toma por título de sección un acorde menos común', () => {
  for (const a of ['CMaj7', 'CmMaj7', 'C7alt', 'Co7', 'C6/9', 'N.C.']) assert.equal(H.interpretar('[' + a + ']')[0].t, 'l', a);
  for (const t of ['Coro', 'Final', 'Verso 1', 'Puente']) assert.equal(H.interpretar('[' + t + ']')[0].t, 's', t);
});
test('la grafía también se corrige en esos acordes', () => {
  assert.equal(A.revisarGrafias({ tono: 'F', partesTexto: 'x: A#Maj7 A#6/9 A#7alt' }).partesTexto, 'x: BbMaj7 Bb6/9 Bb7alt');
});
test('oído: ♭VII en Do es Si bemol, no La sostenido', () => {
  const est = { items: {}, temas: {} };
  let vistas = 0;
  for (let k = 0; k < 400; k++) {
    let x = k * 7919 % 9973;
    const p = N.crearPregunta('prog-oido', 3, est, () => ((x = (x * 75 + 74) % 65537) / 65537));
    if (!p.detalle.startsWith('(en C mayor') || p.corto !== 'I-bVII-IV-I') continue;
    assert.equal(p.detalle, '(en C mayor: C B♭ F C)'); vistas++;
  }
  assert.ok(vistas > 0);
});
