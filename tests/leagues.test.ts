import assert from 'node:assert/strict';
import test from 'node:test';
import {
  advanceToUser, applyPick, availablePlayers, bestLineup, cpuPick, gradeDraft, isComplete, leagueStarterDemand,
  makeRng, newDraft, rankPlayers, suggest, teamRoster,
} from '../src/lib/draftEngine.ts';
import { projectLeague } from '../src/lib/leagueProjections.ts';
import { formatLabel, pointsFor, rosterSize, settingsForLeague } from '../src/lib/scoring.ts';
import { eligibleSlots, LEAGUES, leagueById, profileFor, scoreWith, slotOrder, statKey } from '../src/lib/sports.ts';
import type { Player, StatLine } from '../src/lib/types.ts';

// ---------- The league catalog ----------

test('every league is coherent', () => {
  assert.ok(LEAGUES.length >= 15, 'the app ships a decent set of leagues');
  assert.equal(new Set(LEAGUES.map((l) => l.id)).size, LEAGUES.length, 'league ids are unique');

  for (const league of LEAGUES) {
    const where = league.id;
    assert.ok(league.positions.length > 0, `${where} has positions`);
    assert.ok(league.profiles.length > 0, `${where} has at least one scoring profile`);
    assert.ok(league.seasonGames > 0, `${where} has a season length`);
    assert.ok(league.teams >= 4, `${where} has a default league size`);

    const starters = Object.entries(league.slots).filter(([slot]) => slot !== 'BN');
    assert.ok(starters.length > 0, `${where} has starting slots`);

    // Every starting slot can be filled by some position, and every position can start.
    for (const [slot] of starters) {
      const fillers = league.positions.filter((pos) => eligibleSlots(league, pos).includes(slot));
      assert.ok(fillers.length > 0, `${where}: some position can fill the ${slot} slot`);
    }
    for (const pos of league.positions) {
      const slots = eligibleSlots(league, pos).filter((slot) => (league.slots[slot] ?? 0) > 0);
      assert.ok(slots.length > 0, `${where}: ${pos} can start somewhere`);
    }

    // A lineup is filled specific slots first, so no flex slot comes before its own position.
    const order = slotOrder(league);
    assert.equal(new Set(order).size, order.length, `${where}: no slot appears twice in the fill order`);
    assert.equal(order.length, starters.length, `${where}: every starting slot is in the fill order`);

    for (const profile of league.profiles) {
      assert.ok(profile.rules.length > 0, `${where}/${profile.id} scores something`);
      assert.ok(profile.note.length > 0, `${where}/${profile.id} explains itself`);
      for (const rule of profile.rules) {
        assert.ok(rule.from.length > 0, `${where}/${profile.id}/${rule.key} reads a stat`);
        assert.equal(typeof rule.points, 'number', `${where}/${profile.id}/${rule.key} has a point value`);
        assert.ok(rule.label.length > 0, `${where}/${profile.id}/${rule.key} has a label`);
      }
    }
  }
});

test('default settings for a league follow its own rules', () => {
  const epl = settingsForLeague('epl');
  assert.equal(epl.leagueKey, 'epl');
  assert.equal(rosterSize(epl), 15);
  assert.match(formatLabel(epl), /10-team/);

  const nhl = settingsForLeague('nhl');
  assert.equal(nhl.slots.G, 2);

  // An unknown league falls back to the NFL rather than breaking.
  assert.equal(leagueById('not-a-league').id, 'nfl');
  assert.equal(settingsForLeague('nfl').scoringPreset, 'ppr');
});

// ---------- Scoring ----------

const stat = (o: Record<string, number>): StatLine => {
  const out: StatLine = {};
  for (const [k, v] of Object.entries(o)) out[statKey(k)] = v;
  return out;
};

test('soccer scoring pays a defender more for a goal than a striker', () => {
  const league = leagueById('epl');
  const fpl = profileFor(league, 'fpl');
  const line = stat({ appearances: 10, totalGoals: 1 });
  const defender = scoreWith(fpl, line, 'D');
  const striker = scoreWith(fpl, line, 'F');
  assert.equal(defender - striker, 2, 'a defender earns 6 for a goal, a striker 4');
  assert.ok(striker > 0);
});

