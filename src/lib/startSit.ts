/**
 * Start/Sit verdicts: each player's weekly projection adjusted by his matchup, ranked
 * within his position against how many players at that position start in the league.
 */
import { leagueStarterDemand } from './draftEngine.ts';
import type { LeagueSettings, Position } from './types.ts';

export type Verdict = 'Start' | 'Flex' | 'Sit' | 'Out' | 'Bye';

export interface StartSitEntry {
  id: string;
  pos: Position;
  /** Weekly projection (availability already applied). */
  pts: number;
  /** Matchup multiplier; undefined when his team has no game this week. */
  mult: number | undefined;
  availability: number;
}

export interface StartSitResult {
  adjusted: number;
  /** Rank at his position by adjusted points (1 = best). */
  posRank: number;
  verdict: Verdict;
}

export function startSit(entries: StartSitEntry[], s: LeagueSettings): Map<string, StartSitResult> {
  const demand = leagueStarterDemand(s);
  const out = new Map<string, StartSitResult>();
  const byPos = new Map<Position, { e: StartSitEntry; adjusted: number }[]>();
  for (const e of entries) {
    if (e.mult === undefined) {
      out.set(e.id, { adjusted: 0, posRank: 0, verdict: 'Bye' });
      continue;
    }
    if (e.availability === 0) {
      out.set(e.id, { adjusted: 0, posRank: 0, verdict: 'Out' });
      continue;
    }
    const list = byPos.get(e.pos) ?? [];
    list.push({ e, adjusted: Math.round(e.pts * e.mult * 10) / 10 });
    byPos.set(e.pos, list);
  }
  for (const [pos, list] of byPos) {
    list.sort((a, b) => b.adjusted - a.adjusted);
    const starters = Math.max(1, demand[pos]);
    list.forEach(({ e, adjusted }, i) => {
      const rank = i + 1;
      const verdict: Verdict = rank <= starters * 0.85 ? 'Start' : rank <= starters * 1.3 ? 'Flex' : 'Sit';
      out.set(e.id, { adjusted, posRank: rank, verdict });
    });
  }
  return out;
}

/** Head to head: the best adjusted projection starts; ties go to the better matchup. */
export function pickStarter(ids: string[], results: Map<string, StartSitResult>, mults: Map<string, number | undefined>): string | null {
  const live = ids.filter((id) => (results.get(id)?.adjusted ?? 0) > 0);
  if (!live.length) return null;
  return live.sort(
    (a, b) => (results.get(b)!.adjusted - results.get(a)!.adjusted) || ((mults.get(b) ?? 1) - (mults.get(a) ?? 1)),
  )[0];
}
