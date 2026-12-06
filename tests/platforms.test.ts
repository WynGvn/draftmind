import assert from 'node:assert/strict';
import test from 'node:test';
import { canSync, espnLeagueIdFrom, espnSeason, fantraxLeagueIdFrom, fantraxName, makeMatcher, platformsFor } from '../src/lib/platforms.ts';

test('league links', () => {
  assert.equal(espnLeagueIdFrom('https://fantasy.espn.com/football/league?leagueId=42654852&seasonId=2026'), '42654852');
  assert.equal(fantraxLeagueIdFrom('https://www.fantrax.com/fantasy/league/96igs4677sgjk7ol/home'), '96igs4677sgjk7ol');
  assert.equal(fantraxName('Mahomes, Patrick'), 'Patrick Mahomes');
  assert.equal(espnSeason('nba', '2026-27'), '2027');
  assert.equal(espnSeason('nfl', '2026'), '2026');
});

test('platforms per sport', () => {
  const nfl = platformsFor('nfl').map((p) => p.id);
  for (const id of ['sleeper', 'espn', 'fantrax', 'yahoo', 'nflcom', 'cbs', 'fleaflicker', 'mfl', 'other']) assert.ok(nfl.includes(id as never), id);
  assert.ok(platformsFor('epl').some((p) => p.id === 'fpl'));
  assert.ok(canSync('espn', 'nhl'));
  assert.ok(!canSync('yahoo', 'nfl'));
});

test('name matching prefers the same team, then the better rank', () => {
  const m = makeMatcher([
    { id: 'a', name: 'Josh Allen', team: 'BUF', rank: 1 },
    { id: 'b', name: 'Josh Allen', team: 'JAX', rank: 200 },
    { id: 'c', name: 'Kenneth Walker III', team: 'SEA', rank: 20 },
  ]);
  assert.equal(m({ name: 'Josh Allen' }), 'a');
  assert.equal(m({ name: 'Josh Allen', team: 'JAX' }), 'b');
  assert.equal(m({ name: 'Kenneth Walker' }), 'c');
  assert.equal(m({ name: 'Nobody Here' }), undefined);
});
