import assert from 'node:assert/strict';
import test from 'node:test';
import { overallPick, planDraft } from '../src/lib/draftPlan.ts';
import { rankPlayers } from '../src/lib/draftEngine.ts';
import { defaultSettings, rosterSize } from '../src/lib/scoring.ts';
import type { LeagueSettings, Player, Position } from '../src/lib/types.ts';

/** A board with a believable curve: the best at each position is worth far more than the last. */
function board(): { ranked: ReturnType<typeof rankPlayers> } {
  const counts: [Position, number, number][] = [
    ['QB', 40, 360], ['RB', 90, 290], ['WR', 110, 290], ['TE', 40, 210], ['K', 20, 150], ['DEF', 20, 140],
  ];
  const players: Player[] = [];
  const proj = new Map<string, number>();
  let n = 0;
  for (const [pos, count, top] of counts) {
    for (let i = 0; i < count; i++) {
      const id = `${pos}${i}`;
      players.push({
        id, name: `${pos} Player ${i + 1}`, pos, team: 'TM', age: 26, exp: 4,
        injury: null, injuryNotes: null, rank: ++n, depth: null,
      });
      proj.set(id, Math.round(top * Math.pow(0.97, i)));
    }
  }
  return { ranked: rankPlayers(players, (id) => proj.get(id) ?? 0, defaultSettings()) };
}

const settingsFor = (teams: number): LeagueSettings => ({ ...defaultSettings(), teams });

test('snake order puts your pick where it belongs', () => {
  // 10 teams, slot 3 (index 2): picks 3, 18, 23, 38…
  assert.equal(overallPick(1, 2, 10), 3);
  assert.equal(overallPick(2, 2, 10), 18);
  assert.equal(overallPick(3, 2, 10), 23);
  // The turn ends: slot 1 and slot 10 get back-to-back picks across rounds 1 and 2.
  assert.equal(overallPick(1, 9, 10), 10);
  assert.equal(overallPick(2, 9, 10), 11);
  assert.equal(overallPick(1, 0, 4), 1);
  assert.equal(overallPick(2, 0, 4), 8);
});

test('a plan covers every round and says something usable about each', () => {
  const { ranked } = board();
  const settings = settingsFor(12);
  const plan = planDraft(ranked, settings, 5, { drafts: 6, seed: 1 });

  assert.equal(plan.teams, 12);
  assert.equal(plan.slot, 5);
  assert.equal(plan.rounds.length, rosterSize(settings));
  assert.equal(plan.drafts, 6);

  plan.rounds.forEach((r, i) => {
    assert.equal(r.round, i + 1);
    assert.equal(r.overall, overallPick(i + 1, 4, 12), `round ${r.round} pick number`);
    assert.ok(r.positions.length > 0, `round ${r.round} names a position`);
    const total = r.positions.reduce((t, p) => t + p.share, 0);
    assert.ok(Math.abs(total - 1) < 0.01, `round ${r.round} position shares add up (${total})`);
    assert.ok(r.positions[0].share >= r.positions[r.positions.length - 1].share, 'ordered by how often');
    assert.ok(r.advice.includes(`Pick ${r.overall}`), `round ${r.round} advice names the pick`);
    for (const t of r.targets) {
      assert.ok(t.player && t.player.name, 'a target is a real player');
      assert.ok(t.taken > 0 && t.taken <= 1);
      assert.ok(t.available >= 0 && t.available <= 1);
    }
  });

  assert.ok(plan.projected > 0, 'the plan is worth points');
  assert.ok(plan.finish >= 1 && plan.finish <= 12, `finish within the league (${plan.finish})`);
  assert.ok(plan.summary.includes('pick 5'), 'the summary names your slot');
});

test('the early rounds go to the positions that are actually scarce', () => {
  const { ranked } = board();
  const plan = planDraft(ranked, settingsFor(12), 1, { drafts: 6, seed: 2 });
  const firstThree = plan.rounds.slice(0, 3).map((r) => r.positions[0].pos);
  for (const pos of firstThree) {
    assert.ok(['RB', 'WR', 'QB', 'TE'].includes(pos), `${pos} is a starter position, not a kicker`);
  }
  // Kickers and defenses are last-round business.
  const late = plan.rounds.slice(-2).flatMap((r) => r.positions.map((p) => p.pos));
  assert.ok(late.includes('K') || late.includes('DEF'), 'the plan leaves K and DEF to the end');
});

test('it plans for any league size from 4 to 16', () => {
  const { ranked } = board();
  for (const teams of [4, 7, 11, 16]) {
    const settings = settingsFor(teams);
    const plan = planDraft(ranked, settings, teams, { drafts: 3, seed: 5 });
    assert.equal(plan.teams, teams);
    assert.equal(plan.slot, teams, 'the last slot is a valid slot');
    assert.equal(plan.rounds[0].overall, teams, 'the last slot picks last in round one');
    assert.ok(plan.rounds.length >= 1);
    assert.ok(plan.projected > 0, `${teams} teams produces a roster`);
    assert.ok(plan.finish >= 1 && plan.finish <= teams);
  }
});

test('a slot outside the league is pulled back into it', () => {
  const { ranked } = board();
  assert.equal(planDraft(ranked, settingsFor(8), 99, { drafts: 2, seed: 3 }).slot, 8);
  assert.equal(planDraft(ranked, settingsFor(8), 0, { drafts: 2, seed: 3 }).slot, 1);
});

test('the same seed plans the same draft twice', () => {
  const { ranked } = board();
  const a = planDraft(ranked, settingsFor(10), 4, { drafts: 4, seed: 11 });
  const b = planDraft(ranked, settingsFor(10), 4, { drafts: 4, seed: 11 });
  assert.equal(a.summary, b.summary);
  assert.deepEqual(a.rounds.map((r) => r.positions[0].pos), b.rounds.map((r) => r.positions[0].pos));
});
