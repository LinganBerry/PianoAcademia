// Pruebas de src/music/rearmonizar.ts (motor de reglas por niveles, con Tonal real). Reglas adaptadas de Jangle (MIT). Ejecutar: npm test
import test from 'node:test';
import assert from 'node:assert/strict';
import vm from 'node:vm';
import { readFile } from 'node:fs/promises';

const ctx = { console }; ctx.window = ctx; vm.createContext(ctx);
vm.runInContext(await readFile(new URL('../public/vendor/tonal.min.js', import.meta.url), 'utf8'), ctx);
import * as R from '../src/music/rearmonizar.ts';
const T = ctx.Tonal, M = R.motor(T);
const J = x => JSON.parse(JSON.stringify(x));
const ver = (ops, i) => J(ops[i]).map(o => o.acordes.join(' '));
const NOTE = ['C', 'Db', 'D', 'Eb', 'E', 'F', 'F#', 'G', 'Ab', 'A', 'Bb', 'B'];

test('cada regla pertenece a un solo nivel, y los 6 niveles juntos cubren todas las reglas del motor', () => {
  const ids = M.RULES.map(r => r.id), enNiveles = R.NIVELES.flatMap(n => n.reglas);
  assert.equal(new Set(enNiveles).size, enNiveles.length, 'ninguna regla repetida entre niveles');
  assert.deepEqual([...ids].sort(), [...enNiveles].sort());
  assert.equal(R.NIVELES.length, 6);
  assert.deepEqual(J(R.NIVELES).map(n => n.n), [1, 2, 3, 4, 5, 6]);
  assert.equal(R.nivelDe('ninth'), 1); assert.equal(R.nivelDe('dimPassing'), 2); assert.equal(R.nivelDe('iiV'), 3); assert.equal(R.nivelDe('tritone'), 4); assert.equal(R.nivelDe('backCycle'), 5); assert.equal(R.nivelDe('dominantNine'), 3); assert.equal(R.nivelDe('tritoneIIV'), 4); assert.equal(R.nivelDe('boogieShuffle'), 6); assert.equal(R.nivelDe('nada'), 0);
});

test('nivel 1 (adornos) sobre G D Em C: add9, sus2, sus4 y sexta; nada más', () => {
  const ops = M.opciones(['G', 'D', 'Em', 'C'], 1, 'G');
  assert.deepEqual(ver(ops, 0), ['Gadd9', 'Gsus2', 'Gsus4 G', 'G6']);
  assert.deepEqual(ver(ops, 2), ['Emadd9', 'Esus2', 'Esus4 Em', 'Em6']);
  for (const op of ops) for (const o of op) assert.equal(o.nivel, 1);
});

test('nivel 2: disminuido de paso entre D y Em, séptima de V, paso diatónico Em → D → C, relativo y mediante', () => {
  const ops = M.opciones(['G', 'D', 'Em', 'C'], 2, 'G');
  const d = ver(ops, 1);
  assert.ok(d.includes('D Ebdim7'), d); assert.ok(d.includes('D7'), 'D es el V de G: pide séptima menor'); assert.ok(d.includes('Bm')); assert.ok(d.includes('F#m'));
  assert.ok(ver(ops, 0).includes('Gmaj7'), 'el I lleva maj7');
  assert.ok(ver(ops, 2).includes('Em D'), 'paso diatónico bajando hacia C');
  assert.ok(ver(ops, 3).includes('Am'), 'relativo menor');
});

test('nivel 3: dominante secundario, ii-V, tensión del dominante y 7b9 cuando resuelve a menor', () => {
  const o = M.opciones(['C', 'G7', 'Am'], 3, 'C');
  assert.ok(ver(o, 0).includes('G7 C'), 'V7 de C'); assert.ok(ver(o, 0).includes('Dm7 G7 C'), 'ii-V de C');
  assert.ok(ver(o, 1).includes('Dm7 G7'), 'inserción ii-V'); assert.ok(ver(o, 1).includes('G13')); assert.ok(ver(o, 1).includes('G7b9'), 'G7 resuelve a Am: 7b9');
  assert.ok(M.opciones(['C', 'G7', 'C'], 3, 'C')[1].map(x => x.acordes.join(' ')).includes('G7#9'), 'resolviendo a mayor: 7#9');
  assert.ok(ver(M.opciones(['Am'], 3, 'C'), 0).includes('Am AmMaj7 Am7 Am6'), 'línea cromática interna');
});

