/**
 * The draft plan for every sport outside the NFL.
 *
 * Same idea as src/lib/draftPlan.ts, against this engine: play the whole draft many
 * times over, with the computer teams drafting the way they do in a real mock and you
 * taking the app's own top suggestion every turn, then report what actually happened in
 * each round. Advice worked out this way answers the question that matters — what
 * reaches *your* pick in *this* size of league — rather than repeating general wisdom.
 *
 * No app or network dependencies, so it runs in the app, on a server and in tests.
 */
import type { SportConfig } from '../sports.ts';
import { bestLineup, cpuPick, rosterOf, suggestPicks, teamForPick, type DraftState, type Valued } from './engine.ts';
import type { SPlayer } from './types.ts';

export interface SPlanTarget {
  player: SPlayer;
  /** Share of drafts where he was still on the board at this pick, 0–1. */
  available: number;
  /** Share of drafts where taking him was the best move, 0–1. */
  taken: number;
}

export interface SPlanRound {
  round: number;
  /** Your overall pick number in this round. */
  overall: number;
  positions: { pos: string; share: number }[];
  targets: SPlanTarget[];
  gone: SPlanTarget[];
  advice: string;
}

export interface SDraftPlan {
  teams: number;
  /** Your draft slot, counting from 1. */
  slot: number;
  rounds: SPlanRound[];
  /** Average projected points from the starting lineup this plan ends with. */
  projected: number;
  /** Where that finished among the league's teams, averaged over the drafts. */
  finish: number;
  drafts: number;
  summary: string;
}

/** Snake order: the overall pick a slot owns in a given round. */
export function overallPick(round: number, slot: number, teams: number): number {
  const indexInRound = round % 2 === 1 ? slot - 1 : teams - slot;
  return (round - 1) * teams + indexInRound + 1;
}

