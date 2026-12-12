// Pruebas de src/music/analisis.ts: canciones con la misma progresión, tono y grafía. Se importa el .ts directo (Node quita los tipos).
import test from 'node:test';
import assert from 'node:assert/strict';
import * as A from '../src/music/analisis.ts';
const C = (titulo, tono, ...partes) => ({ titulo, tono, partes: partes.map(([nombre, prog, t]) => ({ nombre, prog, ...(t ? { tono: t } : {}) })) });
const titulos = r => r.map(x => x.c.titulo);

test('firma: un bloque repetido y los acordes seguidos iguales se reducen', () => {
  const f = (prog, tono) => A.firmaDe(A.fichasDeParte({ prog }, tono));
  assert.deepEqual(f('G D Em C', 'G'), ['I', 'V', 'vi', 'IV']);
  assert.deepEqual(f('G D Em C | G D Em C', 'G'), ['I', 'V', 'vi', 'IV'], 'el ciclo repetido cuenta una vez');
  assert.deepEqual(f('G G D D Em Em C C', 'G'), ['I', 'V', 'vi', 'IV'], 'acordes repetidos seguidos cuentan una vez');
  assert.deepEqual(f('Gmaj7 D7 Em7 Cadd9/E', 'G'), ['I', 'V', 'vi', 'IV'], 'extensiones y bajo no cambian la firma');
  assert.deepEqual(f('C G Am F', 'C'), f('G D Em C', 'G'), 'el tono no importa');
});

test('canciones con la misma progresión: igual, mismo ciclo, y lo que NO cuenta', () => {
  const actual = C('Actual', 'G', ['Coro', 'G D Em C']);
  const lista = [
    actual,
    C('Otra en Do', 'C', ['Coro', 'C G Am F']),                                 // igual
    C('Misma por Am', 'C', ['Verso', 'Am F C G']),                              // mismo ciclo, empieza en otro acorde
    C('Repetida', 'D', ['A', 'D A Bm G | D A Bm G']),                           // igual (ciclo repetido)
    C('Otra distinta', 'G', ['A', 'G C D G']),                                  // no
    C('Solo dos acordes', 'G', ['A', 'G D G D']),                               // no: demasiado corta para comparar
    C('Sin partes', 'G'),                                                       // no
    { ...C('Borrada', 'G', ['A', 'G D Em C']), borrada: true },                 // no
    C('En otro tono por parte', 'F', ['A', 'F C Dm Bb']),                       // igual (F C Dm Bb en F = I V vi IV)
  ];
  const r = A.relacionadas(actual, lista);
  assert.deepEqual(titulos(r).sort(), ['En otro tono por parte', 'Misma por Am', 'Otra en Do', 'Repetida']);
  assert.equal(r.find(x => x.c.titulo === 'Misma por Am').tipo, 'ciclo');
  assert.equal(r.find(x => x.c.titulo === 'Otra en Do').tipo, 'igual');
  assert.equal(r[r.length - 1].c.titulo, 'Misma por Am', 'las iguales van antes que las de mismo ciclo');
  assert.ok(!titulos(r).includes('Actual'), 'no se lista a sí misma');
  assert.deepEqual(A.relacionadas(C('Sola', 'C'), lista), []);
  assert.deepEqual(A.relacionadas(null, lista), []);
});

test('relación: el ciclo solo vale de 4 a 8 acordes (I–IV–V no es «lo mismo» que IV–V–I)', () => {
  assert.equal(A.relacion(['I', 'IV', 'V'], ['IV', 'V', 'I']), null);
  assert.equal(A.relacion(['I', 'V', 'vi', 'IV'], ['vi', 'IV', 'I', 'V']), 'ciclo');
  assert.equal(A.relacion(['I', 'V', 'vi', 'IV'], ['I', 'V', 'vi', 'IV']), 'igual');
  assert.equal(A.relacion(['I', 'V'], ['I', 'V']), null);
});

test('tonalidad: sugiere otro tono solo si los acordes encajan claramente peor; relativos y grafía', () => {
  const S = c => A.sugerirTono(c);
  assert.equal(S(C('Bien', 'G', ['A', 'G D Em C | G D Em C'])), null);
  assert.equal(S(C('Relativo (Em)', 'Em', ['A', 'G D Em C'])), null, 'Em y G comparten acordes: no se opina');
  assert.equal(S(C('Mal tono', 'D', ['A', 'Eb Bb Cm Ab | Eb Bb Cm Ab'])).tono, 'Eb');
  assert.equal(S(C('Sostenido de más', 'F#', ['A', 'F C Dm Bb'])).tono, 'F');
  assert.equal(S(C('Menor por mayor', 'C', ['A', 'Am G F E | Am G F E'])).tono, 'Am');
  assert.equal(S(C('Do# con bemoles', 'C#', ['A', 'Db Gb Ab Db | Db Gb Ab Db'])).tono, 'Db');
  assert.equal(S(C('Reb con sostenidos', 'Db', ['A', 'C# F# G# C#'])).tono, 'C#');
  assert.equal(S(C('Muy corta', 'D', ['A', 'Eb Bb'])), null);
  assert.equal(S(C('Parte con tono propio', 'D', ['A', 'Eb Bb Cm Ab', 'F'])), null, 'las partes con tono propio no cuentan');
  assert.equal(S(null), null);
});