test('nivel 4: tritono, menor prestado, puerta trasera, sin fundamental y disminuido dominante', () => {
  const o = M.opciones(['C', 'G7', 'C'], 4, 'C');
  assert.ok(ver(o, 1).includes('C#7'), 'tritono de G7'); assert.ok(ver(o, 1).includes('Bm7b5')); assert.ok(ver(o, 1).includes('Bdim7'));
  assert.ok(ver(o, 0).includes('Cm'), 'intercambio modal'); assert.ok(ver(o, 0).includes('Bb7 C'), 'puerta trasera'); assert.ok(ver(o, 0).includes('Fm C'), 'subdominante menor');
});

test('cada idea trae regla, razón, notas y nunca repite el acorde original ni dos ideas iguales', () => {
  for (let n = 1; n <= 6; n++) {
    const ops = M.opciones(['C', 'Am', 'F', 'G7'], n, 'C');
    ops.forEach((lista, i) => {
      const vistos = new Set();
      for (const o of lista) {
        assert.ok(o.regla && o.porque.length > 20 && o.acordes.length >= 1, o.id);
        assert.equal(o.notas.length, o.acordes.length); assert.ok(o.notas.every(ns => ns.length >= 3), 'notas para tocar: ' + o.acordes);
        assert.ok(!vistos.has(o.acordes.join(' ')), 'repetida: ' + o.acordes); vistos.add(o.acordes.join(' '));
        assert.notEqual(o.acordes.join(' '), ['C', 'Am', 'F', 'G7'][i]);
        assert.ok(!/guitarra|cuerda al aire|traste/i.test(o.porque), 'los textos son para piano: ' + o.porque);
      }
    });
  }
});

test('acordes que no se pueden leer (N.C., vacíos) no llevan ideas y no rompen a los vecinos', () => {
  const ops = M.opciones(['G', 'N.C.', '', 'D'], 2, 'G');
  assert.deepEqual(J(ops[1]), []); assert.deepEqual(J(ops[2]), []); assert.ok(ops[0].length && ops[3].length);
  assert.deepEqual(J(M.opciones([], 1)), []);
  assert.ok(ver(M.opciones(['C/E', 'F'], 1, 'C'), 0).includes('Cadd9'), 'acordes con bajo se entienden');
});

test('el tono de la canción manda: tono menor se lee en su relativo mayor; sin tono se detecta', () => {
  assert.equal(M.llaveDe('G', []), 7); assert.equal(M.llaveDe('Am', []), 0); assert.equal(M.llaveDe('F#m', []), 9); assert.equal(M.llaveDe('Bb', []), 10);
  assert.equal(M.llaveDe(undefined, ['G', 'D', 'Em', 'C'].map(s => T.Chord.get(s))), 7, 'detecta Sol mayor');
});

test('midis: las notas de cada acorde suben de grave a agudo para oírlas en el piano', () => {
  assert.deepEqual(J(M.midis('Gadd9')), [55, 59, 62, 69]);
  assert.deepEqual(J(M.midis('Cmaj7')), [48, 52, 55, 59]);
  for (const s of ['Am7', 'Ebdim7', 'F#m7b5', 'Bb13', 'Esus4', 'G7#9', 'AmMaj7']) { const m = M.midis(s); assert.ok(m.length >= 3 && m.every((x, i) => i === 0 || x > m[i - 1]) && m.every(Number.isInteger), s + ' ' + m); }
});

test('en los 12 tonos y 6 progresiones comunes, toda idea es un acorde que Tonal reconoce (se puede mostrar y oír)', () => {
  const g = { I: [0, ''], ii: [2, 'm'], iii: [4, 'm'], IV: [5, ''], V: [7, ''], V7: [7, '7'], vi: [9, 'm'], i: [0, 'm'], VII: [10, ''], VI: [8, ''] };
  let total = 0;
  for (let k = 0; k < 12; k++) for (const p of ['I V vi IV', 'I IV V I', 'vi IV I V', 'I vi IV V7', 'ii V I vi', 'i VII VI VII']) {
    const prog = p.split(' ').map(x => NOTE[(k + g[x][0]) % 12] + g[x][1]);
    for (let n = 1; n <= 6; n++) for (const lista of M.opciones(prog, n, NOTE[k]))
      for (const o of lista) for (const s of o.acordes) { total++; assert.ok(!T.Chord.get(s).empty, s + ' en ' + prog); assert.ok(M.midis(s).length >= 3, s); }
  }
  assert.ok(total > 1500, 'se revisaron muchas ideas: ' + total);
});

