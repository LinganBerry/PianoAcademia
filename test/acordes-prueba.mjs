// Acordes menos comunes: también cambian de tono.
import test from 'node:test';
import assert from 'node:assert/strict';
const T = await import('../src/music/transponer.ts');

test('6/9, alt, mMaj7 y disminuidos con «o» se transponen', () => {
  for (const [de, a] of [['C6/9', 'D6/9'], ['C6/9/E', 'D6/9/F#'], ['G7alt', 'A7alt'], ['CmMaj7', 'DmMaj7'], ['Co7', 'Do7'], ['D/F#', 'E/G#']]) assert.equal(T.acorde(de, 2, false), a);
});
test('las palabras normales siguen sin tocarse', () => {
  for (const x of ['Coro', 'Final', 'Bajo', 'Dale', 'Amor', 'Fade', 'NC']) assert.equal(T.acorde(x, 2, false), x);
});
