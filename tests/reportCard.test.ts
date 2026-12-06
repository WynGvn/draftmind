import { test } from 'node:test';
import assert from 'node:assert/strict';
import { gradeTeam, type LeagueTeam } from '../src/lib/reportCard.ts';
import { defaultSettings } from '../src/lib/scoring.ts';
import { computeTradeValues } from '../src/lib/tradeEngine.ts';
import type { Player, Position } from '../src/lib/types.ts';

const COUNTS: Record<Position, number> = { QB: 40, RB: 90, WR: 110, TE: 40, K: 32, DEF: 32 };
const TOP: Record<Position, number> = { QB: 380, RB: 300, WR: 300, TE: 220, K: 150, DEF: 150 };

function pool() {
  const players: Record<string, Player> = {};
  const pts = new Map<string, number>();
  for (const pos of Object.keys(COUNTS) as Position[]) {
    for (let i = 0; i < COUNTS[pos]; i++) {
      const id = `${pos}${i}`;
      players[id] = { id, name: id, pos, team: 'X', age: 25, exp: 3, injury: null, injuryNotes: null, rank: i, depth: 1 };
      pts.set(id, TOP[pos] * 0.97 ** i);
    }
  }
  const values = computeTradeValues(Object.values(players), (p) => pts.get(p.id) ?? 0, defaultSettings());
  return { players, values };
}

/** 12 snake-drafted teams; team 0 gets the best player at every pick. */
function league(): LeagueTeam[] {
  const teams: LeagueTeam[] = Array.from({ length: 12 }, (_, i) => ({ id: `t${i}`, name: `Team ${i}`, playerIds: [] }));
  const need: Record<Position, number> = { QB: 2, RB: 5, WR: 5, TE: 2, K: 1, DEF: 1 };
  const next: Record<Position, number> = { QB: 0, RB: 0, WR: 0, TE: 0, K: 0, DEF: 0 };
  for (const pos of Object.keys(need) as Position[]) {
    for (let round = 0; round < need[pos]; round++) {
      for (let t = 0; t < 12; t++) teams[t].playerIds.push(`${pos}${next[pos]++}`);
    }
  }
  return teams;
}

test('the team with the best players at every position grades near the top', () => {
  const { players, values } = pool();
  const card = gradeTeam({ myTeamId: 't0', teams: league(), players, values, settings: defaultSettings(), leagueKnown: true });
  assert.equal(card.overall.rank, 1);
  assert.equal(card.overall.grade, 'A+');
  assert.ok(card.strengths.length > 0);
  const worst = gradeTeam({ myTeamId: 't11', teams: league(), players, values, settings: defaultSettings(), leagueKnown: true });
  assert.equal(worst.overall.rank, 12);
  assert.equal(worst.overall.grade, 'F');
  assert.ok(worst.weaknesses.length > 0);
  assert.ok(worst.weakPositions.length > 0);
});

test('league sync finds free agents at weak positions and trade targets', () => {
  const { players, values } = pool();
  const teams = league();
  // Weaken team 5 at WR by swapping its receivers for deep bench receivers.
  teams[5].playerIds = teams[5].playerIds.filter((id) => !id.startsWith('WR')).concat(['WR100', 'WR101', 'WR102']);
  // Give it surplus RB depth.
  teams[5].playerIds.push('RB2x');
  const card = gradeTeam({ myTeamId: 't5', teams, players, values, settings: defaultSettings(), leagueKnown: true });
  assert.ok(card.weakPositions.includes('WR'));
  assert.ok(card.waiverTargets.every((p) => p.pos === 'WR'));
  assert.ok(card.waiverTargets.length > 0);
});

test('without league sync it compares against a typical team', () => {
  const { players, values } = pool();
  const mine = league()[0];
  const card = gradeTeam({ myTeamId: mine.id, teams: [mine], players, values, settings: defaultSettings(), leagueKnown: false });
  assert.equal(card.overall.rank, null);
  assert.ok(['A+', 'A'].includes(card.overall.grade), card.overall.grade);
  assert.deepEqual(card.waiverTargets, []);
});

test('draft review spots steals and grades the draft against the league', () => {
  const { players, values } = pool();
  const teams = league();
  const picks = teams.flatMap((t, ti) => t.playerIds.slice(0, 6).map((id, r) => ({ playerId: id, teamId: t.id, round: r + 1, pickNo: r * 12 + ti + 1 })));
  // Team 3 drafted a star very late.
  picks.push({ playerId: 'RB0', teamId: 't3', round: 12, pickNo: 140 });
  const card = gradeTeam({ myTeamId: 't3', teams, players, values, settings: defaultSettings(), picks, leagueKnown: true });
  assert.ok(card.draft);
  assert.equal(card.draft!.steals[0].player.id, 'RB0');
});

import { espnLeagueId, matchRosterText } from '../src/lib/leagueSync.ts';

test('pasted rosters from any app match players, including defenses', () => {
  const players: Record<string, Player> = {
    a: { id: 'a', name: "Ja'Marr Chase", pos: 'WR', team: 'CIN', age: 25, exp: 5, injury: null, injuryNotes: null, rank: 1, depth: 1 },
    b: { id: 'b', name: 'Marvin Harrison Jr.', pos: 'WR', team: 'ARI', age: 23, exp: 2, injury: null, injuryNotes: null, rank: 5, depth: 1 },
    c: { id: 'c', name: 'Josh Allen', pos: 'QB', team: 'BUF', age: 30, exp: 8, injury: null, injuryNotes: null, rank: 2, depth: 1 },
    KC: { id: 'KC', name: 'Kansas City Chiefs', pos: 'DEF', team: 'KC', age: null, exp: null, injury: null, injuryNotes: null, rank: 500, depth: null },
  };
  const text = `QB Josh Allen BUF 22.4\nJa'Marr Chase WR - CIN\nM. Smith\nMarvin Harrison Jr. ARI WR Q\nChiefs D/ST`;
  const { ids, unmatched } = matchRosterText(text, players);
  assert.deepEqual(ids, ['c', 'a', 'b', 'KC']);
  assert.deepEqual(unmatched, ['M. Smith']);
  assert.equal(espnLeagueId('https://fantasy.espn.com/football/league?leagueId=12345678&seasonId=2026'), '12345678');
  assert.equal(espnLeagueId('98765'), '98765');
  assert.equal(espnLeagueId('hello'), null);
});

import { assignPicks } from '../src/lib/leagueSync.ts';

test('draft picks are assigned by draft slot, following traded picks', () => {
  // Slot 1 belongs to roster 7, slot 2 to roster 3. The pick's own roster_id is wrong (slot number).
  const raw = [
    { player_id: 'p1', roster_id: 1, picked_by: 'u7', round: 1, pick_no: 1, draft_slot: 1 },
    { player_id: 'p2', roster_id: 2, picked_by: 'u3', round: 1, pick_no: 2, draft_slot: 2 },
    { player_id: 'p3', roster_id: 2, picked_by: 'u7', round: 2, pick_no: 3, draft_slot: 2 },
  ];
  const owners = new Map<string | undefined, string>([['u7', '7'], ['u3', '3']]);
  const picks = assignPicks(raw, { '1': 7, '2': 3 }, [{ round: 2, roster_id: 3, owner_id: 7 }], owners);
  assert.deepEqual(picks.map((p) => p.teamId), ['7', '3', '7']);
  // Without draft order, fall back to who made the pick.
  assert.deepEqual(assignPicks(raw, null, [], owners).map((p) => p.teamId), ['7', '3', '7']);
});
