import assert from 'node:assert/strict';
import { test } from 'node:test';
import { bestLineup, closeCalls } from '../src/lib/lineup.ts';
import type { TargetPlayer } from '../src/lib/waiverTargets.ts';

const P = (id: string, pos: string, projection: number, out = false): TargetPlayer =>
  ({ id, name: id, pos, team: 'X', projection, out });

const SLOTS = { QB: 1, RB: 2, WR: 2, TE: 1, FLEX: 1, K: 1, DEF: 1 };

test('fills every slot with the best man at that position', () => {
  const roster = [
    P('qb1', 'QB', 22), P('qb2', 'QB', 18),
    P('rb1', 'RB', 17), P('rb2', 'RB', 14), P('rb3', 'RB', 9),
    P('wr1', 'WR', 16), P('wr2', 'WR', 13), P('wr3', 'WR', 11),
    P('te1', 'TE', 10), P('k1', 'K', 8), P('d1', 'DEF', 7),
  ];
  const { starters, bench } = bestLineup(roster, SLOTS);
  const seat = (slot: string) => starters.filter((s) => s.slot === slot).map((s) => s.player?.id);
  assert.deepEqual(seat('QB'), ['qb1']);
  assert.deepEqual(seat('RB'), ['rb1', 'rb2']);
  assert.deepEqual(seat('WR'), ['wr1', 'wr2']);
  assert.deepEqual(seat('TE'), ['te1']);
  // Flex takes the best of what the fixed slots did not want: wr3 on 11 beats rb3 on 9.
  assert.deepEqual(seat('FLEX'), ['wr3']);
  assert.ok(bench.some((p) => p.id === 'qb2'));
});

test('a man who cannot play does not hold a place, however well he projects', () => {
  const roster = [
    P('qb1', 'QB', 30, true), P('qb2', 'QB', 11),
    P('rb1', 'RB', 12), P('rb2', 'RB', 10), P('wr1', 'WR', 12), P('wr2', 'WR', 10),
    P('te1', 'TE', 8), P('k1', 'K', 8), P('d1', 'DEF', 7), P('rb3', 'RB', 6),
  ];
  const { starters, bench } = bestLineup(roster, SLOTS);
  const qb = starters.find((s) => s.slot === 'QB');
  assert.equal(qb?.player?.id, 'qb2', 'the man who is out cannot start');
  assert.ok(bench.some((p) => p.id === 'qb1'));
});

test('a slot nobody can fill is reported, not silently dropped', () => {
  const roster = [P('qb1', 'QB', 20), P('rb1', 'RB', 12)];
  const { starters, empty } = bestLineup(roster, SLOTS);
  assert.ok(empty.includes('WR'), 'no receivers should be reported as empty');
  assert.ok(empty.includes('K'));
  // Every slot still appears, so the card shows the hole rather than hiding it.
  assert.equal(starters.length, 9);
  assert.ok(starters.some((s) => s.slot === 'WR' && s.player === null));
});

test('the total counts only who is actually starting', () => {
  const roster = [
    P('qb1', 'QB', 20), P('rb1', 'RB', 10), P('rb2', 'RB', 9), P('wr1', 'WR', 8),
    P('wr2', 'WR', 7), P('te1', 'TE', 6), P('k1', 'K', 5), P('d1', 'DEF', 4),
    P('rb3', 'RB', 3), P('bench1', 'WR', 99, true),
  ];
  const { total } = bestLineup(roster, SLOTS);
  assert.equal(total, 20 + 10 + 9 + 8 + 7 + 6 + 5 + 4 + 3);
});

test('close calls flag the coin flips and leave the clear ones alone', () => {
  const roster = [
    P('qb1', 'QB', 20), P('qb2', 'QB', 19.5),
    P('rb1', 'RB', 15), P('rb2', 'RB', 14), P('rb3', 'RB', 4),
    P('wr1', 'WR', 13), P('wr2', 'WR', 12), P('wr3', 'WR', 2),
    P('te1', 'TE', 9), P('k1', 'K', 8), P('d1', 'DEF', 7),
  ];
  const lineup = bestLineup(roster, SLOTS);
  const calls = closeCalls(lineup, SLOTS);
  assert.ok(calls.some((c) => c.slot === 'QB' && c.over.id === 'qb2'), 'half a point apart is a coin flip');
  assert.ok(!calls.some((c) => c.starter.id === 'rb1'), 'eleven points clear is not a coin flip');
});
