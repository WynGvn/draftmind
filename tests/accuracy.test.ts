import { strict as assert } from 'node:assert';
import { test } from 'node:test';
import { combine, scoreWeek, STARTER_POINTS, type WeekSnapshot } from '../src/lib/accuracy.ts';

const snap = (players: WeekSnapshot['players']): WeekSnapshot =>
  ({ season: 2026, week: 10, takenAt: '2026-11-08T00:00:00Z', players });

test('measures how far each source was from what happened', () => {
  const s = scoreWeek(
    snap({ a: { model: 20, espn: 14 }, b: { model: 10, espn: 12 } }),
    { a: 18, b: 10 },
    { a: 'RB', b: 'WR' },
  );
  // model off by 2 and 0; espn off by 4 and 2
  assert.equal(s.overall.model?.mae, 1);
  assert.equal(s.overall.espn?.mae, 3);
  assert.equal(s.n, 2);
});

test('a player who did not play counts as zero, not as missing', () => {
  const s = scoreWeek(snap({ a: { model: 15 } }), {}, { a: 'RB' });
  assert.equal(s.n, 1, 'he is scored');
  assert.equal(s.overall.model?.mae, 15, 'the whole projection was the error');
});

test('ignores players nobody would start', () => {
  const s = scoreWeek(
    snap({ scrub: { model: STARTER_POINTS - 0.1, espn: 1 }, starter: { model: 12 } }),
    { scrub: 0, starter: 12 },
    { scrub: 'TE', starter: 'QB' },
  );
  assert.equal(s.n, 1, 'only the startable player is scored');
  assert.equal(s.overall.model?.mae, 0);
});

test('reports bias separately from error', () => {
  const s = scoreWeek(snap({ a: { model: 20 }, b: { model: 20 } }), { a: 10, b: 10 }, { a: 'RB', b: 'RB' });
  assert.equal(s.overall.model?.bias, 10, 'consistently ten points too high');
  assert.equal(s.overall.model?.mae, 10);

  const even = scoreWeek(snap({ a: { model: 20 }, b: { model: 10 } }), { a: 10, b: 20 }, { a: 'RB', b: 'RB' });
  assert.equal(even.overall.model?.bias, 0, 'errors cancel, so no bias');
  assert.equal(even.overall.model?.mae, 10, 'but it was still wrong twice');
});

test('counts how often the model was the closer of two', () => {
  const s = scoreWeek(
    snap({ a: { model: 10, espn: 20 }, b: { model: 10, espn: 20 }, c: { model: 30, espn: 12 } }),
    { a: 11, b: 11, c: 11 },
    { a: 'WR', b: 'WR', c: 'WR' },
  );
  assert.equal(s.modelCloserThan.espn, 0.667, "rounded to a tenth of a percent");
  assert.equal(s.modelCloserThan.sleeper, undefined, 'sleeper had no lines, so no claim is made');
});

test('splits the error by position', () => {
  const s = scoreWeek(
    snap({ qb: { model: 25 }, rb: { model: 10 } }),
    { qb: 25, rb: 20 },
    { qb: 'QB', rb: 'RB' },
  );
  assert.equal(s.byPos.QB?.model?.mae, 0);
  assert.equal(s.byPos.RB?.model?.mae, 10);
});

test('several weeks combine by how much each one measured', () => {
  const light = scoreWeek(snap({ a: { model: 20 } }), { a: 10 }, { a: 'RB' });
  const heavy = scoreWeek(
    snap({ a: { model: 10 }, b: { model: 10 }, c: { model: 10 } }),
    { a: 10, b: 10, c: 10 },
    { a: 'RB', b: 'RB', c: 'RB' },
  );
  const both = combine([light, heavy]);
  assert.equal(both.model?.n, 4);
  assert.equal(both.model?.mae, 2.5, 'one miss of ten across four players');
});

test('a week nobody projected produces no claim at all', () => {
  const s = scoreWeek(snap({}), {}, {});
  assert.equal(s.n, 0);
  assert.deepEqual(s.overall, {});
  assert.deepEqual(s.modelCloserThan, {});
});
