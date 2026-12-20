import assert from 'node:assert/strict';
import { test } from 'node:test';
import { phi, weekWinChance, winsAdded, worthIt, WEEKLY_SD } from '../src/lib/wins.ts';

test('phi matches known normal values', () => {
  assert.ok(Math.abs(phi(0) - 0.5) < 1e-6);
  assert.ok(Math.abs(phi(1) - 0.8413) < 1e-3);
  assert.ok(Math.abs(phi(-1) - 0.1587) < 1e-3);
  assert.ok(Math.abs(phi(1.96) - 0.975) < 1e-3);
});

test('reproduces the published worked example', () => {
  // The source model: a player worth 7.7 points above average lifts a team's weekly
  // win chance to a stated 64%. If this does not come out, the model is miswired.
  const got = weekWinChance(7.7, WEEKLY_SD);
  assert.ok(Math.abs(got - 0.639) < 0.002, `expected ~0.639, got ${got.toFixed(4)}`);
});

test('a point a week is worth about three tenths of a win over a season', () => {
  assert.equal(winsAdded(1, 16), 0.3);
});

test('no weeks left, no wins to add', () => {
  assert.equal(winsAdded(5, 0), 0);
});

test('more points is never fewer wins', () => {
  let last = -Infinity;
  for (const g of [0, 0.5, 1, 2, 3, 5, 8]) {
    const w = winsAdded(g, 10);
    assert.ok(w >= last, `${g} gave ${w}, below the previous ${last}`);
    last = w;
  }
});

test('worthIt says what a claim buys, and admits when it buys little', () => {
  assert.match(worthIt(4, 4), /\+0\.[1-9] win/);
  assert.match(worthIt(0.2, 3), /under a tenth of a win/);
  assert.match(worthIt(5, 1), /1 week left/);
  assert.match(worthIt(5, 0), /season is over/);
});
