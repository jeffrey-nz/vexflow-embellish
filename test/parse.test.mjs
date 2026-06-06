/**
 * Unit tests for the pure-JS parsing layer (no VexFlow needed).
 * Run: npm test   (node --test)
 */
import test from 'node:test';
import assert from 'node:assert/strict';
import { parsePitch, parseTokens, groupGraces } from '../src/index.js';

test('parsePitch: naturals, sharps, flats', () => {
  assert.deepEqual(parsePitch('C4'), { step: 'c', alter: 0, octave: 4, midi: 60, key: 'c/4' });
  assert.equal(parsePitch('F#5').midi, 78);
  assert.equal(parsePitch('F#5').key, 'f#/5');
  assert.equal(parsePitch('Bb3').alter, -1);
  assert.equal(parsePitch('Bb3').key, 'bb/3');
  assert.equal(parsePitch('e4').step, 'e');   // case-insensitive
  assert.equal(parsePitch('nonsense'), null);
});

test('parseTokens: notes, rests, graces, chords, dots', () => {
  const ev = parseTokens('e4(g) c5(q) R(8) f5(16.) c4+e4+g4(q)');
  assert.equal(ev.length, 5);
  assert.equal(ev[0].type, 'grace');
  assert.equal(ev[1].type, 'note');
  assert.equal(ev[2].type, 'rest');
  assert.equal(ev[2].pitches.length, 0);
  assert.equal(ev[3].dotted, true);
  assert.equal(ev[4].pitches.length, 3);       // chord keeps every notehead
  assert.deepEqual(ev[4].pitches.map(p => p.key), ['c/4', 'e/4', 'g/4']);
});

test('parseTokens: skips garbage tokens', () => {
  assert.equal(parseTokens('c5(q) wat zz(99) d5(8)').length, 2);
});

test('groupGraces: graces attach to the following main note', () => {
  const g = groupGraces('e4(g) b4(g) d5(g) c5(q) f5(16.)');
  assert.equal(g.length, 2);                    // two main notes
  assert.equal(g[0].graces.length, 3);          // three graces lead into C5
  assert.equal(g[0].note.pitches[0].key, 'c/5');
  assert.equal(g[1].graces.length, 0);          // F5 has none
});

test('groupGraces: trailing graces attach to a null note', () => {
  const g = groupGraces('c5(q) d5(g)');
  assert.equal(g.length, 2);
  assert.equal(g[1].note, null);
  assert.equal(g[1].graces.length, 1);
});

test('groupGraces: no graces → plain passthrough', () => {
  const g = groupGraces('c5(q) e5(q)');
  assert.equal(g.length, 2);
  assert.ok(g.every(x => x.graces.length === 0));
});
