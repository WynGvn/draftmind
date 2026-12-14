import { strict as assert } from 'node:assert';
import { test } from 'node:test';
import { kickoffOf } from '../src/lib/matchups.ts';
import type { Game } from '../src/lib/matchups.ts';
import { stateOf, weekToShow } from '../src/lib/liveWeek.ts';

const game = (week: number, kickoff: string | null, home = 'KC', away = 'DEN'): Game =>
  ({ season: 2026, week, home, away, spread: null, total: null, kickoff });

const SUN_1PM = Date.parse('2026-12-13T18:00:00Z'); // 1pm Eastern
const schedule = [
  game(13, '2026-12-06T18:00:00-05:00'),
  game(14, '2026-12-13T13:00:00-05:00'),
];
const scores = (map: Record<number, number>) => (w: number) => map[w] ?? null;

test('before kickoff it shows the last week he played, by name', () => {
  const before = Date.parse('2026-12-11T12:00:00Z');
  const r = weekToShow(schedule, 'KC', 2026, 14, scores({ 13: 18.4 }), before);
  assert.equal(r.week, 13, 'the heading says the week the number belongs to');
  assert.equal(r.points, 18.4);
  assert.equal(r.state, 'final');
});

test('once he kicks off it switches to this week, live', () => {
  const during = SUN_1PM + 40 * 60 * 1000;
  const r = weekToShow(schedule, 'KC', 2026, 14, scores({ 13: 18.4, 14: 6.2 }), during);
  assert.equal(r.week, 14);
  assert.equal(r.state, 'live');
  assert.equal(r.points, 6.2);
});

test('after the game it keeps this week, as a final figure', () => {
  const after = SUN_1PM + 5 * 60 * 60 * 1000;
  const r = weekToShow(schedule, 'KC', 2026, 14, scores({ 13: 18.4, 14: 21.9 }), after);
  assert.equal(r.week, 14);
  assert.equal(r.state, 'final');
  assert.equal(r.points, 21.9);
});

test('a zero while he is playing is a real zero, not a missing one', () => {
  const during = SUN_1PM + 10 * 60 * 1000;
  const r = weekToShow(schedule, 'KC', 2026, 14, scores({ 13: 18.4, 14: 0 }), during);
  assert.equal(r.week, 14);
  assert.equal(r.points, 0, 'he is on the field with nothing yet, which is worth showing');
});

test('a bye week is stepped over rather than shown as nothing', () => {
  // No week 13 fixture at all: the last real game was week 12.
  const withBye = [game(12, '2026-11-29T18:00:00-05:00'), game(14, '2026-12-13T13:00:00-05:00')];
  const before = Date.parse('2026-12-11T12:00:00Z');
  const r = weekToShow(withBye, 'KC', 2026, 14, scores({ 12: 12.5 }), before);
  assert.equal(r.week, 12);
  assert.equal(r.points, 12.5);
});

test('a week with no score recorded is skipped, not shown as a blank', () => {
  const before = Date.parse('2026-12-11T12:00:00Z');
  const sched = [game(12, '2026-11-29T18:00:00-05:00'), game(13, '2026-12-06T18:00:00-05:00'), game(14, '2026-12-13T13:00:00-05:00')];
  const r = weekToShow(sched, 'KC', 2026, 14, scores({ 12: 9.1 }), before);
  assert.equal(r.week, 12, 'week 13 has no figure, so it is passed over');
});

test('names the opponent, and marks an away game', () => {
  const before = Date.parse('2026-12-11T12:00:00Z');
  const home = weekToShow([game(14, '2026-12-13T13:00:00-05:00', 'KC', 'DEN')], 'KC', 2026, 14, scores({}), before);
  assert.equal(home.opponent, 'DEN');
  const away = weekToShow([game(14, '2026-12-13T13:00:00-05:00', 'DEN', 'KC')], 'KC', 2026, 14, scores({}), before);
  assert.equal(away.opponent, '@DEN');
});

test('a team on bye this week says so', () => {
  const before = Date.parse('2026-12-11T12:00:00Z');
  const r = weekToShow([game(14, '2026-12-13T13:00:00-05:00', 'NE', 'BUF')], 'KC', 2026, 14, scores({}), before);
  assert.equal(r.state, 'bye');
});

test('a fixture with no time set is treated as still to come', () => {
  assert.equal(stateOf(game(14, null), SUN_1PM), 'upcoming');
});

test('reads kickoff out of the schedule file in Eastern time', () => {
  // December: Eastern is five hours behind UTC.
  assert.equal(kickoffOf({ gameday: '2026-12-14', gametime: '20:20' }), '2026-12-14T20:20:00-05:00');
  // September: daylight saving, so four.
  assert.equal(kickoffOf({ gameday: '2026-09-13', gametime: '13:00' }), '2026-09-13T13:00:00-04:00');
});

test('survives a schedule row with no date or a placeholder time', () => {
  assert.equal(kickoffOf({ gameday: 'NA', gametime: '13:00' }), null);
  assert.equal(kickoffOf({ gameday: '2026-12-14', gametime: 'NA' }), '2026-12-14T13:00:00-05:00');
});

test('the daylight saving changeover lands on the right side', () => {
  // 2026: daylight saving ends on Sunday 1 November, when the clocks go back at 2am —
  // so a 1pm game that same afternoon is already on standard time, not the hour before.
  assert.ok(kickoffOf({ gameday: '2026-10-25', gametime: '13:00' })!.endsWith('-04:00'), 'the Sunday before');
  assert.ok(kickoffOf({ gameday: '2026-11-01', gametime: '13:00' })!.endsWith('-05:00'), 'the changeover itself');
  assert.ok(kickoffOf({ gameday: '2026-11-08', gametime: '13:00' })!.endsWith('-05:00'), 'the Sunday after');
  // And in spring, the second Sunday in March, the same way round.
  assert.ok(kickoffOf({ gameday: '2026-03-07', gametime: '13:00' })!.endsWith('-05:00'));
  assert.ok(kickoffOf({ gameday: '2026-03-08', gametime: '13:00' })!.endsWith('-04:00'));
});

test('with no scores to hand it still picks the last finished game', () => {
  // The screen has to settle on a week before it can fetch that week's figures.
  const before = Date.parse('2026-12-11T12:00:00Z');
  const r = weekToShow(schedule, 'KC', 2026, 14, undefined, before);
  assert.equal(r.week, 13);
  assert.equal(r.points, null, 'the number comes later; the week is the decision');
});
