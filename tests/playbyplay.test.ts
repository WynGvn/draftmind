import { strict as assert } from 'node:assert';
import { test } from 'node:test';
import { drives, fieldSpan, playSummary, situation, type Play } from '../src/lib/playByPlay.ts';

const play = (over: Partial<Play> = {}): Play => ({
  id: 1, qtr: 1, clock: '12:00', team: 'MIN', down: 1, toGo: 10, yardsToGoal: 75, yards: 0,
  kind: 'pass', text: '', scoring: null, turnover: null,
  passer: null, receiver: null, rusher: null, intercepter: null,
  kickYards: null, returnYards: null, returner: null, endsAt: null,
  complete: null, sacked: false, ...over,
});

test('a gain runs toward the opponent end zone', () => {
  const span = fieldSpan(play({ yardsToGoal: 75, yards: 15 }));
  assert.ok(span);
  assert.equal(span.from, 0.25, 'snapped on his own 25');
  assert.equal(span.to, 0.4, 'fifteen yards further on');
  assert.equal(span.backwards, false);
});

test('a loss runs the other way and says so', () => {
  const span = fieldSpan(play({ yardsToGoal: 75, yards: -7 }));
  assert.ok(span);
  assert.ok(span.to < span.from);
  assert.equal(span.backwards, true);
});

test('a touchdown ends at the goal line, not past it', () => {
  const span = fieldSpan(play({ yardsToGoal: 8, yards: 20 }));
  assert.ok(span);
  assert.equal(span.to, 1, 'the field stops at the end zone');
});

test('a play with no field position cannot be drawn', () => {
  assert.equal(fieldSpan(play({ yardsToGoal: null })), null);
});

test('reads the situation the way it is said aloud', () => {
  assert.equal(situation(play({ down: 1, toGo: 10, yardsToGoal: 75 }), 'NE', 'MIN'), '1st & 10 at MIN 25');
  assert.equal(situation(play({ down: 3, toGo: 4, yardsToGoal: 50 }), 'NE', 'MIN'), '3rd & 4 at the 50');
});

test('a spot in the other half is named after the other team', () => {
  // MIN have the ball at the NE 32. Naming it "MIN 32" would put it in the wrong half.
  assert.equal(situation(play({ team: 'MIN', down: 1, toGo: 10, yardsToGoal: 32 }), 'NE', 'MIN'), '1st & 10 at NE 32');
  assert.equal(situation(play({ team: 'NE', down: 1, toGo: 10, yardsToGoal: 32 }), 'NE', 'MIN'), '1st & 10 at MIN 32');
});

test('inside the ten it is and goal, not and the distance', () => {
  assert.equal(situation(play({ team: 'MIN', down: 2, toGo: 8, yardsToGoal: 6 }), 'NE', 'MIN'), '2nd & goal at NE 6');
});

test('summarises a completion by the two men involved', () => {
  assert.equal(
    playSummary(play({ passer: 'K.Cousins', receiver: 'J.Jefferson', yards: 15 })),
    'K.Cousins → J.Jefferson, +15 yds',
  );
});

test('an incompletion is not a nought-yard completion', () => {
  // nflverse names the intended receiver on an incompletion too, so the receiver's
  // presence says nothing about whether the ball was caught.
  assert.equal(
    playSummary(play({ kind: 'pass', passer: 'J.Allen', receiver: 'K.Shakir', yards: 0, complete: false })),
    'J.Allen incomplete to K.Shakir',
  );
  assert.equal(
    playSummary(play({ kind: 'pass', passer: 'J.Allen', receiver: 'K.Shakir', yards: 12, complete: true })),
    'J.Allen → K.Shakir, +12 yds',
  );
});

test('a sack is not a pass that gained nothing', () => {
  assert.equal(
    playSummary(play({ kind: 'pass', passer: 'J.Goff', receiver: null, yards: -7, sacked: true, complete: false })),
    'J.Goff sacked, -7 yds',
  );
});

