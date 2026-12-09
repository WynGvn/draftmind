import { test } from 'node:test';
import assert from 'node:assert/strict';
import { buildPlayerNotes, ppr } from '../src/lib/playerNotes.ts';
import type { GameLog } from '../src/lib/projectionEngine.ts';
import type { Player, Position } from '../src/lib/types.ts';

const P = (id: string, pos: Position, extra: Partial<Player> = {}): Player =>
  ({ id, name: id, pos, team: 'GB', age: 25, exp: 3, injury: null, injuryNotes: null, rank: 1, depth: 1, ...extra });

function log(playerId: string, week: number, stats: Record<string, number>): GameLog {
  return { playerId, season: 2026, week, team: 'GB', stats: { gp: 1, ...stats } };
}

test('PPR scoring matches the standard rules', () => {
  assert.equal(Math.round(ppr({ rec: 6, rec_yd: 88, rec_td: 1 }) * 10) / 10, 20.8);
  assert.equal(Math.round(ppr({ rush_yd: 100, rush_td: 1, fum_lost: 1 }) * 10) / 10, 14);
});

test('a player who has taken over writes a trending-up note and leads his group', () => {
  const logs: GameLog[] = [];
  for (let w = 1; w <= 9; w++) {
    logs.push(log('ALPHA', w, { rec_tgt: w > 6 ? 11 : 4, rec: w > 6 ? 7 : 3, rec_yd: w > 6 ? 95 : 30, off_snp: 55 }));
    logs.push(log('OTHER', w, { rec_tgt: 5, rec: 3, rec_yd: 35, off_snp: 40 }));
    logs.push(log('QB', w, { pass_att: 34, pass_yd: 250, pass_td: 2 }));
  }
  const { notes, season } = buildPlayerNotes(
    { ALPHA: P('ALPHA', 'WR'), OTHER: P('OTHER', 'WR'), QB: P('QB', 'QB') },
    logs,
    2026,
  );
  const text = notes.ALPHA.join(' ');
  assert.match(text, /more work lately/i, text);
  assert.match(text, /Leads the receivers/i, text);
  assert.equal(season.ALPHA.weeks.length, 9);
  assert.ok(season.ALPHA.total > season.OTHER.total);
});

test('a player who is on the field and still not used says so', () => {
  const logs: GameLog[] = [];
  for (let w = 1; w <= 8; w++) {
    logs.push(log('QUIET', w, { rec_tgt: 1, rec: 0.5, rec_yd: 6, off_snp: 42 }));
    logs.push(log('STAR', w, { rec_tgt: 11, rec: 8, rec_yd: 110, off_snp: 55 }));
  }
  const { notes } = buildPlayerNotes({ QUIET: P('QUIET', 'WR'), STAR: P('STAR', 'WR') }, logs, 2026);
  assert.match(notes.QUIET.join(' '), /still quiet despite the playing time/i, notes.QUIET.join(' '));
});

test('every player gets at least one note, including one who has never played', () => {
  const logs = [log('PLAYED', 1, { rush_att: 12, rush_yd: 50 })];
  const roster = {
    PLAYED: P('PLAYED', 'RB'),
    NEVER: P('NEVER', 'RB'),
    HURT: P('HURT', 'WR', { injury: 'IR', injuryNotes: 'Knee' }),
  };
  const { notes } = buildPlayerNotes(roster, logs, 2026);
  for (const id of Object.keys(roster)) assert.ok(notes[id].length > 0, `${id} had no note`);
  assert.match(notes.NEVER[0], /no recorded snaps/i);
  assert.match(notes.HURT[0], /IR/);
});

test('a player back from a long absence is flagged as returning', () => {
  const logs: GameLog[] = [];
  for (let w = 1; w <= 10; w++) logs.push(log('MATE', w, { rec_tgt: 6, rec: 4, rec_yd: 45, off_snp: 50 }));
  for (const w of [1, 2, 9, 10]) logs.push(log('BACK', w, { rec_tgt: 8, rec: 5, rec_yd: 60, off_snp: 48 }));
  const { notes } = buildPlayerNotes({ BACK: P('BACK', 'WR'), MATE: P('MATE', 'WR') }, logs, 2026);
  assert.match(notes.BACK.join(' '), /back after missing 6 games/i, notes.BACK.join(' '));
});

