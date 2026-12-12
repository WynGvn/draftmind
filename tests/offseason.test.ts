import { strict as assert } from 'node:assert';
import { test } from 'node:test';
import { projectAll, type GameLog } from '../src/lib/projectionEngine.ts';
import { isUnsignedRookie, projectionSeasons, slimPlayer, slimPlayers } from '../src/lib/sleeperData.ts';
import type { Player } from '../src/lib/types.ts';

const P = (over: Partial<Player> & { id: string }): Player => ({
  name: over.id, pos: 'RB', team: 'KC', age: 23, exp: 0, injury: null,
  injuryNotes: null, rank: 100, depth: 1, ...over,
});

/** A team whose offence is on record but whose lead back has left. */
function offenceLogs(): GameLog[] {
  const out: GameLog[] = [];
  for (let w = 1; w <= 17; w++) {
    out.push({ playerId: 'qb', season: 2026, week: w, team: 'KC', stats: { pass_att: 35, pass_yd: 265, pass_td: 1.8, pts_ppr: 19 } });
    out.push({ playerId: 'gone', season: 2026, week: w, team: 'KC', stats: { rush_att: 17, rush_yd: 75, rush_td: 0.6, rec: 3, rec_yd: 22, pts_ppr: 16 } });
  }
  return out;
}
const pts = (m: ReturnType<typeof projectAll>, id: string): number =>
  ((m.get(id)?.season as unknown as Record<string, number> | undefined)?.pts_ppr) ?? 0;

test('a rookie handed a vacant job projects like the starter he is', () => {
  // The whole point of an offseason draft board: a rookie with no NFL snap to his name
  // must still rank as a starter, or next year's mock drafts are unusable.
  const model = projectAll(
    { qb: P({ id: 'qb', pos: 'QB', exp: 5, age: 28 }), rookie: P({ id: 'rookie', depth: 1 }) },
    offenceLogs(),
    { seasonGames: 17 },
  );
  const rookie = pts(model, 'rookie');
  assert.ok(rookie > 150, `a lead-back rookie should project as one, got ${rookie}`);
});

test('a rookie is not handed a job the incumbent is still doing', () => {
  // The depth chart is wrong often enough that a newcomer listed above a proven starter
  // does not simply inherit his workload. This is deliberate, not a cold-start failure.
  // The incumbent is the only back in the history: nobody has vacated anything.
  const logs: GameLog[] = [];
  for (let w = 1; w <= 17; w++) {
    logs.push({ playerId: 'qb', season: 2026, week: w, team: 'KC', stats: { pass_att: 35, pass_yd: 265, pass_td: 1.8, pts_ppr: 19 } });
    logs.push({ playerId: 'vet', season: 2026, week: w, team: 'KC', stats: { rush_att: 17, rush_yd: 75, rush_td: 0.6, rec: 3, rec_yd: 22, pts_ppr: 16 } });
  }
  const model = projectAll(
    { qb: P({ id: 'qb', pos: 'QB', exp: 5, age: 28 }), vet: P({ id: 'vet', depth: 2, exp: 4, age: 26 }), rookie: P({ id: 'rookie', depth: 1 }) },
    logs,
    { seasonGames: 17 },
  );
  assert.ok(pts(model, 'vet') > pts(model, 'rookie'), 'the man actually doing the job keeps it');
});

test('the offseason keeps incoming rookies who have no team yet', () => {
  const raw = { '1': { position: 'RB', full_name: 'Undrafted Rookie', team: null, years_exp: 0, active: true } };
  assert.equal(slimPlayer('1', raw['1']), null, 'in season he is just a free agent');
  const kept = slimPlayer('1', raw['1'], { keepUnsignedRookies: true });
  assert.ok(kept, 'in the offseason he is a prospect');
  assert.equal(kept.team, null);
  assert.ok(isUnsignedRookie(kept), 'and is recognisable as one, so the app can say so');
});

test('a teamless veteran is not mistaken for a prospect', () => {
  const raw = { position: 'WR', full_name: 'Released Veteran', team: null, years_exp: 7, active: true };
  assert.equal(slimPlayer('2', raw, { keepUnsignedRookies: true }), null);
});

test('an inactive rookie stays out even in the offseason', () => {
  const raw = { position: 'RB', full_name: 'Retired Rookie', team: null, years_exp: 0, active: false };
  assert.equal(slimPlayer('3', raw, { keepUnsignedRookies: true }), null);
});

test('keeping rookies does not change who is kept in season', () => {
  const raw = {
    '1': { position: 'RB', full_name: 'Rostered', team: 'KC', years_exp: 2, active: true },
    '2': { position: 'RB', full_name: 'Prospect', team: null, years_exp: 0, active: true },
  };
  assert.deepEqual(Object.keys(slimPlayers(raw)), ['1']);
  assert.deepEqual(Object.keys(slimPlayers(raw, { keepUnsignedRookies: true })), ['1', '2']);
});

test('the offseason drafts for next season, not the one that just ended', () => {
  const state = { league_season: '2027', season: '2026', previous_season: '2025' } as never;
  assert.deepEqual(projectionSeasons(state), ['2027', '2026', '2025'], 'next season leads');
});
