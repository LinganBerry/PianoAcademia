// Pruebas de src/music/digitacion.ts: los dedos son datos de estudio, así que se verifican con reglas del piano. Se importa el .ts directo (Node quita los tipos).
import test from 'node:test';
import assert from 'node:assert/strict';
import * as D from '../src/music/digitacion.ts';
const modos = Object.keys(D.MODOS).filter(m => !D.MODOS[m].cromatica);   // la cromática tiene sus propias reglas (más abajo)

test('hay dedos para las 12 tónicas mayores y las 12 menores, de 8 notas, del 1 al 5', () => {
  for (const f of ['M', 'm']) for (let pc = 0; pc < 12; pc++) {
    const par = D.DEDOS[f][pc]; assert.ok(par, f + pc); assert.equal(par.length, 2);
    for (const s of par) { assert.equal(s.length, 8, f + pc + ' ' + s); assert.ok([...s].every(d => d >= '1' && d <= '5'), s); }
  }
  assert.equal(D.NOMBRES.M.length, 12); assert.equal(D.NOMBRES.m.length, 12);
});

test('la escala sube por los grados del modo desde la tónica: derecha desde la octava 4, izquierda desde la 3', () => {
  const sem = n => n.map(x => x.midi - n[0].midi);
  assert.deepEqual(sem(D.escala('mayor', 2, 'd', 1)), [0, 2, 4, 5, 7, 9, 11, 12]);
  assert.deepEqual(sem(D.escala('menor', 9, 'i', 1)), [0, 2, 3, 5, 7, 8, 10, 12]);
  assert.deepEqual(sem(D.escala('armonica', 9, 'd', 1)), [0, 2, 3, 5, 7, 8, 11, 12]);
  assert.equal(D.escala('mayor', 2, 'd', 1)[0].midi, 62); assert.equal(D.escala('mayor', 2, 'i', 1)[0].midi, 50);
  assert.equal(D.escala('mayor', 0, 'd', 2).length, 15); assert.equal(D.escala('mayor', 0, 'd', 2).at(-1).midi, 84);
});

test('regla del piano: el pulgar (1) nunca cae en una tecla negra, en ninguna escala, mano ni octava', () => {
  for (const modo of modos) for (let pc = 0; pc < 12; pc++) for (const mano of ['d', 'i']) for (const oct of [1, 2]) {
    for (const { midi, dedo } of D.escala(modo, pc, mano, oct)) if (dedo === 1) assert.ok(!D.esNegra(midi), `${modo} ${D.nombre(modo, pc)} ${mano} ${oct}oct: pulgar en negra (${midi})`);
  }
});

test('regla del piano: cada paso es el dedo siguiente o un cruce válido del pulgar', () => {
  for (const modo of modos) for (let pc = 0; pc < 12; pc++) for (const mano of ['d', 'i']) for (const oct of [1, 2]) {
    const n = D.escala(modo, pc, mano, oct);
    for (let i = 1; i < n.length; i++) {
      const a = n[i - 1].dedo, b = n[i].dedo, etiqueta = `${modo} ${D.nombre(modo, pc)} ${mano} ${oct}oct paso ${i}: ${a}→${b}`;
      if (mano === 'd') assert.ok(b === a + 1 || (b === 1 && a >= 3), etiqueta);
      else assert.ok(b === a - 1 || (a === 1 && b >= 3), etiqueta);
    }
  }
});

test('dos octavas: se repite el patrón sin romperse (Do mayor y Si♭ mayor conocidos)', () => {
  assert.deepEqual(D.escala('mayor', 0, 'd', 2).map(x => x.dedo), [1, 2, 3, 1, 2, 3, 4, 1, 2, 3, 1, 2, 3, 4, 5]);
  assert.deepEqual(D.escala('mayor', 0, 'i', 2).map(x => x.dedo), [5, 4, 3, 2, 1, 3, 2, 1, 4, 3, 2, 1, 3, 2, 1]);
  assert.deepEqual(D.escala('mayor', 10, 'd', 2).map(x => x.dedo), [4, 1, 2, 3, 1, 2, 3, 4, 1, 2, 3, 1, 2, 3, 4]);
  assert.deepEqual(D.escala('mayor', 6, 'd', 2).map(x => x.dedo), [2, 3, 4, 1, 2, 3, 1, 2, 3, 4, 1, 2, 3, 1, 2]);
});

