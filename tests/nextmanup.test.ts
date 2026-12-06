import { test } from 'node:test';
import assert from 'node:assert/strict';
import { findNextManUp } from '../src/lib/insights.ts';
import { projectAll, type GameLog } from '../src/lib/projectionEngine.ts';
import { defaultSettings } from '../src/lib/scoring.ts';
import type { Player, Position } from '../src/lib/types.ts';

const p = (id: string, pos: Position, depth: number, injury: string | null = null): Player =>
  ({ id, name: id, pos, team: 'AAA', age: 26, exp: 4, injury, injuryNotes: null, rank: 1, depth });

function logs(): GameLog[] {
  const out: GameLog[] = [];
  for (let week = 1; week <= 12; week++) {
    const g = (id: string, stats: Record<string, number>) => out.push({ playerId: id, season: 2025, week, team: 'AAA', stats: { gp: 1, ...stats } });
    g('QB1', { pass_att: 35, pass_cmp: 23, pass_yd: 260, pass_td: 2, pass_int: 0.8 });
    g('RB1', { rush_att: 18, rush_yd: 85, rush_td: 0.7, rec_tgt: 4, rec: 3, rec_yd: 25 });
    g('RB2', { rush_att: 5, rush_yd: 20, rec_tgt: 1, rec: 1, rec_yd: 6 });
    g('WR1', { rec_tgt: 9, rec: 6, rec_yd: 85, rec_td: 0.6 });
    g('WR2', { rec_tgt: 7, rec: 4.5, rec_yd: 55, rec_td: 0.3 });
    g('WR3', { rec_tgt: 3, rec: 2, rec_yd: 22, rec_td: 0.1 });
    g('TE1', { rec_tgt: 6, rec: 4, rec_yd: 45, rec_td: 0.3 });
  }
  return out;
}

function run(injured: Record<string, string>) {
  const base = [p('QB1', 'QB', 1), p('RB1', 'RB', 1), p('RB2', 'RB', 2), p('WR1', 'WR', 1), p('WR2', 'WR', 2), p('WR3', 'WR', 3), p('TE1', 'TE', 1)];
  const players = Object.fromEntries(base.map((x) => [x.id, { ...x, injury: injured[x.id] ?? null }]));
  const healthy = Object.fromEntries(base.map((x) => [x.id, x]));
  const s = defaultSettings();
  return findNextManUp(players, projectAll(players, logs(), { seasonGames: 17 }), projectAll(healthy, logs(), { seasonGames: 17 }), s);
}

test('the backup RB is listed as a handcuff when the starter is out', () => {
  const list = run({ RB1: 'Out' });
  const rb2 = list.find((x) => x.player.id === 'RB2');
  assert.ok(rb2, JSON.stringify(list.map((x) => x.player.id)));
  assert.equal(rb2!.role, 'Handcuff');
  assert.equal(rb2!.causes[0].id, 'RB1');
});

test('established starters who gain a little are not listed', () => {
  const list = run({ WR2: 'Out' });
  assert.ok(!list.some((x) => x.player.id === 'WR1'), 'WR1 is a starter, not a pickup');
  assert.ok(!list.some((x) => x.player.id === 'TE1'), 'a different position never counts');
});
