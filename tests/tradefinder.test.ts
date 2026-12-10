import { strict as assert } from 'node:assert';
import { test } from 'node:test';
import { findTrades, type FinderTeam } from '../src/lib/tradeFinder.ts';
import { defaultSettings } from '../src/lib/scoring.ts';
import type { LeagueSettings, Position, RankedPlayer } from '../src/lib/types.ts';

let n = 0;
const P = (pos: Position, proj: number, name = `p${++n}`): RankedPlayer =>
  ({ id: name, name, pos, team: 'FA', injury: null, proj, vor: proj } as unknown as RankedPlayer);

/** A small league: one of each, so a swap either helps the lineup or it does not. */
function settings(): LeagueSettings {
  const s = defaultSettings();
  return { ...s, slots: { QB: 1, RB: 1, WR: 1, TE: 1 } };
}

const values = (ps: RankedPlayer[], v = 50) => new Map(ps.map((p) => [p.id, { value: v }]));

test('finds the swap that fixes a hole on both sides', () => {
  const s = settings();
  // I have two good backs and nothing at tight end; they are the mirror image.
  const myRb1 = P('RB', 20, 'myRb1'), myRb2 = P('RB', 18, 'myRb2'), myTe = P('TE', 2, 'myTe');
  const mine = [P('QB', 20, 'myQb'), myRb1, myRb2, P('WR', 15, 'myWr'), myTe];
  const theirTe = P('TE', 17, 'theirTe');
  const them: FinderTeam = {
    id: 't2', name: 'Them',
    roster: [P('QB', 19, 'tQb'), P('RB', 4, 'tRb'), P('WR', 16, 'tWr'), theirTe, P('TE', 15, 'tTe2')],
  };
  const all = [...mine, ...them.roster];
  const ideas = findTrades(mine, [them], values(all), s);
  assert.ok(ideas.length > 0, 'there is an obvious trade here');
  assert.equal(ideas[0].give.pos, 'RB', 'I send a back');
  assert.equal(ideas[0].get.pos, 'TE', 'I get a tight end');
  assert.ok(ideas[0].youGain > 0 && ideas[0].theyGain > 0, 'both sides improve');
});

test('proposes nothing when neither side has a surplus to spare', () => {
  const s = settings();
  const mine = [P('QB', 20), P('RB', 18), P('WR', 16), P('TE', 14)];
  const them: FinderTeam = { id: 't2', name: 'Them', roster: [P('QB', 19), P('RB', 17), P('WR', 15), P('TE', 13)] };
  assert.deepEqual(findTrades(mine, [them], values([...mine, ...them.roster]), s), []);
});

test('will not suggest a trade the other owner should refuse', () => {
  const s = settings();
  // Their tight end is excellent and my spare back does nothing for them.
  const mine = [P('QB', 20), P('RB', 19), P('RB', 18), P('WR', 15), P('TE', 1)];
  const them: FinderTeam = {
    id: 't2', name: 'Them',
    roster: [P('QB', 21), P('RB', 20), P('RB', 19), P('WR', 18), P('TE', 17)],
  };
  const ideas = findTrades(mine, [them], values([...mine, ...them.roster]), s);
  assert.ok(ideas.every((i) => i.theyGain > 0), 'every suggestion helps them too');
});

test('refuses lopsided value even when the lineups both improve', () => {
  const s = settings();
  const myRb2 = P('RB', 18, 'myRb2');
  const mine = [P('QB', 20, 'q'), P('RB', 20, 'r1'), myRb2, P('WR', 15, 'w'), P('TE', 2, 't')];
  const star = P('TE', 19, 'star');
  const them: FinderTeam = { id: 't2', name: 'Them', roster: [P('QB', 19, 'tq'), P('RB', 3, 'tr'), P('WR', 16, 'tw'), star, P('TE', 16, 'tt2')] };
  const all = [...mine, ...them.roster];
  const lopsided = new Map(all.map((p) => [p.id, { value: p.id === 'star' ? 99 : 20 }]));
  const ideas = findTrades(mine, [them], lopsided, s);
  assert.ok(
    ideas.every((i) => i.get.id !== 'star'),
    'nobody is going to hand over a 99-value player for a 20; that offer is never made',
  );
  // It should still find the fair version of the same idea rather than giving up.
  assert.ok(ideas.some((i) => i.get.id === 'tt2'), 'the sensible tight end is still offered');
});

test('does not list the same player of mine over and over', () => {
  const s = settings();
  const mine = [P('QB', 20, 'q'), P('RB', 20, 'r1'), P('RB', 19, 'r2'), P('WR', 15, 'w'), P('TE', 1, 't')];
  const them: FinderTeam = {
    id: 't2', name: 'Them',
    roster: [P('QB', 18, 'tq'), P('RB', 2, 'tr'), P('WR', 14, 'tw'), P('TE', 16, 'te1'), P('TE', 15, 'te2'), P('TE', 14, 'te3')],
  };
  const ideas = findTrades(mine, [them], values([...mine, ...them.roster]), s);
  const givers = ideas.map((i) => i.give.id);
  assert.equal(new Set(givers).size, givers.length, 'one idea per player offered');
});

test('an empty roster on the other side is skipped, not crashed on', () => {
  const s = settings();
  const mine = [P('QB', 20), P('RB', 18)];
  assert.deepEqual(findTrades(mine, [{ id: 'x', name: 'Empty', roster: [] }], values(mine), s), []);
});
