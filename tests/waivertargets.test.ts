import { strict as assert } from 'node:assert';
import { test } from 'node:test';
import { freeAgents, startingBar, waiverTargets, type TargetPlayer } from '../src/lib/waiverTargets.ts';

const P = (id: string, pos: string, projection: number, adds = 0): TargetPlayer =>
  ({ id, name: `Player ${id}`, pos, team: 'KC', projection, adds });

const SLOTS = { QB: 1, RB: 2, WR: 2, TE: 1, FLEX: 1 };

const roster: TargetPlayer[] = [
  P('qb1', 'QB', 20),
  P('rb1', 'RB', 16), P('rb2', 'RB', 11), P('rb3', 'RB', 6),
  P('wr1', 'WR', 15), P('wr2', 'WR', 12), P('wr3', 'WR', 9),
  P('te1', 'TE', 8),
];

test('the bar is the worst man actually starting, not the worst on the roster', () => {
  // RB3 at 6 is on the bench; the flex goes to WR3 at 9, so the bar at WR is 9, not 12.
  const bar = startingBar(roster, SLOTS);
  assert.equal(bar.get('RB')?.id, 'rb2', 'two RB places, so RB2 holds the last one');
  assert.equal(bar.get('WR')?.id, 'wr3', 'WR3 takes the flex, so he is the bar');
  assert.equal(bar.get('QB')?.id, 'qb1');
});

test('a pickup is measured against the man he would replace', () => {
  const t = waiverTargets(roster, [P('free1', 'RB', 14)], SLOTS);
  assert.equal(t.length, 1);
  assert.equal(t[0].replaces?.id, 'rb2', 'he beats the second running back');
  assert.equal(t[0].gain, 3);
});

test('a player who improves nothing is not a target', () => {
  // Better than the bench, worse than anyone starting.
  const t = waiverTargets(roster, [P('free2', 'RB', 7)], SLOTS);
  assert.deepEqual(t, []);
});

test('an empty position makes the whole projection the gain', () => {
  const thin = roster.filter((p) => p.pos !== 'TE');
  const t = waiverTargets(thin, [P('te9', 'TE', 7)], SLOTS);
  assert.equal(t[0].gain, 7);
  assert.equal(t[0].replaces, null);
});

test('players already on the roster are not offered back', () => {
  const t = waiverTargets(roster, [P('rb1', 'RB', 16), P('free3', 'RB', 13)], SLOTS);
  assert.deepEqual(t.map((x) => x.player.id), ['free3']);
});

test('the bigger improvement leads, whatever is trending', () => {
  // The bar at RB is rb2 on 11, so these gain 3 and 4. Both clear the floor; the
  // one everybody is adding still does not get to jump the better one.
  const t = waiverTargets(roster, [P('small', 'RB', 14, 999999), P('big', 'RB', 15, 1)], SLOTS);
  assert.deepEqual(t.map((x) => x.player.id), ['big', 'small']);
});

test('a gain inside the projections own error is not offered at all', () => {
  // One point better than the man he would replace. That difference is smaller than
  // the error on either projection, so presenting it as an upgrade would be inventing
  // a signal: it is excluded rather than ranked last.
  const t = waiverTargets(roster, [P('noise', 'RB', 12, 999999)], SLOTS);
  assert.deepEqual(t, [], 'a one-point edge is not information');
});

test('between equal improvements the one being added faster leads', () => {
  const t = waiverTargets(roster, [P('quiet', 'WR', 13, 10), P('hot', 'WR', 13, 50000)], SLOTS);
  assert.deepEqual(t.map((x) => x.player.id), ['hot', 'quiet']);
});

test('a trivial gain is not worth a claim', () => {
  const t = waiverTargets(roster, [P('marginal', 'RB', 11.4)], SLOTS);
  assert.deepEqual(t, [], 'four tenths of a point is not advice');
});

test('the floor is the documented one, so a change to it fails loudly here', () => {
  // 11 is the bar at RB. Exactly two points clears; a hair under does not.
  assert.equal(waiverTargets(roster, [P('at', 'RB', 13)], SLOTS).length, 1);
  assert.equal(waiverTargets(roster, [P('under', 'RB', 12.9)], SLOTS).length, 0);
});

test('a kicker is ignored in a lineup that does not start one', () => {
  const t = waiverTargets(roster, [P('k1', 'K', 30)], SLOTS);
  assert.deepEqual(t, []);
});

test('the list is capped so it stays a shortlist', () => {
  const many = Array.from({ length: 30 }, (_, i) => P(`f${i}`, 'WR', 14 + i / 100));
  assert.equal(waiverTargets(roster, many, SLOTS, { limit: 5 }).length, 5);
});