test('snap share comes from the team snap count, not the sum of team-mates', () => {
  // Three receivers each on the field for most of the offence. Summing their snaps would
  // make the "team total" three times too big and report every one of them as part-time.
  const logs: GameLog[] = [];
  for (let w = 1; w <= 6; w++) {
    for (const id of ['A', 'B', 'C']) {
      logs.push(log(id, w, { rec_tgt: 7, rec: 5, rec_yd: 60, off_snp: 50, tm_off_snp: 60 }));
    }
  }
  const roster = { A: P('A', 'WR'), B: P('B', 'WR'), C: P('C', 'WR') };
  const { notes } = buildPlayerNotes(roster, logs, 2026);
  const text = notes.A.join(' ');
  assert.match(text, /on the field for 83% of his team's offensive snaps/i, text);
  assert.doesNotMatch(text, /part-time/i, text);
});

test('a genuinely part-time player is still called part-time', () => {
  const logs: GameLog[] = [];
  for (let w = 1; w <= 6; w++) {
    logs.push(log('SUB', w, { rec_tgt: 2, rec: 1, rec_yd: 12, off_snp: 15, tm_off_snp: 60 }));
    logs.push(log('STARTER', w, { rec_tgt: 9, rec: 6, rec_yd: 80, off_snp: 58, tm_off_snp: 60 }));
  }
  const { notes } = buildPlayerNotes({ SUB: P('SUB', 'WR'), STARTER: P('STARTER', 'WR') }, logs, 2026);
  assert.match(notes.SUB.join(' '), /part-time role: 25%/i, notes.SUB.join(' '));
});

test('a player who has been out for weeks is not described in the present tense', () => {
  // He led the offence while he played, then disappeared in Week 9. Saying he "leads the
  // receivers over the last 4 games" in Week 14 describes October, not now.
  const logs: GameLog[] = [];
  for (let w = 1; w <= 14; w++) {
    logs.push(log('MATE', w, { rec_tgt: 6, rec: 4, rec_yd: 45, off_snp: 50, tm_off_snp: 60 }));
    if (w <= 9) logs.push(log('GONE', w, { rec_tgt: 12, rec: 9, rec_yd: 120, rec_td: 1, off_snp: 55, tm_off_snp: 60 }));
  }
  const { notes } = buildPlayerNotes({ GONE: P('GONE', 'WR'), MATE: P('MATE', 'WR') }, logs, 2026);
  const text = notes.GONE.join(' ');
  assert.match(text, /last played in week 9/i, text);
  assert.doesNotMatch(text, /leads the|lately|finding the end zone/i, text);
  // His team-mate, who has played throughout, still gets the present-tense notes.
  assert.match(notes.MATE.join(' '), /snaps lately|leads the/i, notes.MATE.join(' '));
});

test('a committee back is not called part-time in the same breath as leading the backfield', () => {
  const logs: GameLog[] = [];
  for (let w = 1; w <= 8; w++) {
    logs.push(log('LEAD', w, { rush_att: 11, rush_yd: 45, off_snp: 18, tm_off_snp: 62 }));
    logs.push(log('SPLIT', w, { rush_att: 8, rush_yd: 32, off_snp: 16, tm_off_snp: 62 }));
  }
  const { notes } = buildPlayerNotes({ LEAD: P('LEAD', 'RB'), SPLIT: P('SPLIT', 'RB') }, logs, 2026);
  const text = notes.LEAD.join(' ');
  assert.match(text, /leads the backfield/i, text);
  assert.doesNotMatch(text, /part-time/i, text);
});

test('a player who returned and then went out again is not called "back"', () => {
  const logs: GameLog[] = [];
  for (let w = 1; w <= 14; w++) logs.push(log('MATE', w, { pass_att: 30, pass_yd: 220, off_snp: 60, tm_off_snp: 62 }));
  // Played early, missed three, returned for one week, then gone since Week 8.
  for (const w of [1, 2, 3, 4, 8]) logs.push(log('INOUT', w, { pass_att: 32, pass_yd: 240, pass_td: 2, off_snp: 60, tm_off_snp: 62 }));
  const { notes } = buildPlayerNotes({ INOUT: P('INOUT', 'QB'), MATE: P('MATE', 'QB') }, logs, 2026);
  const text = notes.INOUT.join(' ');
  assert.match(text, /last played in week 8/i, text);
  assert.doesNotMatch(text, /back after missing/i, text);
});
