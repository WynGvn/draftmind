import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  aggregateCoverage, buildMatchups, cornerSpots, defenseVsPosition, impliedPoints, opponentMap, ordinal, parseCsv,
  parseGames, receiverSpots, sleeperTeam, byeWeeks, type Defender,
} from '../src/lib/matchups.ts';
import type { GameLog } from '../src/lib/projectionEngine.ts';
import type { Player, Position } from '../src/lib/types.ts';

test('CSV, team codes, ordinals and implied totals', () => {
  const rows = parseCsv('a,b,c\n1,"x, y",3\n4,"he said ""hi""",6\n');
  assert.deepEqual(rows[0], { a: '1', b: 'x, y', c: '3' });
  assert.equal(rows[1].b, 'he said "hi"');
  assert.equal(sleeperTeam('LA'), 'LAR');
  assert.equal(sleeperTeam('KC'), 'KC');
  assert.deepEqual([1, 2, 3, 4, 11, 12, 13, 21, 22].map(ordinal), ['1st', '2nd', '3rd', '4th', '11th', '12th', '13th', '21st', '22nd']);
  const g = { season: 2026, week: 14, home: 'KC', away: 'DEN', spread: 6, total: 46 };
  assert.equal(impliedPoints(g, 'KC'), 26);
  assert.equal(impliedPoints(g, 'DEN'), 20);
});

test('corner spots: uses depth chart sides, skips injured corners, fills gaps by depth', () => {
  const d = (id: string, spot: string | null, depth: number, injury: string | null = null): Defender =>
    ({ id, name: id, team: 'DEN', pos: 'CB', spot, depth, injury });
  const spots = cornerSpots([d('A', 'LCB', 1), d('B', 'RCB', 1, 'Out'), d('C', 'RCB', 2), d('D', null, 3)], 'DEN');
  assert.equal(spots.get('LCB')?.id, 'A');
  assert.equal(spots.get('RCB')?.id, 'C');
  assert.equal(spots.get('NB')?.id, 'D');
});

test('receiver spots fall back to depth order', () => {
  const spots = receiverSpots([
    { id: 'w1', spot: null, depth: 1 },
    { id: 'w2', spot: 'SWR', depth: 1 },
    { id: 'w3', spot: null, depth: 2 },
  ]);
  assert.equal(spots.get('w2'), 'SWR');
  assert.equal(spots.get('w1'), 'LWR');
  assert.equal(spots.get('w3'), 'RWR');
});

test('a receiver facing a generous corner gets a better grade than one facing a lockdown corner', () => {
  const p = (id: string, pos: Position, team: string, depth: number): Player =>
    ({ id, name: `Player ${id}`, pos, team, age: 25, exp: 3, injury: null, injuryNotes: null, rank: 1, depth });
  const players = { w1: p('w1', 'WR', 'KC', 1), w2: p('w2', 'WR', 'KC', 2) };
  const spots = { w1: 'LWR', w2: 'RWR' };
  const defenders: Defender[] = [
    { id: 'soft', name: 'Soft Corner', team: 'DEN', pos: 'CB', spot: 'RCB', depth: 1, injury: null },
    { id: 'lock', name: 'Lockdown Corner', team: 'DEN', pos: 'CB', spot: 'LCB', depth: 1, injury: null },
  ];
  const rows = [
    { pfr_player_name: 'Soft Corner', season: '2026', week: '1', team: 'DEN', def_targets: '80', def_completions_allowed: '62', def_yards_allowed: '880', def_receiving_td_allowed: '7' },
    { pfr_player_name: 'Lockdown Corner', season: '2026', week: '1', team: 'DEN', def_targets: '70', def_completions_allowed: '35', def_yards_allowed: '360', def_receiving_td_allowed: '1' },
    ...Array.from({ length: 30 }, (_, i) => ({ pfr_player_name: `Avg ${i}`, season: '2026', week: '1', team: 'X', def_targets: '50', def_completions_allowed: '32', def_yards_allowed: '375', def_receiving_td_allowed: '2' })),
  ];
  const games = parseGames(
    [{ season: '2026', week: '14', game_type: 'REG', home_team: 'KC', away_team: 'DEN', spread_line: '3', total_line: '45' }],
    [2026],
  );
  const m = buildMatchups({
    players, spots, defenders, coverage: aggregateCoverage(rows, 2026), dvp: new Map(), games, week: 14, season: 2026,
  });
  assert.equal(m.w1.cb?.name, 'Soft Corner');
  assert.equal(m.w2.cb?.name, 'Lockdown Corner');
  assert.ok(m.w1.mult > m.w2.mult, `${m.w1.mult} vs ${m.w2.mult}`);
  assert.ok(['A', 'B'].includes(m.w1.grade));
  assert.ok(['D', 'F'].includes(m.w2.grade));
  assert.ok(m.w1.reasons[0].includes('Soft Corner') && m.w1.reasons[0].includes('yards per target'));
  assert.equal(m.w1.opp, 'DEN');
});

