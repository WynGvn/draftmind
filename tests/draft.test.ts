import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  advanceToUser, applyPick, availablePlayers, bestLineup, gradeDraft, isComplete,
  makeRng, newDraft, rankPlayers, suggest, teamForPick, teamRoster,
} from '../src/lib/draftEngine.ts';
import {
  defaultSettings, pointsFor, presetFromRec, rosterSize, slotsFromRosterPositions, SUPERFLEX_SLOTS,
} from '../src/lib/scoring.ts';
import type { LeagueSettings, Player, Position, RankedPlayer } from '../src/lib/types.ts';

const COUNTS: Record<Position, number> = { QB: 40, RB: 90, WR: 110, TE: 40, K: 32, DEF: 32 };
const TOP: Record<Position, number> = { QB: 380, RB: 300, WR: 300, TE: 220, K: 150, DEF: 150 };

function fakePool(): { players: Player[]; proj: Map<string, number> } {
  const players: Player[] = [];
  const proj = new Map<string, number>();
  for (const pos of Object.keys(COUNTS) as Position[]) {
    for (let i = 0; i < COUNTS[pos]; i++) {
      const id = `${pos}${i}`;
      players.push({ id, name: id, pos, team: 'X', age: 25, exp: 3, injury: null, injuryNotes: null, rank: i, depth: 1 });
      proj.set(id, TOP[pos] * Math.pow(0.97, i));
    }
  }
  return { players, proj };
}

function runDraft(settings: LeagueSettings, userTeam: number, seed: number, withAdp = false) {
  const { players, proj } = fakePool();
  const base = rankPlayers(players, (id) => proj.get(id) ?? 0, settings);
  // Fake real-draft ADP: value order, but with kickers and defenses pushed late like real drafts.
  const adpOrder = [...base].sort((a, b) => (['K', 'DEF'].includes(a.pos) ? 1 : 0) - (['K', 'DEF'].includes(b.pos) ? 1 : 0));
  const adpOf = (id: string) => {
    const i = adpOrder.findIndex((p) => p.id === id);
    return withAdp && i < 200 ? { adp: i + 1, stdev: 5 } : undefined;
  };
  const ranked = rankPlayers(players, (id) => proj.get(id) ?? 0, settings, adpOf);
  const byId = new Map<string, RankedPlayer>(ranked.map((p) => [p.id, p]));
  const rng = makeRng(seed);
  let d = advanceToUser(newDraft(settings, userTeam), ranked, byId, rng);
  while (!isComplete(d)) {
    const best = suggest(d, userTeam, availablePlayers(d, ranked), byId, 1)[0];
    d = advanceToUser(applyPick(d, best.player.id), ranked, byId, rng);
  }
  return { d, byId };
}

test('snake order reverses every round', () => {
  assert.deepEqual([0, 1, 2, 3, 4, 5].map((i) => teamForPick(i, 3)), [0, 1, 2, 2, 1, 0]);
});

test('scoring helpers read Sleeper league settings', () => {
  assert.equal(presetFromRec(1), 'ppr');
  assert.equal(presetFromRec(0.5), 'half');
  assert.equal(presetFromRec(0), 'std');
  assert.deepEqual(slotsFromRosterPositions(['QB', 'RB', 'RB', 'SUPER_FLEX', 'BN', 'IDP_FLEX']), {
    QB: 1, RB: 2, SUPER_FLEX: 1, BN: 2,
  });
  const s = { ...defaultSettings(), customScoring: { rec: 1, rec_yd: 0.1 } };
  assert.equal(pointsFor({ rec: 100, rec_yd: 1200, pts_ppr: 5 }, s), 220);
  assert.equal(pointsFor({ pts_half_ppr: 12.34 }, { ...defaultSettings(), scoringPreset: 'half' }), 12.3);
});

test('value over replacement ranks a deep position below a scarce one', () => {
  const s = defaultSettings();
  const { players, proj } = fakePool();
  const ranked = rankPlayers(players, (id) => proj.get(id) ?? 0, s);
  // QB1 has the most raw points, but in 1-QB leagues RB1 should be worth more.
  assert.ok(ranked.findIndex((p) => p.id === 'RB0') < ranked.findIndex((p) => p.id === 'QB0'));
});

for (const [label, settings, withAdp] of [
  ['12-team PPR', defaultSettings(), false],
  ['10-team Superflex', { ...defaultSettings(), teams: 10, slots: { ...SUPERFLEX_SLOTS } }, false],
  ['12-team PPR with ADP', defaultSettings(), true],
  ['10-team Superflex with ADP', { ...defaultSettings(), teams: 10, slots: { ...SUPERFLEX_SLOTS } }, true],
] as [string, LeagueSettings, boolean][]) {
  test(`full simulated draft completes cleanly (${label})`, () => {
    for (const seed of [1, 2, 3]) {
      const { d, byId } = runDraft(settings, 4, seed, withAdp);
      const ids = d.picks.map((p) => p.playerId);
      assert.equal(new Set(ids).size, ids.length, 'no player drafted twice');
      for (let t = 0; t < settings.teams; t++) {
        const roster = teamRoster(d, t, byId);
        assert.equal(roster.length, rosterSize(settings));
        const lineup = bestLineup(roster, settings);
        const startersNeeded = rosterSize(settings) - (settings.slots.BN ?? 0);
        assert.equal(lineup.starters.length, startersNeeded, `team ${t} can field a full lineup`);
        // Kickers and defenses should not go before the last few rounds.
        const firstKDef = d.picks.find((p) => p.team === t && ['K', 'DEF'].includes(byId.get(p.playerId)!.pos));
        assert.ok(firstKDef && firstKDef.round >= d.rounds - 3, `team ${t} took K/DEF too early`);
      }
      if (settings.slots.SUPER_FLEX) {
        const qbs = teamRoster(d, 4, byId).filter((p) => p.pos === 'QB').length;
        assert.ok(qbs >= 2, 'superflex team drafts at least two QBs');
      }
      const grades = gradeDraft(d, byId);
      assert.equal(new Set(grades.map((g) => g.rank)).size, settings.teams);
    }
  });
}

test('computer teams with ADP draft close to ADP order', () => {
  const { d, byId } = runDraft(defaultSettings(), 4, 9, true);
  const cpuEarly = d.picks.filter((p) => p.team !== 4 && p.overall < 36);
  const avgGap = cpuEarly.reduce((t, p) => t + Math.abs((byId.get(p.playerId)!.adp ?? 999) - (p.overall + 1)), 0) / cpuEarly.length;
  assert.ok(avgGap < 10, `average distance from ADP ${avgGap}`);
});
