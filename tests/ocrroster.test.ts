import { strict as assert } from 'node:assert';
import { test } from 'node:test';
import { editDistance, scanRoster, scoreLine, type Candidate } from '../src/lib/ocrRoster.ts';

const pool: Candidate[] = [
  { id: '1', name: 'Bijan Robinson', pos: 'RB', team: 'ATL' },
  { id: '2', name: "Ja'Marr Chase", pos: 'WR', team: 'CIN' },
  { id: '3', name: 'Puka Nacua', pos: 'WR', team: 'LAR' },
  { id: '4', name: 'Patrick Mahomes', pos: 'QB', team: 'KC' },
  { id: '5', name: 'Marvin Harrison Jr.', pos: 'WR', team: 'ARI' },
  { id: '6', name: 'Brock Bowers', pos: 'TE', team: 'LV' },
  { id: '7', name: 'De\'Von Achane', pos: 'RB', team: 'MIA' },
  { id: '8', name: 'James Cook', pos: 'RB', team: 'BUF' },
];

test('reads a clean screenshot line', () => {
  const r = scanRoster('RB  Bijan Robinson  ATL  18.4', pool);
  assert.deepEqual(r.ids, ['1']);
});

test('survives the letters OCR habitually gets wrong', () => {
  // Zero for O, one for l, rn read as m.
  const r = scanRoster('WR  Puka Nacu0  LAR\nQB  Patrlck Mahomes  KC', pool);
  assert.deepEqual(r.ids, ['3', '4']);
});

test('copes with an apostrophe that did not survive the picture', () => {
  const r = scanRoster('WR JaMarr Chase CIN\nRB DeVon Achane MIA', pool);
  assert.deepEqual(r.ids.sort(), ['2', '7']);
});

test('reads an abbreviated forename', () => {
  const r = scanRoster('RB  B. Robinson  ATL', pool);
  assert.deepEqual(r.ids, ['1']);
});

test('ignores the furniture around the names', () => {
  const text = [
    'My Team            Week 14',
    'STARTERS      PROJ',
    'QB  Patrick Mahomes KC  21.2',
    'FLEX  James Cook  BUF  Q  14.8',
    'BENCH',
    'TE  Brock Bowers  LV  11.1',
  ].join('\n');
  const r = scanRoster(text, pool);
  assert.deepEqual(r.ids, ['4', '8', '6']);
});

test('a suffix does not stop the match', () => {
  const r = scanRoster('WR  Marvin Harrison Jr  ARI', pool);
  assert.deepEqual(r.ids, ['5']);
});

test('nobody is listed twice', () => {
  const r = scanRoster('RB Bijan Robinson ATL\nRB Bijan Robinson ATL', pool);
  assert.deepEqual(r.ids, ['1']);
});

test('a surname alone is not enough to name a man', () => {
  // This is the Bachmeier trap: a bare fuzzy surname is how a brother gets rostered.
  const r = scanRoster('Robinson', pool);
  assert.deepEqual(r.ids, []);
});

test('a line that matches nobody is handed back rather than guessed at', () => {
  const r = scanRoster('WR  Some Unknown Rookie  FA', pool);
  assert.deepEqual(r.ids, []);
  assert.equal(r.unmatched.length, 1);
});

test('the team name helps when the forename is missing', () => {
  const words = ['robinson', 'atl'];
  assert.ok(scoreLine(words, pool[0]) > scoreLine(['robinson'], pool[0]));
});

test('edit distance gives up early rather than scoring a long wrong word', () => {
  assert.equal(editDistance('mahomes', 'mahomes'), 0);
  assert.equal(editDistance('mah0mes', 'mahomes'), 1);
  assert.ok(editDistance('mahomes', 'henderson', 3) > 3);
});

test('a short name is held to a stricter standard than a long one', () => {
  // "Cook" and "Cook" only; "Hook" is a different man, and four letters is too few to
  // tell a typo from a different surname.
  const r = scanRoster('RB  James Hook  BUF', pool);
  assert.deepEqual(r.ids, []);
});
