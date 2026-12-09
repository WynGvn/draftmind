import { test } from 'node:test';
import assert from 'node:assert/strict';
import { espnFilter, espnScoredWeeks, matchEspnToSleeper, normalizeName, parseEspnPlayers } from '../src/lib/espnData.ts';
import type { Player, Position } from '../src/lib/types.ts';

/** Shaped exactly like a live kona_player_info row, trimmed to the fields that matter. */
const raw = {
  players: [
    {
      id: 4429795,
      player: {
        fullName: 'Jahmyr Gibbs',
        defaultPositionId: 2,
        proTeamId: 8,
        ownership: { percentOwned: 99.93 },
        stats: [
          { statSourceId: 1, statSplitTypeId: 1, scoringPeriodId: 13, seasonId: 2026, appliedTotal: 28.4 },
          { statSourceId: 0, statSplitTypeId: 1, scoringPeriodId: 13, seasonId: 2026, appliedTotal: 23.5 },
          { statSourceId: 1, statSplitTypeId: 1, scoringPeriodId: 14, seasonId: 2026, appliedTotal: 29.9 },
          { statSourceId: 1, statSplitTypeId: 1, scoringPeriodId: 15, seasonId: 2026, appliedTotal: 23.6 },
          { statSourceId: 1, statSplitTypeId: 1, scoringPeriodId: 16, seasonId: 2026, appliedTotal: 26.6 },
          { statSourceId: 1, statSplitTypeId: 1, scoringPeriodId: 17, seasonId: 2026, appliedTotal: 24.7 },
          { statSourceId: 1, statSplitTypeId: 1, scoringPeriodId: 18, seasonId: 2026, appliedTotal: 25.5 },
          // Last season, and season totals: both must be ignored.
          { statSourceId: 1, statSplitTypeId: 1, scoringPeriodId: 15, seasonId: 2025, appliedTotal: 21.7 },
          { statSourceId: 1, statSplitTypeId: 0, scoringPeriodId: 0, seasonId: 2026, appliedTotal: 130.4 },
        ],
      },
    },
    {
      id: 1,
      player: { fullName: 'Marvin Harrison Jr.', defaultPositionId: 3, proTeamId: 22, ownership: { percentOwned: 71.2 }, stats: [] },
    },
  ],
};

test('rest of season adds up only the weeks still to be played', () => {
  const [gibbs] = parseEspnPlayers(raw, 2026, 14);
  assert.equal(gibbs.weeksAhead, 5);
  assert.equal(Math.round(gibbs.restOfSeason! * 10) / 10, 130.3);
  assert.equal(gibbs.week, 29.9);
  assert.equal(gibbs.pos, 'RB');
  assert.equal(gibbs.team, 'DET');
  assert.equal(gibbs.owned, 99.93);
});

test('a finished week is not counted as still to come', () => {
  const [gibbs] = parseEspnPlayers(raw, 2026, 13);
  assert.equal(gibbs.weeksAhead, 6, 'week 13 is projected too, so starting there adds one week');
  assert.equal(espnScoredWeeks(raw, 2026), 13);
});

test('a player with no projections left reports none rather than zero', () => {
  const [, harrison] = parseEspnPlayers(raw, 2026, 14);
  assert.equal(harrison.restOfSeason, null);
  assert.equal(harrison.weeksAhead, 0);
});

test('names match across the two sources despite suffixes and punctuation', () => {
  assert.equal(normalizeName('Marvin Harrison Jr.'), normalizeName('Marvin Harrison'));
  assert.equal(normalizeName("Ja'Marr Chase"), 'jamarr chase');
  assert.equal(normalizeName('Amon-Ra St. Brown'), 'amonra st brown');
});

test('matching keys on name and position, with team only as a tiebreak', () => {
  const P = (id: string, name: string, pos: Position, team: string | null): Player =>
    ({ id, name, pos, team, age: 24, exp: 2, injury: null, injuryNotes: null, rank: 1, depth: 1 });
  const players = {
    '1': P('1', 'Jahmyr Gibbs', 'RB', 'DET'),
    '2': P('2', 'Marvin Harrison', 'WR', 'ARI'),
    '3': P('3', 'Jahmyr Gibbs', 'WR', 'NYJ'), // same name, different position: must not collide
  };
  const { byId, matched } = matchEspnToSleeper(parseEspnPlayers(raw, 2026, 14), players);
  assert.equal(matched, 2);
  assert.equal(byId['1'].espnId, 4429795);
  assert.equal(byId['2'].espnId, 1);
  assert.equal(byId['3'], undefined, 'a receiver must not inherit a running back\'s projection');
});

test('the request filter asks for a real number of players, sorted', () => {
  const filter = JSON.parse(espnFilter(1500));
  assert.equal(filter.players.limit, 1500);
  assert.ok(filter.players.sortPercOwned, 'without a sort ESPN returns an arbitrary fifty');
});

test('Sleeper weekly projections sum across the weeks that are left', async () => {
  const { sumWeeklyProjections } = await import('../src/lib/sleeperData.ts');
  const week = (pts: number, tgt: number) => [{ player_id: '12501', stats: { pts_ppr: pts, rec_tgt: tgt, gp: 1 } }];
  const summed = sumWeeklyProjections([week(18.9, 9.1), week(17.2, 8.6), week(19.4, 9.4)]);
  assert.equal(summed['12501'].pts_ppr, 55.5);
  assert.equal(summed['12501'].rec_tgt, 27.1);
  assert.equal(summed['12501'].gp, 3, 'games are summed too, so the horizon is visible');
});

test('summing ignores keys the board does not score', async () => {
  const { sumWeeklyProjections } = await import('../src/lib/sleeperData.ts');
  const summed = sumWeeklyProjections([[{ player_id: 'x', stats: { pts_ppr: 10, adp_ppr: 125, some_junk: 3 } }]]);
  assert.equal(summed.x.pts_ppr, 10);
  assert.equal(summed.x.adp_ppr, undefined, 'ADP is not a projection and must not be added up');
});

test('a bye is a gap in a season being played, not a backup who never plays', () => {
  const wk = (period: number, pts: number) =>
    ({ statSourceId: 1, statSplitTypeId: 1, scoringPeriodId: period, seasonId: 2026, appliedTotal: pts });
  const raw = {
    players: [
      {
        id: 10,
        player: {
          fullName: 'Starter On Bye', defaultPositionId: 1, proTeamId: 6, ownership: { percentOwned: 95 },
          stats: [wk(14, 0), wk(15, 18.2), wk(16, 19.1), wk(17, 20.4), wk(18, 21)],
        },
      },
      {
        id: 11,
        player: {
          fullName: 'Third String', defaultPositionId: 1, proTeamId: 6, ownership: { percentOwned: 0.1 },
          stats: [wk(14, 0), wk(15, 0), wk(16, 0), wk(17, 0), wk(18, 0)],
        },
      },
    ],
  };
  const [starter, backup] = parseEspnPlayers(raw, 2026, 14);
  assert.deepEqual(starter.byes, [14], 'a single blank week in a played season is a bye');
  assert.deepEqual(backup.byes, [], 'a man projected nothing all year is not on bye five times');
  assert.equal(backup.restOfSeason, 0);
});
