import assert from 'node:assert/strict';
import test from 'node:test';
import { valuePlayers } from '../src/lib/multi/engine.ts';
import { overallPick, planSportDraft } from '../src/lib/multi/plan.ts';
import type { SPlayer } from '../src/lib/multi/types.ts';
import { SPORTS, starterSlots } from '../src/lib/sports.ts';

const nba = SPORTS.nba;

/** A believable board: the best at each position is worth far more than the last. */
function players(): SPlayer[] {
  const out: SPlayer[] = [];
  for (const [pos, count, top] of [['PG', 60, 42], ['SG', 60, 40], ['SF', 60, 40], ['PF', 60, 41], ['C', 50, 43]] as [string, number, number][]) {
    for (let i = 0; i < count; i++) {
      const perGame = top * Math.pow(0.975, i);
      out.push({
        id: `${pos}${i}`,
        name: `${pos} Player ${i + 1}`,
        team: 'TM',
        pos,
        positions: [pos],
        status: null,
        injury: null,
        photo: null,
        age: 26,
        gp: 20,
        perGame: { pts: perGame },
        totals: { pts: perGame * 20 },
        fppg: perGame,
        recent: perGame,
        projPerGame: perGame,
        week: { games: 3, opp: ['AAA'], proj: perGame * 3 },
        ros: Math.round(perGame * 50),
        availability: 1,
        rank: out.length + 1,
        posRank: i + 1,
      });
    }
  }
  return out;
}

const opts = (teams: number, slot: number) => ({
  teams,
  rounds: starterSlots(nba) + nba.bench,
  slot,
  slots: nba.slots,
});

test('snake order puts your pick where it belongs', () => {
  assert.equal(overallPick(1, 3, 10), 3);
  assert.equal(overallPick(2, 3, 10), 18);
  assert.equal(overallPick(1, 10, 10), 10);
  assert.equal(overallPick(2, 10, 10), 11);
});

test('a sport plan covers every round and says something usable', () => {
  const valued = valuePlayers(players(), nba, 12);
  const plan = planSportDraft(valued, nba, opts(12, 5), { drafts: 4, seed: 1 });

  assert.equal(plan.teams, 12);
  assert.equal(plan.slot, 5);
  assert.equal(plan.rounds.length, starterSlots(nba) + nba.bench);
  plan.rounds.forEach((r, i) => {
    assert.equal(r.round, i + 1);
    assert.equal(r.overall, overallPick(i + 1, 5, 12));
    assert.ok(r.positions.length > 0, `round ${r.round} names a position`);
    const total = r.positions.reduce((t, p) => t + p.share, 0);
    assert.ok(Math.abs(total - 1) < 0.01, `round ${r.round} shares add up`);
    assert.ok(r.advice.startsWith(`Pick ${r.overall}`));
    for (const t of r.targets) assert.ok(t.player?.name, 'targets are real players');
  });
  assert.ok(plan.projected > 0);
  assert.ok(plan.finish >= 1 && plan.finish <= 12);
  assert.ok(plan.summary.includes('pick 5'));
});

test('it plans for any league size from 4 to 16', () => {
  const list = players();
  for (const teams of [4, 9, 16]) {
    const valued = valuePlayers(list, nba, teams);
    const plan = planSportDraft(valued, nba, opts(teams, teams), { drafts: 2, seed: 7 });
    assert.equal(plan.teams, teams);
    assert.equal(plan.slot, teams);
    assert.equal(plan.rounds[0].overall, teams, 'the last slot picks last in round one');
    assert.ok(plan.projected > 0, `${teams} teams produces a roster`);
    assert.ok(plan.finish >= 1 && plan.finish <= teams);
  }
});

test('a slot outside the league is pulled back into it', () => {
  const valued = valuePlayers(players(), nba, 8);
  assert.equal(planSportDraft(valued, nba, opts(8, 99), { drafts: 2, seed: 3 }).slot, 8);
  assert.equal(planSportDraft(valued, nba, opts(8, 0), { drafts: 2, seed: 3 }).slot, 1);
});

test('the same seed plans the same draft twice', () => {
  const valued = valuePlayers(players(), nba, 10);
  const a = planSportDraft(valued, nba, opts(10, 4), { drafts: 3, seed: 11 });
  const b = planSportDraft(valued, nba, opts(10, 4), { drafts: 3, seed: 11 });
  assert.equal(a.summary, b.summary);
  assert.deepEqual(a.rounds.map((r) => r.positions[0].pos), b.rounds.map((r) => r.positions[0].pos));
});
