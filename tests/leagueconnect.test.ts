import { strict as assert } from 'node:assert';
import { test } from 'node:test';
import { isLeagueSet } from '../src/lib/leagueSetup.ts';
import { defaultSettings } from '../src/lib/scoring.ts';
import { SUPERFLEX_SLOTS } from '../src/lib/scoring.ts';

test('a fresh install is not set up, so the prompt shows', () => {
  assert.equal(isLeagueSet(defaultSettings(), false), false);
});

test('a connected team counts, whatever the settings say', () => {
  assert.equal(isLeagueSet(defaultSettings(), true), true);
});

test('an imported league counts', () => {
  assert.equal(isLeagueSet({ ...defaultSettings(), leagueId: '123' }, false), true);
});

test('changing any of the settings by hand counts as answering', () => {
  // The defaults are a guess; moving off them is a choice, and the prompt should stop.
  assert.equal(isLeagueSet({ ...defaultSettings(), teams: 10 }, false), true);
  assert.equal(isLeagueSet({ ...defaultSettings(), scoringPreset: 'half' }, false), true);
  assert.equal(isLeagueSet({ ...defaultSettings(), slots: { ...SUPERFLEX_SLOTS } }, false), true);
  assert.equal(isLeagueSet({ ...defaultSettings(), customScoring: { rec: 0.5 } }, false), true);
});

test('settings that happen to match the defaults still read as unanswered', () => {
  // Someone whose league really is 12-team PPR loses nothing: the prompt is two taps
  // to dismiss by confirming, and the alternative is guessing they meant it.
  assert.equal(isLeagueSet({ ...defaultSettings(), name: '12-team PPR' }, false), false);
});
