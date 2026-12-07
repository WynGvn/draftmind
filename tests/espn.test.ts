import assert from 'node:assert/strict';
import test from 'node:test';
import { mapPosition, mergePlayers, playerFromRoster, playerFromStats, statLineFrom } from '../src/lib/espnParse.ts';
import { leagueById, statKey } from '../src/lib/sports.ts';
import type { Player } from '../src/lib/types.ts';

const epl = leagueById('epl');
const nba = leagueById('nba');
const mlb = leagueById('mlb');
const nhl = leagueById('nhl');
const ncaafb = leagueById('ncaafb');

test('positions mean different things in different sports', () => {
  // 'G' is a goalkeeper in soccer and a guard in basketball.
  assert.equal(mapPosition(epl, 'G'), 'G');
  assert.equal(mapPosition(nba, 'G'), 'G');
  assert.equal(mapPosition(nhl, 'G'), 'G');
  // 'CF' is a centre forward in soccer and a centre fielder in baseball.
  assert.equal(mapPosition(epl, 'CF'), 'F');
  assert.equal(mapPosition(mlb, 'CF'), 'OF');
  // Longer labels resolve to the league's own set.
  assert.equal(mapPosition(epl, 'GK'), 'G');
  assert.equal(mapPosition(epl, 'CDM'), 'M');
  assert.equal(mapPosition(nba, 'SG'), 'SG');
  assert.equal(mapPosition(mlb, 'LF'), 'OF');
  assert.equal(mapPosition(mlb, 'P'), 'SP');
  assert.equal(mapPosition(nhl, 'LW/RW'), 'LW');
  // Positions a fantasy league doesn't use are dropped.
  assert.equal(mapPosition(ncaafb, 'CB'), null);
  assert.equal(mapPosition(ncaafb, 'PK'), 'K');
  assert.equal(mapPosition(nba, 'DT'), null);
  assert.equal(mapPosition(epl, undefined), null);
});

test('a player from the statistics feed keeps position, team, age and photo', () => {
  const player = playerFromStats(
    nba,
    {
      id: '4065648',
      displayName: 'Example Player',
      position: { abbreviation: 'PG', name: 'Point Guard' },
      teamShortName: 'BOS',
      age: 26,
      debutYear: new Date().getFullYear() - 4,
      headshot: { href: 'https://example.test/p.png' },
      status: { type: 'active' },
    },
    7,
  );
  assert.ok(player);
  assert.equal(player.pos, 'PG');
  assert.equal(player.team, 'BOS');
  assert.equal(player.age, 26);
  assert.equal(player.exp, 4);
  assert.equal(player.rank, 7);
  assert.equal(player.injury, null, 'an active player carries no injury');
  assert.equal(player.photo, 'https://example.test/p.png');
});

test('a missing photo falls back to the sport’s headshot address', () => {
  const player = playerFromStats(nhl, { id: '3024', displayName: 'Goalie', position: { abbreviation: 'G' } }, 1);
  assert.equal(player?.photo, 'https://a.espncdn.com/i/headshots/hockey/players/full/3024.png');
});

test('a player with no id, name or usable position is skipped', () => {
  assert.equal(playerFromStats(nba, { displayName: 'No Id', position: { abbreviation: 'PG' } }, 1), null);
  assert.equal(playerFromStats(nba, { id: '1', position: { abbreviation: 'PG' } }, 1), null);
  assert.equal(playerFromStats(nba, { id: '1', displayName: 'No Position' }, 1), null);
});

test('rosters supply injuries, tidied up for reading', () => {
  const player = playerFromRoster(
    epl,
    {
      id: '45843',
      fullName: 'Example Defender',
      position: { abbreviation: 'D' },
      injuries: [{ status: 'INJURY_RESERVE', details: { detail: 'Hamstring' } }],
      experience: { years: 6 },
    },
    { abbreviation: 'ARS' },
    3,
  );
  assert.equal(player?.injury, 'Injury reserve');
  assert.equal(player?.injuryNotes, 'Hamstring');
  assert.equal(player?.team, 'ARS');
  assert.equal(player?.exp, 6);
});

// ---------- Merging the two sources ----------

const stats = (id: string, pos: string, name = `P${id}`): Player => ({
  id, name, pos, team: 'AAA', age: 25, exp: 2, injury: null, injuryNotes: null, rank: 0, depth: null, photo: 'x',
});

test('the statistics feed sets the order and rosters fill in what only they have', () => {
  const fromStats = [stats('1', 'M'), stats('2', 'F'), stats('3', 'D')];
  const fromRosters: Player[] = [
    { ...stats('2', 'F'), injury: 'Out', injuryNotes: 'Knee', exp: 9, rank: 0 },
    { ...stats('9', 'G', 'Squad Keeper'), rank: 0 },
    { ...stats('8', 'D', 'Squad Defender'), rank: 0 },
  ];
  const merged = mergePlayers(fromStats, fromRosters);

  assert.equal(Object.keys(merged).length, 5, 'both sources contribute players');
  assert.deepEqual([merged['1'].rank, merged['2'].rank, merged['3'].rank], [1, 2, 3], 'statted players keep feed order');
  assert.equal(merged['2'].injury, 'Out', 'the roster supplies the injury');
  assert.equal(merged['2'].injuryNotes, 'Knee');
  assert.equal(merged['2'].exp, 9, 'the roster supplies squad experience');
  // Squad players with no statistics rank after everyone who has them.
  assert.ok(merged['9'].rank > 3);
  assert.ok(merged['8'].rank > 3);
  assert.notEqual(merged['9'].rank, merged['8'].rank, 'each gets its own rank');
});

test('a statted player is not overwritten by a thinner roster entry', () => {
  const merged = mergePlayers(
    [{ ...stats('1', 'M'), team: 'AAA', age: 30 }],
    [{ ...stats('1', 'M'), team: null, age: null, injury: null, injuryNotes: null, exp: null }],
  );
  assert.equal(merged['1'].team, 'AAA');
  assert.equal(merged['1'].age, 30);
});

test('rosters alone still produce a pool, which is how soccer works', () => {
  const merged = mergePlayers([], [stats('1', 'G'), stats('2', 'D'), stats('3', 'M')]);
  assert.deepEqual(Object.keys(merged).sort(), ['1', '2', '3']);
  assert.deepEqual([merged['1'].rank, merged['2'].rank, merged['3'].rank], [1, 2, 3]);
});

// ---------- Stat lines ----------

test('stat values are read off the feed’s parallel name and value arrays', () => {
  const names = new Map([
    ['general', ['gamesPlayed', 'rebounds', 'assists']],
    ['offensive', ['points', 'avgPoints']],
  ]);
  const line = statLineFrom(names, [
    { name: 'general', values: [20, 180, 95] },
    { name: 'offensive', values: [500, 25] },
    { name: 'unknown', values: [1] },
  ]);
  assert.equal(line[statKey('gamesPlayed')], 20);
  assert.equal(line[statKey('rebounds')], 180);
  assert.equal(line[statKey('assists')], 95);
  assert.equal(line[statKey('points')], 500);
  assert.equal(line[statKey('avgPoints')], 25);
  assert.equal(Object.keys(line).length, 5, 'a category with no names is ignored');
});

test('missing and non-numeric values are left out rather than stored as zero', () => {
  const names = new Map([['general', ['gamesPlayed', 'rebounds']]]);
  const line = statLineFrom(names, [{ name: 'general', values: [12] }]);
  assert.equal(line[statKey('gamesPlayed')], 12);
  assert.equal(statKey('rebounds') in line, false);
  assert.deepEqual(statLineFrom(names, undefined), {});
});
