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
  // 70.7% — the measured rate for questionable players, not a round guess. See WEEK_AVAILABILITY.
  assert.equal(te.availability, 0.707);
  assert.ok(Math.abs(te.week.rec_tgt - te.perGame.rec_tgt * 0.707) < 0.05);
});

// --- The reality check: efficiency only, both directions ---

/** A season where one receiver scores far above what his volume would normally return. */
function hotSeason(mult: number): GameLog[] {
  return season().map((l) =>
    l.playerId === 'WR2'
      ? { ...l, stats: { ...l.stats, rec: 4.5 * mult, rec_yd: 55 * mult, rec_td: 0.3 * mult } }
      : l,
  );
}

test('reality check cuts both ways', () => {
  const base = projectAll(roster(), season(), ctx).get('WR2')!.perGame.pts_ppr;
  const hot = projectAll(roster(), hotSeason(1.6), ctx).get('WR2')!.perGame.pts_ppr;
  const cold = projectAll(roster(), hotSeason(0.5), ctx).get('WR2')!.perGame.pts_ppr;
  assert.ok(hot > base, `hot ${hot} should beat base ${base}`);
  assert.ok(cold < base, `cold ${cold} should trail base ${base}`);
});

test('the response to a hot stretch is strongly sub-linear', () => {
  const base = projectAll(roster(), season(), ctx).get('WR2')!.perGame.pts_ppr;
  const wild = projectAll(roster(), hotSeason(4), ctx).get('WR2')!.perGame.pts_ppr;
  // Quadrupling a receiver's production over twelve games must not quadruple his
  // projection. About 84 targets against a yards-per-target stabilisation point of 205
  // earns him roughly a third of the credit; the rest regresses to the league. What
  // matters is the shape: a large real gain registers, and most of an outlier does not.
  assert.ok(wild > base * 1.3, `a genuine gain should register: ${wild} vs ${base}`);
  assert.ok(wild < base * 2.2, `${wild} should be far short of 4x ${base}`);
});

test('reality check does not fight a role change: it adjusts yield, never volume', () => {
  const healthy = projectAll(roster(), hotSeason(1.6), ctx);
  const out = projectAll(roster({ WR1: { injury: 'Out' } }), hotSeason(1.6), ctx);
  const gained = out.get('WR2')!.week.rec_tgt - healthy.get('WR2')!.week.rec_tgt;
  // WR1 vacates about nine targets a game; WR2 is the WR2 and should inherit a real slice.
  assert.ok(gained > 2.5, `WR2 gained only ${gained} targets`);
});

test('a questionable player is docked for playing hurt, not only for missing', () => {
  const fit = projectAll(roster(), season(), ctx).get('WR2')!;
  const hurt = projectAll(roster({ WR2: { injury: 'Questionable' } }), season(), ctx).get('WR2')!;
  // perGame is conditional on playing, so the gap here is the haircut alone.
  assert.ok(hurt.perGame.pts_ppr < fit.perGame.pts_ppr * 0.95, 'questionable WR should be trimmed when active');
  assert.ok(hurt.perGame.pts_ppr > fit.perGame.pts_ppr * 0.8, 'the trim should be a haircut, not a halving');
  assert.ok(hurt.notes.some((n) => n.includes('playing hurt')), hurt.notes.join(' | '));
});

test('yards per carry is regressed hard: a hot stretch does not make a back elite', () => {
  const plain = season();
  const elite = plain.map((l) =>
    l.playerId === 'RB1' ? { ...l, stats: { ...l.stats, rush_yd: 80 * 1.75 } } : l,
  );
  const a = projectAll(roster(), plain, ctx).get('RB1')!.perGame.rush_yd;
  const b = projectAll(roster(), elite, ctx).get('RB1')!.perGame.rush_yd;
  // 12 games is ~215 carries against a stabilisation point of 1,978, so most of a 75%
  // efficiency spike has to regress away. It should move, but nowhere near 75%.
  assert.ok(b > a, 'a real gain should still register');
  assert.ok(b < a * 1.3, `${b} should stay well under a 75% jump from ${a}`);
});

test('the role prior follows actual usage, not a stale depth chart', () => {
  // RB2 on the chart is the one carrying the ball; RB1 on the chart barely plays.
  const flipped = season().map((l) => {
    if (l.playerId === 'RB1') return { ...l, stats: { ...l.stats, rush_att: 4, rush_yd: 15 } };
    if (l.playerId === 'RB2') return { ...l, stats: { ...l.stats, rush_att: 19, rush_yd: 85 } };
    return l;
  });
  const proj = projectAll(roster(), flipped, ctx);
  const starter = proj.get('RB2')!.week.rush_att;
  const listed = proj.get('RB1')!.week.rush_att;
  assert.ok(starter > listed * 2, `the back who actually runs (${starter}) should out-carry the listed starter (${listed})`);
});

test('a player with almost no history still falls back to the depth chart', () => {
  // Two games only — below the threshold where usage is allowed to override the chart.
  const thin = season().filter((l) => l.week <= 2);
  const proj = projectAll(roster(), thin, ctx);
  assert.ok(proj.get('RB1')!.week.rush_att > proj.get('RB2')!.week.rush_att);
});

