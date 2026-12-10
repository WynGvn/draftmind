import { strict as assert } from 'node:assert';
import { test } from 'node:test';
import { describe as line, findChanges, type PlayerState } from '../src/lib/changes.ts';

const s = (pts: number, status: string | null = null): PlayerState => ({ pts, status });

test('a meaningful rise is reported', () => {
  const c = findChanges({ a: s(8) }, { a: s(14) });
  assert.equal(c.length, 1);
  assert.equal(c[0].kind, 'rising');
});

test('hourly wobble is not', () => {
  assert.deepEqual(findChanges({ a: s(12) }, { a: s(13.2) }), []);
});

test('a big swing on an irrelevant player is not', () => {
  // Tripled his projection and still nobody is starting him.
  assert.deepEqual(findChanges({ a: s(1) }, { a: s(4) }), []);
});

test('being ruled out leads, and says what came off the board', () => {
  const c = findChanges({ a: s(16) }, { a: s(0, 'Out') });
  assert.equal(c[0].kind, 'ruled-out');
  assert.match(line(c[0], 'Bijan Robinson'), /Bijan Robinson is out — 16\.0 projected points/);
});

test('coming back from out is its own event', () => {
  const c = findChanges({ a: s(0, 'Out') }, { a: s(13) });
  assert.equal(c[0].kind, 'returning');
});

test('a player new to the pool is not an event', () => {
  assert.deepEqual(findChanges({}, { a: s(20) }), []);
});

test('rulings outrank drifting numbers', () => {
  const c = findChanges(
    { big: s(20), hurt: s(10) },
    { big: s(28), hurt: s(0, 'Out') },
  );
  assert.equal(c[0].id, 'hurt');
  assert.equal(c[1].id, 'big');
});

test('a questionable tag on a bench player is left alone', () => {
  assert.deepEqual(findChanges({ a: s(2) }, { a: s(2, 'Questionable') }), []);
});