test('nivel 5: ciclo de dominantes (D7 G7 C) y bajo caminando (C C/E hacia F)', () => {
  const o = M.opciones(['C', 'F', 'G7', 'C'], 5, 'C');
  assert.deepEqual([...ver(o, 0)].sort(), ['C C/E', 'C F/C', 'D7 G7 C'], 'C hacia F: ciclo de dominantes, bajo caminando y pedal');
  assert.deepEqual(ver(o, 1), ['G7 C7 F'], 'F hacia G7: solo ciclo, el bajo caminando pide una cuarta arriba');
  assert.ok(ver(o, 2).includes('A7 D7 G7'), 'ciclo hasta G7');
  assert.ok(!ver(o, 3).some(x => x.includes('/')), 'C al final no tiene siguiente: sin bajo caminando');
  for (const op of o) for (const x of op) assert.equal(x.nivel, 5);
  const bajo = J(o)[0].find(x => x.id === 'bassWalk');
  assert.deepEqual(bajo.notas[1], ['E', 'G', 'C'], 'C/E lleva la 3ª en el bajo');
  assert.deepEqual(J(M.midis('C/E')).length, 3);
});

test('acumular: el nivel 4 sumado trae también adornos, notas de paso y dominantes; sin acumular, solo su nivel', () => {
  const solo = M.opciones(['G', 'C'], 4, 'G'), junto = M.opciones(['G', 'C'], 4, 'G', true);
  assert.ok(J(solo[0]).every(x => x.nivel === 4));
  const niveles = new Set(J(junto[0]).map(x => x.nivel));
  assert.deepEqual([...niveles].sort(), [1, 2, 3, 4], 'niveles 1 a 4, nunca el 5');
  assert.ok(ver(junto, 0).includes('Gadd9'), 'trae adornos del nivel 1');
  assert.ok(junto[0].length > solo[0].length);
  const vistos = new Set(); for (const x of J(junto[0])) { assert.ok(!vistos.has(x.acordes.join(' '))); vistos.add(x.acordes.join(' ')); }
  assert.deepEqual(J(M.opciones(['G', 'C'], 1, 'G', true)), J(M.opciones(['G', 'C'], 1, 'G')), 'en el nivel 1 acumular no cambia nada');
});

test('nivel 5: inversiones en el bajo: I → V/3 → vi (C G/B Am), IV → I/5 → V (F C/G G) y pedal (C F/C)', () => {
  const baja = M.opciones(['C', 'Am'], 5, 'C');
  assert.ok(ver(baja, 0).includes('C G/B'), 'C hacia Am: el bajo baja C → B → A');
  const quinta = M.opciones(['F', 'G'], 5, 'C');
  assert.ok(ver(quinta, 0).includes('F C/G'), 'F hacia G: C/G lleva la 5ª en el bajo');
  const pedal = M.opciones(['C', 'F'], 5, 'C');
  assert.ok(ver(pedal, 0).includes('C F/C'), 'C hacia F: F/C deja el bajo quieto');
  assert.deepEqual(J(pedal)[0].find(x => x.id === 'bassPedal').notas[1], ['C', 'F', 'A'], 'F/C lleva la tónica en el bajo');
  const no = M.opciones(['C', 'D'], 5, 'C');
  assert.ok(!ver(no, 0).some(x => /^C (G\/B|F\/C)$/.test(x)), 'C hacia D no pide estas reglas');
  assert.ok(!M.opciones(['C7', 'F'], 5, 'C')[0].some(x => ['bassDown', 'bassFifth', 'bassPedal'].includes(x.id)), 'un acorde con séptima no entra');
});

test('ranking: las ideas salen ordenadas por puntaje y toda idea trae sus motivos', () => {
  const o = M.opciones(['C', 'Am', 'F', 'G7'], 4, 'C', true);
  for (const ideas of o) {
    for (let i = 1; i < ideas.length; i++) assert.ok(ideas[i - 1].puntaje >= ideas[i].puntaje, 'orden por puntaje');
    ideas.forEach(x => assert.ok(Array.isArray(x.motivos) && x.motivos.length > 0));
  }
  // un adorno dentro del tono le queda mejor a C que un sustituto que sale de él
  const c = J(M.opciones(['C', 'F'], 4, 'C', true))[0];
  assert.ok(c.findIndex(x => x.id === 'ninth') < c.findIndex(x => x.id === 'modalInterchange'), 'add9 antes que el menor prestado');
});

