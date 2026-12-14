import { strict as assert } from 'node:assert';
import { test } from 'node:test';
import { ACTIVE_SPORTS, isActiveSportId, isSportId, SPORT_GROUPS } from '../src/lib/sports.ts';

test('an archived sport cannot be opened', () => {
  // A stored pick for one of these would otherwise load a file that is no longer
  // published, and the app would be dead for that person until they cleared storage.
  for (const archived of ['nba', 'mlb', 'epl', 'nhl', 'wnba']) {
    assert.equal(isActiveSportId(archived), false, `${archived} is archived`);
    assert.equal(isSportId(archived), false, 'and the id list agrees, as it is built from the same filter');
  }
});

test('the sports that are switched on do open', () => {
  assert.equal(isActiveSportId('nfl'), true);
  assert.equal(isActiveSportId('cfb'), true);
});

test('rubbish is neither', () => {
  assert.equal(isActiveSportId('hockey-but-wrong'), false);
  assert.equal(isActiveSportId(null), false);
  assert.equal(isActiveSportId(undefined), false);
});

test('there is a non-NFL sport to fall back on', () => {
  // The old fallback was a hard-coded 'nba', which became the 404 it was meant to avoid.
  const fallback = ACTIVE_SPORTS.find((s) => s !== 'nfl');
  assert.ok(fallback, 'something other than the NFL must be switched on');
  assert.equal(isActiveSportId(fallback), true);
});

test('the picker only offers sports that still publish data', () => {
  const offered = SPORT_GROUPS.flatMap((g) => g.sports);
  for (const id of offered) assert.equal(isActiveSportId(id), true, `${id} is offered but archived`);
});