test('an injured man holds no starting place, so his spot is open', () => {
  // A scanned roster carries players the ranked board leaves out, who arrive with no
  // projection. He should still be listed as yours, and should not block a pickup.
  const hurt: TargetPlayer[] = [
    P('qb1', 'QB', 20),
    P('rb1', 'RB', 16), { ...P('rbIR', 'RB', 0), name: 'Injured Back' },
    P('wr1', 'WR', 15), P('wr2', 'WR', 12),
    P('te1', 'TE', 8),
  ];
  const bar = startingBar(hurt, SLOTS);
  assert.equal(bar.get('RB')?.id, 'rbIR', 'he is nominally in the lineup at zero');
  const t = waiverTargets(hurt, [P('free', 'RB', 9)], SLOTS);
  assert.equal(t[0].gain, 9, 'so anyone playing is a nine-point upgrade on him');
  assert.equal(t[0].replaces?.id, 'rbIR');
});

test('a connected league says exactly who is free', () => {
  const everyone = [P('a', 'RB', 10), P('b', 'RB', 9), P('c', 'WR', 8), P('d', 'WR', 7)];
  const teams = [{ playerIds: ['a'] }, { playerIds: ['c', 'd'] }];
  assert.deepEqual(freeAgents(everyone, teams).map((p) => p.id), ['b']);
});

test('nobody rostered slips through on a league with empty teams', () => {
  const everyone = [P('a', 'RB', 10), P('b', 'RB', 9)];
  assert.deepEqual(freeAgents(everyone, [{ playerIds: [] }]).map((p) => p.id), ['a', 'b']);
});

test('a star who is rostered is not offered, however good he is', () => {
  // The old guess ranked by board position and offered anyone deep enough down it.
  // Knowing the rosters removes the guess in both directions.
  const everyone = [P('star', 'WR', 25), P('spare', 'WR', 11)];
  const free = freeAgents(everyone, [{ playerIds: ['star'] }]);
  const t = waiverTargets(roster, free, SLOTS);
  assert.deepEqual(t.map((x) => x.player.id), ['spare']);
});

test('a kicker you already have is never replaced by another kicker', () => {
  const roster: TargetPlayer[] = [
    { id: 'k1', name: 'Cam Little', pos: 'K', team: 'JAX', projection: 8 },
    { id: 'rb1', name: 'Weak Back', pos: 'RB', team: 'NYJ', projection: 6 },
  ];
  const available: TargetPlayer[] = [
    { id: 'k2', name: 'Better Kicker', pos: 'K', team: 'BAL', projection: 11 },
    { id: 'rb2', name: 'Better Back', pos: 'RB', team: 'DET', projection: 12 },
  ];
  const slots = { QB: 1, RB: 2, WR: 2, TE: 1, FLEX: 1, K: 1, DEF: 1 };
  const out = waiverTargets(roster, available, slots);
  // The kicker projects three points better and is still not advice.
  assert.ok(!out.some((t) => t.pos === 'K'), 'should not suggest a kicker over an existing one');
  assert.ok(out.some((t) => t.player.id === 'rb2'), 'should still suggest the running back');
});

test('a kicker is suggested when the slot is empty', () => {
  const roster: TargetPlayer[] = [{ id: 'rb1', name: 'A Back', pos: 'RB', team: 'NYJ', projection: 12 }];
  const available: TargetPlayer[] = [{ id: 'k2', name: 'Some Kicker', pos: 'K', team: 'BAL', projection: 9 }];
  const out = waiverTargets(roster, available, { QB: 1, RB: 2, WR: 2, TE: 1, FLEX: 1, K: 1, DEF: 1 });
  assert.ok(out.some((t) => t.pos === 'K'), 'an unfilled kicker slot is a lineup you cannot field');
});

test('a kicker who cannot play is a slot to fill, not a slot that is taken', () => {
  const roster: TargetPlayer[] = [
    { id: 'k1', name: 'Hurt Kicker', pos: 'K', team: 'JAX', projection: 9, out: true },
    { id: 'rb1', name: 'A Back', pos: 'RB', team: 'NYJ', projection: 14 },
  ];
  const available: TargetPlayer[] = [{ id: 'k2', name: 'Fit Kicker', pos: 'K', team: 'BAL', projection: 8 }];
  const slots = { QB: 1, RB: 2, WR: 2, TE: 1, FLEX: 1, K: 1, DEF: 1 };
  const out = waiverTargets(roster, available, slots);
  // He projects LOWER than the injured man and is still the right call, because the
  // injured man scores nothing at all.
  assert.ok(out.some((t) => t.player.id === 'k2'), 'should offer a kicker when yours cannot play');
});