test('a turnover leads with the turnover', () => {
  assert.match(
    playSummary(play({ turnover: 'interception', intercepter: 'C.Davis', passer: 'K.Cousins' })),
    /Intercepted by C\.Davis off K\.Cousins/,
  );
});

test('a touchdown says so', () => {
  assert.match(playSummary(play({ rusher: 'A.Jones', yards: 4, scoring: 'touchdown' })), /A\.Jones \+4 yds — touchdown/);
});

test('one yard is not one yds', () => {
  assert.match(playSummary(play({ rusher: 'A.Jones', yards: 1 })), /\+1 yd$/);
});

test('splits plays into drives when possession changes', () => {
  const list = [
    play({ id: 1, team: 'MIN' }), play({ id: 2, team: 'MIN' }),
    play({ id: 3, team: 'NE' }),
    play({ id: 4, team: 'MIN' }),
  ];
  const d = drives(list);
  assert.equal(d.length, 3);
  assert.deepEqual(d.map((x) => x.team), ['MIN', 'NE', 'MIN']);
  assert.equal(d[0].plays.length, 2);
});

test('a play with no team joins the drive around it rather than starting one', () => {
  const d = drives([play({ id: 1, team: null }), play({ id: 2, team: 'MIN' })]);
  assert.equal(d.length, 1);
  assert.equal(d[0].team, 'MIN', 'the drive takes the name of the team that turns up');
});

test('a punt flies forwards and is returned back', () => {
  // Punting from his own 37: 44 yards downfield, returned 16.
  const span = fieldSpan(play({ kind: 'punt', yardsToGoal: 63, yards: 0, kickYards: 44, returnYards: 16 }));
  assert.ok(span);
  assert.equal(span.from, 0.37);
  assert.equal(span.landed, 0.81, 'came down on the other 19');
  assert.equal(span.to, 0.65, 'returned 16 back toward the punting team');
});

test('a kickoff flies backwards, because the column belongs to the receiving team', () => {
  // The real row: posteam is the receiving team, yardline_100 35, kick 52, return 22.
  const span = fieldSpan(play({ kind: 'kickoff', yardsToGoal: 35, yards: 0, kickYards: 52, returnYards: 22 }));
  assert.ok(span);
  assert.equal(span.from, 0.65, 'kicked from the other 35');
  assert.equal(span.landed, 0.13, 'caught on his own 13');
  assert.equal(span.to, 0.35, 'brought out to his own 35');
});

test('a touchback is placed where the league placed it, not where the kick landed', () => {
  const span = fieldSpan(play({ kind: 'kickoff', yardsToGoal: 35, kickYards: 65, returnYards: 0, endsAt: 35 }));
  assert.ok(span);
  assert.equal(span.landed, 0, 'the kick itself reached the end zone');
  assert.equal(span.to, 0.35, 'but the ball is spotted on the 35');
});

test('an interception ends where the next snap is, not where the pass was thrown', () => {
  const span = fieldSpan(play({ turnover: 'interception', yardsToGoal: 62, yards: 0, endsAt: 8 }));
  assert.ok(span);
  assert.equal(span.from, 0.38);
  assert.equal(span.to, 0.08, 'carried back the other way');
});

test('a punt with no return ends where it landed', () => {
  const span = fieldSpan(play({ kind: 'punt', yardsToGoal: 60, yards: 0, kickYards: 45, returnYards: null }));
  assert.ok(span);
  assert.equal(span.landed, 0.85);
  assert.equal(span.to, 0.85);
});

test('a kick past the goal line does not run off the field', () => {
  const span = fieldSpan(play({ kind: 'kickoff', yardsToGoal: 35, yards: 0, kickYards: 95 }));
  assert.ok(span);
  assert.equal(span.landed, 0, 'clamped to the goal line rather than off the picture');
});

test('names the returner and both distances', () => {
  assert.equal(
    playSummary(play({ kind: 'punt', kickYards: 49, returnYards: 12, returner: 'T.Felton' })),
    'Punt 49 yds, T.Felton back 12',
  );
  assert.equal(playSummary(play({ kind: 'punt', kickYards: 49 })), 'Punt 49 yds');
});