test('tonalidad: los acordes de la letra cuentan, y las etiquetas como [Coro] no son acordes', () => {
  const conLetra = (tono, letra) => ({ titulo: 'L', tono, partes: [], letra });
  assert.equal(A.sugerirTono(conLetra('D', '[Coro]\n[Eb]Cuando [Bb]sol\n[Cm]y la [Ab]noche')).tono, 'Eb');
  assert.equal(A.sugerirTono(conLetra('G', '[Intro]\n[Verso]\n[Estribillo]\n[Coro]\n[G]a [D]b [Em]c [C]d')), null, 'etiquetas fuera, acordes bien');
  assert.equal(A.sugerirTono(conLetra('D', '[Coro]\n[Verso]\n[Puente]\n[Bridge]')), null, 'sin acordes no opina');
});

test('grafía: en cada tono se escribe A# o Bb según el número romano menos alterado (caso real: A# y Bb mezclados en B/G#m)', () => {
  const g = (tono, partesTexto, letra = '') => A.revisarGrafias({ tono, partesTexto, letra });
  const r = g('B', 'Coro/Verso: D#m C# B-G#m A#\nPuente: B C# G#m B Bb');
  assert.deepEqual(r.cambios, [{ de: 'Bb', a: 'A#' }]);
  assert.equal(r.partesTexto, 'Coro/Verso: D#m C# B-G#m A#\nPuente: B C# G#m B A#');
  assert.deepEqual(g('G#m', 'Puente: Bb').cambios, [{ de: 'Bb', a: 'A#' }]);
  assert.deepEqual(g('G', 'Verso: G Bb C D').cambios, [], 'Bb en Sol es el ♭III: está bien');
  assert.deepEqual(g('Bb', 'Verso: Bb Eb F').cambios, []);
  assert.deepEqual(g('Eb', 'Verso: Eb G# Bb').cambios, [{ de: 'G#', a: 'Ab' }]);
  assert.equal(g('B', 'Verso: Bbm7/Db // pista Bb').partesTexto, 'Verso: A#m7/C# // pista Bb', 'cambia raíz y bajo, no la pista');
  assert.equal(g('G', 'Coro (B): Bb C#', '').partesTexto, 'Coro (B): A# C#', 'una parte con tono propio se revisa con su tono');
  assert.equal(g('B', 'Verso: B', '[Coro]\n[Bb]hola [G#m]sol').letra, '[Coro]\n[A#]hola [G#m]sol', 'también en la letra; [Coro] no es acorde');
  assert.equal(g('', 'Verso: Bb').cambios.length, 0, 'sin tono no opina');
});

test('tonalidad: partes con tono propio y canciones enteras (para importar)', () => {
  const cancion = { titulo: 'X', tono: 'G', partes: [{ nombre: 'Verso', tono: '', prog: 'G D | Em C' }, { nombre: 'Coro', tono: 'D', prog: 'Eb Bb | Cm Ab' }, { nombre: 'Puente', tono: 'A', prog: 'A E | F#m D' }] };
  assert.deepEqual(A.sugerirTonosPartes(cancion), [{ nombre: 'Coro', de: 'D', a: 'Eb' }], 'solo el Coro está mal');
  assert.equal(A.sugerirTono(cancion), null, 'el tono de la canción (sin las partes con tono propio) está bien');
  const r = A.corregirCancion({ titulo: 'Y', tono: 'B', partes: [{ nombre: 'Coro', tono: '', prog: 'D#m C# B | G#m A#' }, { nombre: 'Puente', tono: '', prog: 'B C# G#m B Bb' }], letra: '[Bb]hola' });
  assert.equal(r.cancion.tono, 'D#m'); assert.equal(r.cancion.partes[1].prog, 'B C# G#m B A#'); assert.equal(r.cancion.letra, '[A#]hola');
  assert.ok(r.cambios.length >= 2);
  const igual = A.corregirCancion({ titulo: 'Z', tono: 'G', partes: [{ nombre: 'V', tono: '', prog: 'G D | Em C' }] });
  assert.deepEqual(igual.cambios, [], 'una canción bien escrita no cambia');
});