/**
 * A second-year receiver who has taken over the offence, listed on the depth chart as the
 * second option. This is Matthew Golden's week-13 2026 line: 115 targets in 12 games and
 * WR6 in PPR scoring, while Sleeper listed him at depth 2 and the board projected him for
 * six targets a game. Two things were pulling him down — a rookie season at a fraction of
 * the role, and a depth-chart prior that was simply wrong — and neither should survive
 * twelve games of contrary evidence.
 */
function breakoutLogs(): GameLog[] {
  const logs: GameLog[] = [];
  const g = (playerId: string, season: number, week: number, stats: Record<string, number>) =>
    logs.push({ playerId, season, week, team: 'AAA', stats: { gp: 1, ...stats } });
  // Rookie year: a bit part behind the incumbent.
  for (let week = 1; week <= 15; week++) {
    g('BREAK', 2025, week, { rec_tgt: 3, rec: 2, rec_yd: 25, rec_td: 0.1 });
    g('OLDWR', 2025, week, { rec_tgt: 10, rec: 6.5, rec_yd: 85, rec_td: 0.5 });
    g('WRX', 2025, week, { rec_tgt: 6, rec: 4, rec_yd: 45, rec_td: 0.2 });
    g('TEY', 2025, week, { rec_tgt: 5, rec: 3.5, rec_yd: 38, rec_td: 0.2 });
    g('RBZ', 2025, week, { rush_att: 18, rush_yd: 78, rush_td: 0.5, rec_tgt: 4, rec: 3, rec_yd: 22 });
    g('QBA', 2025, week, { pass_att: 34, pass_cmp: 22, pass_yd: 250, pass_td: 1.6, pass_int: 0.8 });
  }
  // Year two: he is the offence. Same team volume, redistributed.
  for (let week = 1; week <= 12; week++) {
    g('BREAK', 2026, week, { rec_tgt: 10, rec: 6.5, rec_yd: 88, rec_td: 0.5 });
    g('OLDWR', 2026, week, { rec_tgt: 5, rec: 3, rec_yd: 35, rec_td: 0.2 });
    g('WRX', 2026, week, { rec_tgt: 5, rec: 3.2, rec_yd: 36, rec_td: 0.2 });
    g('TEY', 2026, week, { rec_tgt: 4, rec: 2.8, rec_yd: 30, rec_td: 0.15 });
    g('RBZ', 2026, week, { rush_att: 18, rush_yd: 78, rush_td: 0.5, rec_tgt: 4, rec: 3, rec_yd: 22 });
    g('QBA', 2026, week, { pass_att: 34, pass_cmp: 22, pass_yd: 250, pass_td: 1.6, pass_int: 0.8 });
  }
  return logs;
}

function breakoutRoster(): Record<string, Player> {
  const list = [
    player('QBA', 'QB', 1),
    player('RBZ', 'RB', 1),
    // The depth chart still has last year's order. It is wrong, and it is what Sleeper serves.
    player('BREAK', 'WR', 2, { age: 23, exp: 1 }),
    player('OLDWR', 'WR', 1, { age: 29, exp: 7 }),
    player('WRX', 'WR', 3),
    player('TEY', 'TE', 1),
  ];
  return Object.fromEntries(list.map((p) => [p.id, p]));
}

test('a second-year breakout is projected from his own usage, not the depth chart', () => {
  const proj = projectAll(breakoutRoster(), breakoutLogs(), ctx);
  const tgt = proj.get('BREAK')!.perGame.rec_tgt ?? 0;
  // He is running a ten-target role. Anything under eight is the rookie year and the
  // depth chart outvoting twelve games of evidence.
  assert.ok(tgt > 8.2, `breakout projected for ${tgt.toFixed(2)} targets, should track his ~10`);
  assert.ok(tgt < 11, `breakout projected for ${tgt.toFixed(2)} targets, should not exceed his own rate`);
  // And he should outrank the player listed above him.
  assert.ok(
    proj.get('BREAK')!.perGame.pts_ppr! > proj.get('OLDWR')!.perGame.pts_ppr!,
    'breakout should outrank the receiver listed ahead of him',
  );
});

test('a listed starter who has not played is a sliver, not a share of the offence', () => {
  // He is listed first and has never been on the field, on a team whose targets are fully
  // accounted for by four other players. The depth chart is the only thing we know about
  // him, so he gets something — but not at the expense of the men actually playing.
  const roster = breakoutRoster();
  roster.ROOK = player('ROOK', 'WR', 1, { age: 22, exp: 0 });
  const withHim = projectAll(roster, breakoutLogs(), ctx);
  const withoutHim = projectAll(breakoutRoster(), breakoutLogs(), ctx);
  const rook = withHim.get('ROOK')?.perGame.rec_tgt ?? 0;
  assert.ok(rook > 0.05, `listed starter got ${rook.toFixed(2)} targets, should not be a flat zero`);
  assert.ok(rook < 4, `listed starter got ${rook.toFixed(2)} targets without ever playing`);
  // And he must not be paid for out of the established players' shares.
  const cost = (withoutHim.get('BREAK')!.perGame.rec_tgt ?? 0) - (withHim.get('BREAK')!.perGame.rec_tgt ?? 0);
  assert.ok(cost < 0.15, `adding an unplayed team-mate cost the lead receiver ${cost.toFixed(2)} targets`);
});