test('dedos conocidos de escalas difíciles (los que más se confunden)', () => {
  const f = (modo, pc, mano) => D.escala(modo, pc, mano, 1).map(x => x.dedo).join('');
  assert.equal(f('mayor', 5, 'd'), '12341234');       // Fa mayor, derecha: el 4 va dos veces
  assert.equal(f('mayor', 11, 'i'), '43214321');      // Si mayor, izquierda
  assert.equal(f('mayor', 8, 'd'), '34123123');       // La♭ mayor, derecha
  assert.equal(f('menor', 3, 'd'), '31234123');       // Mi♭ menor, derecha
  assert.equal(f('menor', 10, 'd'), '41231234');      // Si♭ menor, derecha (mismas teclas negras que Si♭ mayor)
  assert.equal(f('menor', 11, 'i'), '43213214');      // Si menor natural, izquierda
  assert.equal(f('armonica', 11, 'i'), '43214321');   // Si menor armónica, izquierda: otra, porque el La♯ es negra
  assert.equal(f('armonica', 8, 'i'), '32132143');    // Sol♯ menor, izquierda
});

test('nombres: Re♭ y Sol♯ según sea mayor o menor', () => {
  assert.equal(D.nombre('mayor', 1), 'Re♭'); assert.equal(D.nombre('menor', 1), 'Do♯'); assert.equal(D.nombre('armonica', 8), 'Sol♯'); assert.equal(D.nombre('mayor', 8), 'La♭');
});

test('aviso de cruce: pulgar por debajo o dedo por encima del pulgar', () => {
  assert.equal(D.aviso(3, 1), 'El pulgar pasa por debajo del dedo 3.'); assert.equal(D.aviso(4, 1), 'El pulgar pasa por debajo del dedo 4.');
  assert.equal(D.aviso(1, 3), 'El dedo 3 pasa por encima del pulgar.'); assert.equal(D.aviso(1, 4), 'El dedo 4 pasa por encima del pulgar.');
  assert.equal(D.aviso(2, 3), ''); assert.equal(D.aviso(1, 2), ''); assert.equal(D.aviso(null, 1), '');
});

test('camino: subir, bajar o subir y bajar sin repetir la nota de arriba', () => {
  assert.deepEqual(Array.from(D.camino(4, 'sube')), [0, 1, 2, 3]); assert.deepEqual(Array.from(D.camino(4, 'baja')), [3, 2, 1, 0]);
  assert.deepEqual(Array.from(D.camino(4, 'ida')), [0, 1, 2, 3, 2, 1, 0]); assert.equal(D.camino(15, 'ida').length, 29);
});

test('reto al azar: siempre una escala y una mano que existen', () => {
  for (let i = 0; i < 200; i++) {
    const r = D.retoAzar();
    assert.ok(D.MODOS[r.modo]); assert.ok(Number.isInteger(r.pc) && r.pc >= 0 && r.pc < 12); assert.ok(r.mano === 'd' || r.mano === 'i');
    assert.ok(D.escala(r.modo, r.pc, r.mano, 1).length === (D.MODOS[r.modo].cromatica ? 13 : 8));
  }
  assert.deepEqual(D.retoAzar(() => 0), { modo: 'mayor', pc: 0, mano: 'd' });
});

test('cromática: pulgar en blancas, 3 en negras, dos pulgares entre Mi–Fa y Si–Do, de 13 (o 25) notas, sube de semitono en semitono', () => {
  const dedos = (pc, mano, oct = 1) => D.escala('cromatica', pc, mano, oct).map(x => x.dedo).join('');
  assert.equal(dedos(0, 'd'), '1313113131313');            // Do → Do: termina en 3
  assert.equal(dedos(0, 'i'), '1313113131313');
  assert.equal(D.escala('cromatica', 0, 'd', 2).length, 25);
  for (const mano of ['d', 'i']) for (const oct of [1, 2]) for (let pc = 0; pc < 12; pc++) {
    const n = D.escala('cromatica', pc, mano, oct);
    assert.equal(n.length, 12 * oct + 1);
    n.forEach((x, i) => {
      assert.equal(x.midi, n[0].midi + i);
      assert.ok(x.dedo === 1 || x.dedo === 3, `${pc} ${mano} paso ${i}`);
      if (D.esNegra(x.midi)) assert.equal(x.dedo, 3);        // las negras nunca van con pulgar
    });
  }
});