test('defense vs position ranks the defense that allows the most points first', () => {
  const players: Record<string, Player> = {};
  const logs: GameLog[] = [];
  const games = [];
  for (let week = 1; week <= 6; week++) {
    games.push({ season: 2026, week, home: 'AAA', away: 'BAD', spread: null, total: null });
    games.push({ season: 2026, week, home: 'BBB', away: 'GOOD', spread: null, total: null });
    for (const [team, pts] of [['AAA', 30], ['BBB', 8]] as [string, number][]) {
      const id = `${team}-wr`;
      players[id] = { id, name: id, pos: 'WR', team, age: 25, exp: 3, injury: null, injuryNotes: null, rank: 1, depth: 1 };
      logs.push({ playerId: id, season: 2026, week, team, stats: { pts_ppr: pts } });
    }
  }
  const dvp = defenseVsPosition(logs, players, opponentMap(games), 2026);
  assert.equal(dvp.get('BAD|WR')?.rank, 1);
  assert.ok((dvp.get('BAD|WR')?.ratio ?? 0) > 1 && (dvp.get('GOOD|WR')?.ratio ?? 2) < 1);
});

import { pickStarter, startSit } from '../src/lib/startSit.ts';
import { defaultSettings } from '../src/lib/scoring.ts';

test('start/sit verdicts follow adjusted rank, with Out and Bye handled', () => {
  const entries = Array.from({ length: 50 }, (_, i) => ({ id: `w${i}`, pos: 'WR' as const, pts: 20 - i * 0.3, mult: 1, availability: 1 }));
  entries.push({ id: 'hurt', pos: 'WR', pts: 0, mult: 1, availability: 0 });
  entries.push({ id: 'bye', pos: 'WR', pts: 15, mult: undefined, availability: 1 });
  // A strong matchup lifts a borderline receiver.
  entries[40] = { ...entries[40], mult: 1.3 };
  const r = startSit(entries, defaultSettings());
  assert.equal(r.get('w0')?.verdict, 'Start');
  assert.equal(r.get('w49')?.verdict, 'Sit');
  assert.equal(r.get('hurt')?.verdict, 'Out');
  assert.equal(r.get('bye')?.verdict, 'Bye');
  assert.ok((r.get('w40')?.posRank ?? 99) < 40);
  const mults = new Map(entries.map((e) => [e.id, e.mult]));
  assert.equal(pickStarter(['w10', 'w5', 'hurt'], r, mults), 'w5');
});

test('reads byes off the schedule rather than guessing from a zero', () => {
  const games = [
    { season: 2026, week: 1, home: 'KC', away: 'DET', spread: null, total: null },
    { season: 2026, week: 2, home: 'KC', away: 'BUF', spread: null, total: null },
    // week 2 has no DET game: that is a bye
    { season: 2026, week: 3, home: 'KC', away: 'DET', spread: null, total: null },
  ];
  const byes = byeWeeks(games, 2026);
  assert.deepEqual(byes.DET, [2]);
  assert.equal(byes.KC, undefined, 'a team that plays every published week has no bye');
});

test('a season whose later weeks are unpublished does not put everyone on bye', () => {
  const games = [{ season: 2026, week: 1, home: 'KC', away: 'DET', spread: null, total: null }];
  assert.deepEqual(byeWeeks(games, 2026), {}, 'only weeks the schedule covers are judged');
});

test('ignores other seasons', () => {
  const games = [
    { season: 2025, week: 7, home: 'KC', away: 'DET', spread: null, total: null },
    { season: 2026, week: 1, home: 'KC', away: 'DET', spread: null, total: null },
    { season: 2026, week: 2, home: 'KC', away: 'BUF', spread: null, total: null },
    { season: 2026, week: 3, home: 'KC', away: 'DET', spread: null, total: null },
  ];
  assert.deepEqual(byeWeeks(games, 2026).DET, [2]);
});
