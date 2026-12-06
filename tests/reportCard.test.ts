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

import { assignPicks, sleeperDraftId } from '../src/lib/leagueSync.ts';

test('draft picks go to the roster that owned the pick (real Giggity Gang draft)', () => {
  // From Sleeper draft 1311999035774636032: slot 10 belongs to roster 10, but its round-5
  // pick was traded to roster 6 and its round-7 pick to roster 4. Slot 11 is roster 11.
  const raw = [
    { player_id: 'cook', roster_id: 11, picked_by: 'khalil', round: 1, pick_no: 11, draft_slot: 11 },
    { player_id: 'achane', roster_id: 11, picked_by: 'khalil', round: 2, pick_no: 14, draft_slot: 11 },
    { player_id: 'jefferson', roster_id: 10, picked_by: 'fent', round: 1, pick_no: 10, draft_slot: 10 },
    { player_id: 'evans', roster_id: 6, picked_by: 'himothy', round: 5, pick_no: 58, draft_slot: 10 },
    { player_id: 'dowdle', roster_id: 4, picked_by: 'gavin', round: 7, pick_no: 82, draft_slot: 10 },
    { player_id: 'gibbs', roster_id: 2, picked_by: 'raine', round: 1, pick_no: 2, draft_slot: 2 },
  ];
  const owners = new Map<string | undefined, string>([['khalil', '11'], ['fent', '10'], ['himothy', '6'], ['gavin', '4'], ['raine', '2']]);
  const slots = { '2': 12, '10': 10, '11': 11 };
  // Round 1 of roster 12 went to roster 6 first and then on to roster 2: chained trades.
  const traded = [{ round: 5, roster_id: 10, owner_id: 6 }, { round: 7, roster_id: 10, owner_id: 4 }, { round: 1, roster_id: 12, owner_id: 2 }];
  const known = new Set(['2', '4', '6', '10', '11', '12']);
  const picks = assignPicks(raw, slots, traded, owners, known);
  assert.deepEqual(picks.map((p) => p.teamId), ['11', '11', '10', '6', '4', '2']);
  // Older drafts without roster_id: draft order plus traded picks.
  const noRoster = raw.map((r) => ({ ...r, roster_id: null }));
  assert.deepEqual(assignPicks(noRoster, slots, traded, owners, known).map((p) => p.teamId), ['11', '11', '10', '6', '4', '2']);
});

test('Sleeper draft links', () => {
  assert.equal(sleeperDraftId('https://sleeper.app/draft/nfl/1311999035774636032'), '1311999035774636032');
  assert.equal(sleeperDraftId('sleeper.com/draft/nba/1311999035774636032?x=1'), '1311999035774636032');
  assert.equal(sleeperDraftId('1311999035774636032'), '1311999035774636032');
  assert.equal(sleeperDraftId('hello'), null);
});

import { applyDraftOwners, mainSlot, ownersAfterDraft } from '../src/lib/leagueSync.ts';

test('drafted players follow unrecorded moves to the team that really got them', () => {
  // Board: slot 11 (roster 11) drafted cook and sutton. After the draft, cook was on roster 4
  // (no transaction), later traded back to 11; sutton was on roster 6, dropped later.
  const picks = [
    { playerId: 'cook', teamId: '11', round: 1, pickNo: 11, slot: 11 },
    { playerId: 'sutton', teamId: '11', round: 6, pickNo: 62, slot: 11 },
    { playerId: 'bijan', teamId: '4', round: 1, pickNo: 1, slot: 1 },
  ];
  const current = new Map([['cook', '11'], ['bijan', '5']]);
  const txs = [
    { type: 'trade', status: 'complete', created: 300, adds: { cook: 11 }, drops: { cook: 4 } },
    { type: 'free_agent', status: 'complete', created: 200, adds: null, drops: { sutton: 6 } },
    { type: 'trade', status: 'failed', created: 250, adds: { bijan: 9 }, drops: { bijan: 5 } },
  ];
  const after = ownersAfterDraft(current, txs, 100);
  assert.equal(after.get('cook'), '4');
  assert.equal(after.get('sutton'), '6');
  const moved = applyDraftOwners(picks, after, new Set(['4', '5', '6', '11']));
  assert.deepEqual(moved.map((p) => p.teamId), ['4', '6', '5']);
  assert.equal(mainSlot(moved, '4'), 11);
});
