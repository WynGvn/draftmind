import assert from 'node:assert/strict';
import test from 'node:test';
import { analyzeTrade, bestLineup, cpuPick, gradeTeam, teamForPick, valuePlayers } from '../src/lib/multi/engine.ts';
import { availabilityFor, projectPlayers, type RawSPlayer } from '../src/lib/multi/project.ts';
import { fantasyPoints, SPORTS } from '../src/lib/sports.ts';

const nba = SPORTS.nba;

function raw(i: number, pos: string, ppg: number, extra: Partial<RawSPlayer> = {}): RawSPlayer {
  return { id: String(i), name: `Player ${i}`, team: `T${i % 10}`, pos, positions: [pos], gp: 20, totals: { pts: ppg * 20, reb: 100, ast: 60 }, ...extra };
}

test('fantasy points follow the sport scoring, soccer goals by position', () => {
  assert.equal(fantasyPoints({ pts: 20, reb: 10, ast: 4, stl: 1, blk: 1, to: 2 }, 'PG', nba), 20 + 12 + 6 + 3 + 3 - 2);
  assert.equal(fantasyPoints({ goals: 1 }, 'DEF', SPORTS.laliga), 6);
  assert.equal(fantasyPoints({ goals: 1 }, 'FWD', SPORTS.laliga), 4);
  assert.equal(fantasyPoints({ cleanSheets: 1 }, 'FWD', SPORTS.laliga), 0);
});

test('injury designations become a chance to play', () => {
  assert.equal(availabilityFor('Out'), 0);
  assert.equal(availabilityFor('Injured Reserve'), 0);
  assert.equal(availabilityFor('Day-To-Day'), 0.7);
  assert.equal(availabilityFor('GTD'), 0.55);
  assert.equal(availabilityFor(null), 1);
});

test('projections: schedule, injuries and playing time', () => {
  const week = { T1: ['A', 'B', 'C'], T2: ['A'] };
  const teamGames = Object.fromEntries(Array.from({ length: 10 }, (_, i) => [`T${i}`, 20]));
  const ps = projectPlayers(
    [raw(1, 'PG', 25), raw(2, 'PG', 25), raw(11, 'PG', 25, { status: 'Out' }), raw(21, 'C', 25, { gp: 10, totals: { pts: 250, reb: 50, ast: 30 } })],
    { sport: nba, offseason: false, seasonGames: 82, teamGames, week },
  );
  const by = new Map(ps.map((p) => [p.id, p]));
  assert.equal(by.get('1')!.week.games, 3);
  assert.ok(by.get('1')!.week.proj > by.get('2')!.week.proj * 2.5, 'three games beat one');
  assert.equal(by.get('11')!.week.proj, 0, 'out players project zero this week');
  assert.ok(by.get('21')!.projPerGame < by.get('1')!.projPerGame, 'plays half his team games');
  assert.equal(ps[0].rank, 1);
});

test('lineups fill specific slots before UTIL', () => {
  const ps = projectPlayers(
    [raw(1, 'C', 30), raw(2, 'C', 29), raw(3, 'PG', 10)],
    { sport: nba, offseason: true, seasonGames: 82, teamGames: {}, week: {} },
  );
  const l = bestLineup(ps, nba.slots, (p) => p.ros);
  const slots = l.starters.map((s) => `${s.slot}:${s.player.id}`).sort();
  assert.deepEqual(slots, ['C:1', 'PG:3', 'UTIL:2']);
});

test('snake order, cpu picks, trades and grades', () => {
  assert.deepEqual([1, 12, 13, 24, 25].map((n) => teamForPick(n, 12)), [1, 12, 12, 1, 1]);
  const pool = projectPlayers(
    Array.from({ length: 200 }, (_, i) => raw(i, nba.positions[i % 5], 45 - i * 0.2, { totals: { pts: (45 - i * 0.2) * 20 } })),
    { sport: nba, offseason: true, seasonGames: 82, teamGames: {}, week: {} },
  );
  const valued = valuePlayers(pool, nba, 10);
  assert.ok(valued[0].vor > valued[100].vor);
  const pick = cpuPick(valued, [], nba, () => 0.5);
  assert.ok(valued.slice(0, 6).some((v) => v.player.id === pick.player.id));
  const t = analyzeTrade([valued[50].player], [valued[0].player], valued);
  assert.equal(t.verdict, 'Accept');
  const strong = { id: 'a', name: 'A', playerIds: valued.slice(0, 13).map((v) => v.player.id) };
  const weak = { id: 'b', name: 'B', playerIds: valued.slice(150, 163).map((v) => v.player.id) };
  const g = gradeTeam({ sport: nba, players: pool, myTeam: strong, league: [strong, weak], teams: 2 });
  assert.equal(g.rank, 1);
  assert.equal(g.grade, 'A+');
  const solo = gradeTeam({ sport: nba, players: pool, myTeam: weak, teams: 10 });
  assert.ok(['D', 'F'].includes(solo.grade));
});