test('jazz nuevo: dominante con novena (nivel 3), ii–V de tritono y dominante lidio (nivel 4), también hacia un menor', () => {
  const n3 = M.opciones(['Dm7', 'G7', 'Cmaj7'], 3, 'C');
  assert.ok(ver(n3, 1).includes('G9'), 'G7 con novena'); assert.ok(ver(n3, 1).includes('G13'), 'la 13 sigue estando');
  assert.ok(!ver(n3, 2).some(x => /9$/.test(x)), 'un maj7 no lleva novena de dominante'); assert.ok(!ver(n3, 0).some(x => /^D(m)?9$/.test(x)), 'un menor no es dominante');
  const n4 = M.opciones(['Dm7', 'G7', 'Cmaj7'], 4, 'C');
  assert.ok(ver(n4, 2).includes('Dm7 C#7 Cmaj7'), 'ii–bII7–I: Dm7 C#7 Cmaj7'); assert.ok(ver(n4, 1).includes('Am7 Ab7 G7'), 'también hacia un dominante');
  assert.ok(ver(n4, 1).includes('G7#11'), 'dominante lidio'); assert.ok(ver(n4, 2).includes('Dm7 C#7 Cmaj7'));
  const menor = M.opciones(['Am', 'E7', 'Am'], 4, 'Am');
  assert.ok(ver(menor, 0).includes('Bm7b5 Bb7 Am'), 'hacia un menor el ii es m7b5');
  assert.deepEqual(J(n4)[2].find(x => x.id === 'tritoneIIV').notas.map(ns => ns.length), [4, 4, 4], 'cada acorde se puede tocar');
});

test('nivel 6 (groove): sobre C F G7 C salen el I7/IV7 de blues, el shuffle de boogie, el turnaround, los vaivenes y el bajo de merengue; nada de otros niveles', () => {
  const o = M.opciones(['C', 'F', 'G7', 'C'], 6, 'C');
  for (const op of o) for (const x of J(op)) assert.equal(x.nivel, 6);
  assert.deepEqual([...ver(o, 0)].sort(), ['C Bb', 'C C/G', 'C C6 C7 C6', 'C G7', 'C7', 'C7 A7 D7 G7']);
  assert.deepEqual([...ver(o, 1)].sort(), ['F F/C', 'F F6 F7 F6', 'F7'], 'el IV: sin turnaround ni vaivenes del I');
  assert.deepEqual([...ver(o, 2)].sort(), ['G G6 G7 G6', 'G7 G7/D'], 'el V7 ya es dominante: boogie y bajo, sin I7');
  assert.ok(ver(o, 3).includes('C C6 C7 C6'));
});

test('groove: deslizamiento IV → #IV° → I/5 solo de IV hacia I; el turnaround solo desde el I; el vaivén usa el V7 del tono', () => {
  assert.ok(ver(M.opciones(['F', 'C'], 6, 'C'), 0).includes('F7 F#dim7 C/G'));
  assert.ok(!ver(M.opciones(['F', 'G'], 6, 'C'), 0).includes('F7 F#dim7 C/G'), 'IV hacia V no desliza');
  assert.ok(!ver(M.opciones(['F', 'C'], 6, 'C'), 0).includes('C7 A7 D7 G7'), 'el turnaround pertenece al I');
  assert.ok(ver(M.opciones(['G', 'D'], 6, 'G'), 0).includes('G D7'), 'en Sol, el vaivén es G → D7');
  assert.ok(ver(M.opciones(['G', 'D'], 6, 'G'), 0).includes('G7') && ver(M.opciones(['G', 'D'], 6, 'G'), 0).includes('G F'), 'I7 de blues y bVII de Sol');
  assert.deepEqual(J(M.opciones(['F', 'C'], 6, 'C'))[0].find(x => x.id === 'bluesSlide').notas[2], ['G', 'C', 'E'], 'C/G lleva la quinta en el bajo');
  assert.ok(ver(M.opciones(['Am', 'Dm'], 6, 'C'), 0).includes('Am Am/E'), 'un menor también lleva la quinta en el bajo');
  assert.ok(!M.opciones(['Am'], 6, 'C')[0].some(x => ['bluesDominant', 'boogieShuffle', 'mixolydianVamp', 'tonicDominantVamp'].includes(x.id)), 'el menor no es blues mayor');
  assert.deepEqual(J(M.opciones(['N.C.'], 6, 'C')), [[]]);
});

test('acumular hasta el nivel 6 trae jazz y groove juntos, sin repetir', () => {
  const todo = M.opciones(['C', 'F', 'G7', 'C'], 6, 'C', true);
  const niveles = new Set(J(todo[0]).map(x => x.nivel));
  assert.deepEqual([...niveles].sort(), [1, 2, 3, 4, 5, 6]);
  for (const lista of todo) { const v = new Set(); for (const x of J(lista)) { assert.ok(!v.has(x.acordes.join(' ')), 'repetida: ' + x.acordes); v.add(x.acordes.join(' ')); } }
});

test('las sugerencias se escriben como pide el tono', () => {
  const textos = t => M.opciones(t[1], 6, t[0], true).flat().map(o => o.acordes.join(' ') + ' ' + o.porque).join(' ');
  assert.doesNotMatch(textos(['E', ['E', 'B', 'C#m', 'A']]), /\b(Abm|Ebm|Ab7|Eb7|Bb7)/);
  assert.match(textos(['E', ['E', 'B', 'C#m', 'A']]), /G#m/);
});