test('soccer scoring counts saves per three and only for keepers', () => {
  const fpl = profileFor(leagueById('epl'), 'fpl');
  const line = stat({ appearances: 1, saves: 6 });
  assert.equal(scoreWith(fpl, line, 'G'), 2 + 2, 'one appearance plus two points for six saves');
  assert.equal(scoreWith(fpl, line, 'M'), 2, 'a midfielder gets nothing for saves');
});

test('basketball scoring adds the usual categories', () => {
  const profile = profileFor(leagueById('nba'), null);
  const line = stat({ gamesPlayed: 1, points: 30, rebounds: 10, assists: 5, steals: 2, blocks: 1, turnovers: 4, threePointFieldGoalsMade: 4 });
  // 30 + 12 + 7.5 + 6 + 3 - 4 + 2
  assert.equal(scoreWith(profile, line), 56.5);
});

test('scoring reads whichever stat name the provider used', () => {
  const profile = profileFor(leagueById('mlb'), null);
  assert.equal(scoreWith(profile, stat({ RBIs: 3 }), 'OF'), 3);
  assert.equal(scoreWith(profile, stat({ runsBattedIn: 3 }), 'OF'), 3);
});

test('points for a league stat line use the chosen profile, and the NFL keeps Sleeper points', () => {
  const nhl = settingsForLeague('nhl');
  const skater = stat({ gamesPlayed: 1, goals: 2, assists: 1, shotsOnGoal: 5 });
  assert.equal(pointsFor(skater, nhl, 'C'), 6 + 2 + 2);
  // A goalie scores none of a skater's goals and assists.
  assert.equal(pointsFor(stat({ gamesPlayed: 1, wins: 1, saves: 30, goalsAgainst: 2 }), nhl, 'G'), 4 + 6 - 2);

  const nfl = settingsForLeague('nfl');
  assert.equal(pointsFor({ pts_ppr: 18.6 }, nfl), 18.6);
});

// ---------- Projections from season totals ----------

const player = (id: string, pos: string, injury: string | null = null): Player => ({
  id, name: `Player ${id}`, pos, team: 'TM', age: 25, exp: 3, injury, injuryNotes: null, rank: Number(id.slice(1)) || 1, depth: null,
});

test('league projections carry a per-game rate through the rest of the season', () => {
  const league = leagueById('epl');
  const profile = profileFor(league, null);
  const players = { p1: player('p1', 'F'), p2: player('p2', 'F', 'Out') };
  const lines = {
    p1: stat({ appearances: 10, totalGoals: 5, goalAssists: 5 }),
    p2: stat({ appearances: 10, totalGoals: 10 }),
  };
  const model = projectLeague(players, lines, league, profile, { seasonGames: 38, gamesSoFar: 10 });

  const fit = model.get('p1')!;
  assert.equal(fit.availability, 1);
  assert.equal(fit.expectedGames, 28, '28 games left of a 38-game season');
  assert.equal(fit.perGame[statKey('totalGoals')], 0.5);
  assert.equal(Math.round(fit.season[statKey('totalGoals')]), 14);
  assert.ok(fit.notes.length >= 2, 'the projection explains itself');

  const out = model.get('p2')!;
  assert.equal(out.availability, 0, 'a player who is out is projected out');
  assert.equal(out.expectedGames, 0);
  assert.equal(scoreWith(profile, out.week, 'F'), 0);
  assert.ok(out.notes.some((n) => /out/i.test(n)));
});

test('projections skip players with no games and leave rates alone', () => {
  const league = leagueById('nba');
  const profile = profileFor(league, null);
  const players = { a: player('a', 'PG'), b: player('b', 'C') };
  const model = projectLeague(
    players,
    { a: stat({ gamesPlayed: 0, points: 0 }), b: stat({ gamesPlayed: 20, points: 400, avgPoints: 20 }) },
    league,
    profile,
    { seasonGames: 82, gamesSoFar: 20 },
  );
  assert.equal(model.has('a'), false, 'nobody is projected from zero games');
  const b = model.get('b')!;
  assert.equal(b.perGame[statKey('points')], 20);
  assert.equal(b.perGame[statKey('avgPoints')], 20, 'an average is not divided by games again');
});

// ---------- Drafting in another sport ----------

