import { test } from 'node:test';
import assert from 'node:assert/strict';
import { defaultSettings } from '../src/lib/scoring.ts';
import { analyzeTrade, computeTradeValues } from '../src/lib/tradeEngine.ts';
import type { Player, Position } from '../src/lib/types.ts';

const COUNTS: Record<Position, number> = { QB: 40, RB: 90, WR: 110, TE: 40, K: 32, DEF: 32 };
const TOP: Record<Position, number> = { QB: 380, RB: 300, WR: 300, TE: 220, K: 150, DEF: 150 };

function pool() {
  const players: Player[] = [];
  const pts = new Map<string, number>();
  for (const pos of Object.keys(COUNTS) as Position[]) {
    for (let i = 0; i < COUNTS[pos]; i++) {
      const id = `${pos}${i}`;
      players.push({ id, name: id, pos, team: 'X', age: 25, exp: 3, injury: null, injuryNotes: null, rank: i, depth: 1 });
      pts.set(id, TOP[pos] * 0.97 ** i);
    }
  }
  return { players, values: computeTradeValues(players, (p) => pts.get(p.id) ?? 0, defaultSettings()) };
}

const by = (players: Player[], ...ids: string[]) => ids.map((id) => players.find((p) => p.id === id)!);

test('values: the top player is 100 and bench players keep a little value', () => {
  const { values } = pool();
  const max = Math.max(...[...values.values()].map((v) => v.value));
  assert.equal(Math.round(max), 100);
  assert.ok(values.get('WR80')!.value > 0 && values.get('WR80')!.value < 3);
});

test('swapping equal players is fair', () => {
  const { players, values } = pool();
  const r = analyzeTrade(by(players, 'RB5'), by(players, 'WR5'), values);
  assert.equal(r.verdict, 'fair');
});

test('a star for two depth players is a loss, even though more total points come back', () => {
  const { players, values } = pool();
  const r = analyzeTrade(by(players, 'RB0'), by(players, 'RB20', 'WR22'), values);
  assert.equal(r.verdict, 'lose');
  assert.ok(r.reasons.some((x) => x.includes('RB0 is the best player') && x.includes('give up')));
  assert.ok(r.reasons.some((x) => x.includes('extra player')));
});

test('consolidating two good players into a star is reported as a roster-spot gain', () => {
  const { players, values } = pool();
  const r = analyzeTrade(by(players, 'WR8', 'RB9'), by(players, 'WR1'), values);
  assert.ok(r.reasons.some((x) => x.includes('opens 1 roster spot')));
  assert.ok(['win', 'fair', 'lose'].includes(r.verdict));
});

test('injured players received are flagged', () => {
  const { players, values } = pool();
  const hurt = { ...by(players, 'RB3')[0], injury: 'IR' };
  const r = analyzeTrade(by(players, 'RB4'), [hurt], values);
  assert.ok(r.reasons.some((x) => x.includes('listed IR')));
});
