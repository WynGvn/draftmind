/**
 * The draft plan: what to do with the pick you were given.
 *
 * Draft advice in the abstract ("take a running back early") is close to useless,
 * because what reaches pick 11 of a 14-team league is nothing like what reaches pick 2
 * of an 8-team one. So this works it out by playing the draft: it runs the whole thing
 * many times over, with the computer managers drafting the way they do in a real mock
 * and you taking the app's own top suggestion every turn, then reports what actually
 * happened — which position was the right call in each round, which players were still
 * there, and what the finished roster was worth.
 *
 * No app or network dependencies, so it runs in the app, on a server and in tests.
 */
import {
  applyPick, availablePlayers, bestLineup, cpuPick, isComplete, makeRng, newDraft, onTheClock, suggest,
  teamRoster, type DraftState,
} from './draftEngine.ts';
import { rosterSize } from './scoring.ts';
import type { LeagueSettings, Position, RankedPlayer } from './types.ts';

export interface PlanTarget {
  player: RankedPlayer;
  /** Share of drafts where this player was still on the board at this pick, 0–1. */
  available: number;
  /** Share of drafts where taking him was the best move at this pick, 0–1. */
  taken: number;
}

export interface PlanRound {
  round: number;
  /** Your overall pick number in this round. */
  overall: number;
  /** Positions by how often each was the right call here, highest first. */
  positions: { pos: Position; share: number }[];
  /** Who to aim for, most likely first. */
  targets: PlanTarget[];
  /** Players worth knowing about who are usually gone by the time you pick. */
  gone: PlanTarget[];
  /** One line you can act on. */
  advice: string;
}

export interface DraftPlan {
  teams: number;
  /** Your draft slot, counting from 1. */
  slot: number;
  rounds: PlanRound[];
  /** Average projected points from the starting lineup this plan ends with. */
  projected: number;
  /** Where that finished among the league's teams, averaged over the drafts. */
  finish: number;
  /** How many drafts were played to work this out. */
  drafts: number;
  summary: string;
}

export interface PlanOptions {
  /** Drafts to play. More is steadier and slower; 24 settles the big calls. */
  drafts?: number;
  seed?: number;
}

/** Keeps the simulation quick: nobody in a draft of this size reaches the deep bench. */
function poolFor(ranked: RankedPlayer[], teams: number, rounds: number): RankedPlayer[] {
  return ranked.slice(0, Math.min(ranked.length, teams * rounds + teams * 4 + 40));
}

/**
 * Plays the draft `drafts` times from one slot and reports what kept happening.
 *
 * `slot` counts from 1, the way a draft order is written down.
 */