function soccerBoard() {
  const counts: [string, number][] = [['G', 30], ['D', 80], ['M', 80], ['F', 60]];
  const players: Player[] = [];
  const proj = new Map<string, number>();
  let n = 0;
  for (const [pos, count] of counts) {
    for (let i = 0; i < count; i++) {
      const id = `p${++n}`;
      players.push({ ...player(id, pos), rank: n });
      // A believable curve: the best at each position are worth far more than the last.
      proj.set(id, Math.round(220 * Math.pow(0.97, i)));
    }
  }
  return { players, proj };
}

test('a full mock draft completes in a soccer league', () => {
  const settings = settingsForLeague('epl');
  const { players, proj } = soccerBoard();
  const ranked = rankPlayers(players, (id) => proj.get(id) ?? 0, settings);
  const byId = new Map(ranked.map((p) => [p.id, p]));
  const rng = makeRng(7);

  // The user follows the app's own suggestion every turn, as a manager reading the screen would.
  let d = advanceToUser(newDraft(settings, 3), ranked, byId, rng);
  let guard = 0;
  while (!isComplete(d) && guard++ < 1000) {
    const best = suggest(d, d.userTeam, availablePlayers(d, ranked), byId, 1)[0];
    d = advanceToUser(applyPick(d, best.player.id), ranked, byId, rng);
  }
  assert.ok(isComplete(d), 'the draft finishes');

  const startersNeeded = rosterSize(settings) - (settings.slots.BN ?? 0);
  for (let team = 0; team < settings.teams; team++) {
    const roster = teamRoster(d, team, byId);
    assert.equal(roster.length, rosterSize(settings), `team ${team} fills its roster`);
    const lineup = bestLineup(roster, settings);
    assert.equal(lineup.starters.length, startersNeeded, `team ${team} can field a full lineup`);
    assert.ok(lineup.points > 0);
    // Nobody is put in a slot their position can't fill.
    for (const { slot, player: p } of lineup.starters) {
      assert.ok(eligibleSlots(leagueById('epl'), p.pos).includes(slot), `${p.pos} may start at ${slot}`);
    }
  }
  assert.equal(new Set(gradeDraft(d, byId).map((g) => g.rank)).size, settings.teams);
});

test('starter demand reflects the lineup a league starts', () => {
  const epl = settingsForLeague('epl');
  const demand = leagueStarterDemand(epl);
  // 10 teams starting four defenders each.
  assert.equal(demand.D, 40);
  assert.equal(demand.G, 10);
  assert.ok(demand.F > 0);

  const nba = settingsForLeague('nba');
  const nbaDemand = leagueStarterDemand(nba);
  // A guard slot and two utility slots are shared, so demand sits above the five starters.
  assert.ok(nbaDemand.PG > 12, 'guards are wanted beyond the point-guard slot');
  assert.ok(nbaDemand.C > 12);
});

test('computer managers draft a sensible lineup in a hockey league', () => {
  const settings = settingsForLeague('nhl');
  const players: Player[] = [];
  const proj = new Map<string, number>();
  let n = 0;
  for (const [pos, count] of [['C', 60], ['LW', 60], ['RW', 60], ['D', 90], ['G', 40]] as [string, number][]) {
    for (let i = 0; i < count; i++) {
      const id = `h${++n}`;
      players.push({ ...player(id, pos), rank: n });
      proj.set(id, Math.round(300 * Math.pow(0.98, i)));
    }
  }
  const ranked = rankPlayers(players, (id) => proj.get(id) ?? 0, settings);
  const byId = new Map(ranked.map((p) => [p.id, p]));
  const rng = makeRng(3);
  let d = newDraft(settings, 0);
  let guard = 0;
  while (!isComplete(d) && guard++ < 2000) {
    const pick = cpuPick(d, availablePlayers(d, ranked), byId, rng);
    d = applyPick(d, pick.id);
  }
  assert.ok(isComplete(d));
  const roster = teamRoster(d, 0, byId);
  assert.equal(roster.filter((p) => p.pos === 'G').length >= 1, true, 'a team drafts at least one goalie');
  assert.equal(bestLineup(roster, settings).starters.length, rosterSize(settings) - (settings.slots.BN ?? 0));
});