function mulberry(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

export interface SPlanOptions {
  drafts?: number;
  seed?: number;
}

export function planSportDraft(
  valued: Valued[],
  sport: SportConfig,
  opts: { teams: number; rounds: number; slot: number; slots: Parameters<typeof bestLineup>[1] },
  options: SPlanOptions = {},
): SDraftPlan {
  const drafts = Math.max(1, options.drafts ?? 12);
  const teams = Math.max(2, opts.teams);
  const slot = Math.min(Math.max(1, opts.slot), teams);
  const rounds = Math.max(1, Math.min(opts.rounds, Math.floor(valued.length / teams)));
  // Nobody in a draft this size reaches the deep bench, and a shorter board is quicker.
  const pool = valued.slice(0, Math.min(valued.length, teams * rounds + teams * 4 + 40));
  const byId = new Map(pool.map((v) => [v.player.id, v.player]));

  const chosen: Map<string, number>[] = Array.from({ length: rounds }, () => new Map());
  const posCount: Map<string, number>[] = Array.from({ length: rounds }, () => new Map());
  const seen: Map<string, number>[] = Array.from({ length: rounds }, () => new Map());
  let pointsTotal = 0;
  let finishTotal = 0;

  for (let run = 0; run < drafts; run++) {
    const rand = mulberry((options.seed ?? 20_260_000) + run * 7919);
    let state: DraftState = { teams, rounds, mySlot: slot, picks: [] };
    const taken = new Set<string>();
    let myRound = 0;

    for (let pickNo = 1; pickNo <= teams * rounds; pickNo++) {
      const team = teamForPick(pickNo, teams);
      const available = pool.filter((v) => !taken.has(v.player.id));
      if (available.length === 0) break;
      const roster = rosterOf(state, team, byId);
      let pick: Valued | undefined;
      if (team === slot) {
        const at = Math.min(myRound, rounds - 1);
        for (const v of available.slice(0, 24)) seen[at].set(v.player.id, (seen[at].get(v.player.id) ?? 0) + 1);
        pick = suggestPicks(available, roster, sport, 1)[0] ?? available[0];
        chosen[at].set(pick.player.id, (chosen[at].get(pick.player.id) ?? 0) + 1);
        posCount[at].set(pick.player.pos, (posCount[at].get(pick.player.pos) ?? 0) + 1);
        myRound++;
      } else {
        pick = cpuPick(available, roster, sport, rand);
      }
      if (!pick) break;
      taken.add(pick.player.id);
      state = { ...state, picks: [...state.picks, { pickNo, team, playerId: pick.player.id }] };
    }

    const mine = bestLineup(rosterOf(state, slot, byId), opts.slots, (p) => p.ros).total;
    pointsTotal += mine;
    let better = 0;
    for (let t = 1; t <= teams; t++) {
      if (t === slot) continue;
      if (bestLineup(rosterOf(state, t, byId), opts.slots, (p) => p.ros).total > mine) better++;
    }
    finishTotal += better + 1;
  }

  const plan: SPlanRound[] = [];
  for (let r = 0; r < rounds; r++) {
    const positions = share(posCount[r], drafts).map(([pos, s]) => ({ pos, share: s }));
    const targets = share(chosen[r], drafts)
      .slice(0, 3)
      .map(([id, taken]) => ({ player: byId.get(id)!, taken, available: (seen[r].get(id) ?? 0) / drafts }))
      .filter((t) => t.player);
    const gone = share(seen[r], drafts)
      .filter(([id, s]) => s > 0 && s < 0.45 && !chosen[r].has(id))
      .slice(0, 2)
      .map(([id, available]) => ({ player: byId.get(id)!, available, taken: 0 }))
      .filter((t) => t.player);
    const overall = overallPick(r + 1, slot, teams);
    plan.push({ round: r + 1, overall, positions, targets, gone, advice: adviceFor(overall, positions, targets) });
  }

  const projected = Math.round(pointsTotal / drafts);
  const finish = Math.round((finishTotal / drafts) * 10) / 10;
  const early = plan.slice(0, Math.min(5, plan.length)).map((r) => r.positions[0]?.pos).filter(Boolean);
  return {
    teams,
    slot,
    rounds: plan,
    projected,
    finish,
    drafts,
    summary:
      `From pick ${slot} of ${teams}, the first rounds usually go ${early.length ? early.join(' → ') : 'best available'}, ` +
      `ending with ${projected.toLocaleString()} projected starter points — ` +
      (finish <= 1.5 ? 'the best roster in the league' : `about ${ordinal(Math.round(finish))} of ${teams}`) + '.',
  };
}

function share(counts: Map<string, number>, total: number): [string, number][] {
  return [...counts.entries()].map(([k, n]) => [k, n / total] as [string, number]).sort((a, b) => b[1] - a[1]);
}

function pct(n: number): string {
  return `${Math.round(n * 100)}%`;
}

function adviceFor(overall: number, positions: { pos: string; share: number }[], targets: SPlanTarget[]): string {
  if (positions.length === 0) return `Pick ${overall}: take the best player left.`;
  const [top, second] = positions;
  const lead =
    top.share >= 0.8
      ? `Pick ${overall}: take a ${top.pos}.`
      : second
        ? `Pick ${overall}: usually a ${top.pos} (${pct(top.share)}), sometimes a ${second.pos} (${pct(second.share)}).`
        : `Pick ${overall}: usually a ${top.pos} (${pct(top.share)}).`;
  const first = targets[0];
  if (!first) return lead;
  if (first.available >= 0.85) return `${lead} ${first.player.name} is nearly always there.`;
  if (first.available >= 0.5) return `${lead} ${first.player.name} is there ${pct(first.available)} of the time.`;
  return `${lead} Aim for ${first.player.name} if he lasts; have a second name ready.`;
}

function ordinal(n: number): string {
  const rest = n % 100;
  if (rest >= 11 && rest <= 13) return `${n}th`;
  return `${n}${['th', 'st', 'nd', 'rd'][n % 10] ?? 'th'}`;
}