export function planDraft(
  ranked: RankedPlayer[],
  settings: LeagueSettings,
  slot: number,
  options: PlanOptions = {},
): DraftPlan {
  const drafts = Math.max(1, options.drafts ?? 24);
  const teams = settings.teams;
  const userTeam = Math.min(Math.max(0, slot - 1), teams - 1);
  const wanted = rosterSize(settings);
  const rounds = Math.max(1, Math.min(wanted, Math.floor(ranked.length / Math.max(1, teams))));
  const pool = poolFor(ranked, teams, rounds);
  const byId = new Map(pool.map((p) => [p.id, p]));
  const sim: LeagueSettings = { ...settings, slots: settings.slots };

  // round -> what happened there, across every draft played
  const chosenByRound: Map<string, number>[] = Array.from({ length: rounds }, () => new Map());
  const posByRound: Map<string, number>[] = Array.from({ length: rounds }, () => new Map());
  const seenByRound: Map<string, number>[] = Array.from({ length: rounds }, () => new Map());
  let pointsTotal = 0;
  let finishTotal = 0;

  for (let run = 0; run < drafts; run++) {
    const rng = makeRng((options.seed ?? 20_260_000) + run * 7919);
    let d: DraftState = { ...newDraft(sim, userTeam), rounds };
    let round = 0;

    while (!isComplete(d)) {
      const available = availablePlayers(d, pool);
      if (available.length === 0) break;
      if (onTheClock(d) === userTeam) {
        // Everyone the user could reasonably be looking at when their turn comes.
        const seen = seenByRound[Math.min(round, rounds - 1)];
        for (const p of available.slice(0, 24)) seen.set(p.id, (seen.get(p.id) ?? 0) + 1);

        const best = suggest(d, userTeam, available, byId, 1)[0];
        const pick = best?.player ?? available[0];
        const at = Math.min(round, rounds - 1);
        chosenByRound[at].set(pick.id, (chosenByRound[at].get(pick.id) ?? 0) + 1);
        posByRound[at].set(pick.pos, (posByRound[at].get(pick.pos) ?? 0) + 1);
        round++;
        d = applyPick(d, pick.id);
      } else {
        const pick = cpuPick(d, available, byId, rng);
        if (!pick) break;
        d = applyPick(d, pick.id);
      }
    }

    // What the finished roster was worth, and how it compared.
    const mine = bestLineup(teamRoster(d, userTeam, byId), sim).points;
    pointsTotal += mine;
    let better = 0;
    for (let t = 0; t < teams; t++) {
      if (t === userTeam) continue;
      if (bestLineup(teamRoster(d, t, byId), sim).points > mine) better++;
    }
    finishTotal += better + 1;
  }

  const plan: PlanRound[] = [];
  for (let r = 0; r < rounds; r++) {
    const overall = overallPick(r + 1, userTeam, teams);
    const positions = share(posByRound[r], drafts).map(([pos, s]) => ({ pos: pos as Position, share: s }));
    const targets = share(chosenByRound[r], drafts)
      .slice(0, 3)
      .map(([id, taken]) => ({
        player: byId.get(id)!,
        taken,
        available: (seenByRound[r].get(id) ?? 0) / drafts,
      }))
      .filter((t) => t.player);
    // Someone you might be hoping for who is usually taken before your turn.
    const gone = share(seenByRound[r], drafts)
      .filter(([id, seenShare]) => seenShare > 0 && seenShare < 0.45 && !chosenByRound[r].has(id))
      .slice(0, 2)
      .map(([id, availableShare]) => ({ player: byId.get(id)!, available: availableShare, taken: 0 }))
      .filter((t) => t.player);
    plan.push({ round: r + 1, overall, positions, targets, gone, advice: adviceFor(r + 1, overall, positions, targets) });
  }

  const projected = Math.round(pointsTotal / drafts);
  const finish = Math.round((finishTotal / drafts) * 10) / 10;
  return {
    teams,
    slot: userTeam + 1,
    rounds: plan,
    projected,
    finish,
    drafts,
    summary: summaryFor(userTeam + 1, teams, plan, projected, finish),
  };
}

/** Snake order: the overall pick a slot owns in a given round. */
export function overallPick(round: number, userTeam: number, teams: number): number {
  const indexInRound = round % 2 === 1 ? userTeam : teams - 1 - userTeam;
  return (round - 1) * teams + indexInRound + 1;
}

function share(counts: Map<string, number>, total: number): [string, number][] {
  return [...counts.entries()]
    .map(([k, n]) => [k, n / total] as [string, number])
    .sort((a, b) => b[1] - a[1]);
}

function pct(n: number): string {
  return `${Math.round(n * 100)}%`;
}

function adviceFor(round: number, overall: number, positions: { pos: Position; share: number }[], targets: PlanTarget[]): string {
  if (positions.length === 0) return `Pick ${overall}: take the best player left.`;
  const top = positions[0];
  const second = positions[1];
  const where = `Pick ${overall}`;
  const lead =
    top.share >= 0.8
      ? `${where}: take a ${top.pos}.`
      : second
        ? `${where}: usually a ${top.pos} (${pct(top.share)}), sometimes a ${second.pos} (${pct(second.share)}).`
        : `${where}: usually a ${top.pos} (${pct(top.share)}).`;
  const first = targets[0];
  if (!first) return lead;
  if (first.available >= 0.85) return `${lead} ${first.player.name} is nearly always there.`;
  if (first.available >= 0.5) return `${lead} ${first.player.name} is there ${pct(first.available)} of the time.`;
  return `${lead} Aim for ${first.player.name} if he lasts; have a second name ready.`;
}

function summaryFor(slot: number, teams: number, rounds: PlanRound[], projected: number, finish: number): string {
  const early = rounds
    .slice(0, Math.min(5, rounds.length))
    .map((r) => r.positions[0]?.pos)
    .filter((p): p is Position => !!p);
  const shape = early.length ? early.join(' → ') : 'best available';
  const place = finish <= 1.5 ? 'the best roster in the league' : `about ${ordinal(Math.round(finish))} of ${teams}`;
  return `From pick ${slot} of ${teams}, the first rounds usually go ${shape}, ending with ${projected.toLocaleString()} projected starter points — ${place}.`;
}

function ordinal(n: number): string {
  const rest = n % 100;
  if (rest >= 11 && rest <= 13) return `${n}th`;
  return `${n}${['th', 'st', 'nd', 'rd'][n % 10] ?? 'th'}`;
}
