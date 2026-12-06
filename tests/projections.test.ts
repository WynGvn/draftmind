import { test } from 'node:test';
import assert from 'node:assert/strict';
import { projectAll, type GameLog } from '../src/lib/projectionEngine.ts';
import type { Player, Position } from '../src/lib/types.ts';

function player(id: string, pos: Position, depth: number | null, extra: Partial<Player> = {}): Player {
  return { id, name: id, pos, team: 'AAA', age: 26, exp: 4, injury: null, injuryNotes: null, rank: 1, depth, ...extra };
}

/** 12 games of a stable offense: QB1 throws 35 times, RB1 gets 18 carries, WR1 9 targets, and so on. */
function season(): GameLog[] {
  const logs: GameLog[] = [];
  for (let week = 1; week <= 12; week++) {
    const g = (playerId: string, stats: Record<string, number>) =>
      logs.push({ playerId, season: 2025, week, team: 'AAA', stats: { gp: 1, ...stats } });
    g('QB1', { pass_att: 35, pass_cmp: 23, pass_yd: 260, pass_td: 2, pass_int: 1, rush_att: 3, rush_yd: 15 });
    g('RB1', { rush_att: 18, rush_yd: 80, rush_td: 0.6, rec_tgt: 4, rec: 3, rec_yd: 22 });
    g('RB2', { rush_att: 5, rush_yd: 20, rec_tgt: 2, rec: 1.5, rec_yd: 10 });
    g('WR1', { rec_tgt: 9, rec: 6, rec_yd: 85, rec_td: 0.6 });
    g('WR2', { rec_tgt: 7, rec: 4.5, rec_yd: 55, rec_td: 0.3 });
    g('WR3', { rec_tgt: 5, rec: 3, rec_yd: 35, rec_td: 0.2 });
    g('TE1', { rec_tgt: 6, rec: 4, rec_yd: 45, rec_td: 0.3 });
    g('K1', { fgm: 2, xpm: 2, pts_std: 8, pts_ppr: 8, pts_half_ppr: 8 });
  }
  return logs;
}

function roster(overrides: Record<string, Partial<Player>> = {}): Record<string, Player> {
  const list = [
    player('QB1', 'QB', 1), player('QB2', 'QB', 2), player('RB1', 'RB', 1), player('RB2', 'RB', 2),
    player('WR1', 'WR', 1), player('WR2', 'WR', 2), player('WR3', 'WR', 3), player('TE1', 'TE', 1), player('K1', 'K', 1),
  ];
  return Object.fromEntries(list.map((p) => [p.id, { ...p, ...(overrides[p.id] ?? {}) }]));
}

const ctx = { seasonGames: 17 };

test('healthy team: projections follow each player\'s recent role', () => {
  const proj = projectAll(roster(), season(), ctx);
  const wr1 = proj.get('WR1')!;
  assert.ok(Math.abs(wr1.week.rec_tgt - 9) < 1, `WR1 targets ${wr1.week.rec_tgt}`);
  assert.ok(Math.abs(proj.get('RB1')!.week.rush_att - 18) < 1.5);
  assert.ok(Math.abs(proj.get('QB1')!.week.pass_att - 35) < 1.5);
  assert.ok(proj.get('WR1')!.week.pts_ppr > proj.get('WR2')!.week.pts_ppr);
  assert.ok(proj.get('K1')!.week.pts_std > 7);
});

test('WR1 out: his targets go mostly to the other receivers, and the app says why', () => {
  const healthy = projectAll(roster(), season(), ctx);
  const proj = projectAll(roster({ WR1: { injury: 'Out' } }), season(), ctx);
  assert.equal(proj.get('WR1')!.week.pts_ppr, 0);
  const gain = proj.get('WR2')!.week.rec_tgt - healthy.get('WR2')!.week.rec_tgt;
  assert.ok(gain > 2, `WR2 gained ${gain} targets`);
  assert.ok(proj.get('WR2')!.week.rec_tgt - healthy.get('WR2')!.week.rec_tgt > proj.get('RB1')!.week.rec_tgt - healthy.get('RB1')!.week.rec_tgt);
  assert.ok(proj.get('WR2')!.notes.some((n) => n.includes('WR1') && n.includes('targets')), proj.get('WR2')!.notes.join(' | '));
  // Season view: one missed game barely moves his season.
  assert.ok(proj.get('WR1')!.season.pts_ppr > healthy.get('WR1')!.season.pts_ppr * 0.85);
});

test('only healthy running back inherits the starter\'s workload', () => {
  const proj = projectAll(roster({ RB1: { injury: 'IR' } }), season(), ctx);
  const rb2 = proj.get('RB2')!;
  assert.ok(rb2.week.rush_att > 15, `RB2 carries ${rb2.week.rush_att}`);
  assert.ok(rb2.notes.some((n) => n.includes('carries') && n.includes('RB1')));
  assert.ok(proj.get('RB1')!.expectedGames < 11);
  // The quarterback does not absorb running back carries.
  const healthy = projectAll(roster(), season(), ctx);
  assert.ok(proj.get('QB1')!.week.rush_att - healthy.get('QB1')!.week.rush_att < 0.05);
  assert.ok(!proj.get('QB1')!.notes.some((n) => n.includes('carries')));
});

test('starting QB out: the backup throws, and receivers lose some efficiency', () => {
  const healthy = projectAll(roster(), season(), ctx);
  const proj = projectAll(roster({ QB1: { injury: 'Out' } }), season(), ctx);
  assert.equal(proj.get('QB1')!.week.pass_att, 0);
  assert.ok(proj.get('QB2')!.week.pass_att > 30, `QB2 attempts ${proj.get('QB2')!.week.pass_att}`);
  assert.ok(proj.get('QB2')!.notes.some((n) => n.startsWith('Starts at QB')), proj.get('QB2')!.notes.join(' | '));
  assert.ok(!proj.get('QB2')!.notes.some((n) => n.includes('carries')), 'QB notes never mention carries');
  const ratio = proj.get('WR1')!.week.rec_yd / healthy.get('WR1')!.week.rec_yd;
  assert.ok(ratio < 0.97 && ratio > 0.7, `WR1 yards ratio ${ratio}`);
  assert.ok(proj.get('WR1')!.notes.some((n) => n.includes('QB2 at QB')), proj.get('WR1')!.notes.join(' | '));
});

test('rookie starter with no history fills a departed player\'s role', () => {
  const players = roster({ WR1: { team: 'BBB' } });
  players.ROOK = player('ROOK', 'WR', 1, { exp: 0 });
  players.WR2 = { ...players.WR2, depth: 2 };
  const proj = projectAll(players, season(), ctx);
  const rook = proj.get('ROOK')!;
  assert.ok(rook.week.rec_tgt > 5, `rookie targets ${rook.week.rec_tgt}`);
  assert.ok(rook.notes.some((n) => n.startsWith('Rookie')));
  // The departed WR1 now plays for a team with no history: he keeps a real role there.
  assert.ok(proj.get('WR1')!.week.rec_tgt > 5);
});

test('questionable player: partial availability, teammates gain a little', () => {
  const proj = projectAll(roster({ TE1: { injury: 'Questionable' } }), season(), ctx);
  const te = proj.get('TE1')!;
  assert.equal(te.availability, 0.75);
  assert.ok(Math.abs(te.week.rec_tgt - te.perGame.rec_tgt * 0.75) < 0.05);
});
