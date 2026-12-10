/**
 * Trades worth proposing, found by looking at both rosters.
 *
 * The analyzer already grades a trade somebody has typed in, and it compares raw value,
 * which is why it ends by telling you to check your own lineup needs yourself. That is
 * the interesting part and it was being left to the reader.
 *
 * A trade is not good because the players are worth the same. It is good because both
 * teams start a better lineup afterwards, which happens when each side is deep where
 * the other is thin. Two owners with three good running backs and no tight end have
 * nothing to gain from each other; this looks for the pairs who do.
 */
import { bestLineup } from './draftEngine.ts';
import type { LeagueSettings, RankedPlayer } from './types.ts';

export interface TradeIdea {
  /** The player you would send. */
  give: RankedPlayer;
  /** The player you would get. */
  get: RankedPlayer;
  /** Whose roster the other player is on. */
  teamId: string;
  teamName: string;
  /** Points your starting lineup gains over the rest of the season. */
  youGain: number;
  /** Points theirs gains. A trade they would refuse is not a trade. */
  theyGain: number;
  /** Trade value given up minus value received, in the 0-100 scale. */
  valueGap: number;
}

export interface FinderTeam {
  id: string;
  name: string;
  roster: RankedPlayer[];
}

/** Below this, the swap is noise rather than an improvement worth a message. */
const MIN_GAIN = 3;
/** Beyond this value gap, the other owner reads the offer as an insult and stops replying. */
const MAX_VALUE_GAP = 18;
/** Only the players either side would actually move. */
const CANDIDATES = 12;

function lineupPoints(roster: RankedPlayer[], s: LeagueSettings): number {
  return bestLineup(roster, s).points;
}

function swap(roster: RankedPlayer[], out: RankedPlayer, inn: RankedPlayer): RankedPlayer[] {
  return roster.filter((p) => p.id !== out.id).concat(inn);
}

/**
 * One-for-one trades that leave both starting lineups better off.
 *
 * Deliberately only one for one. Multi-player offers are where trade machines start
 * producing packages nobody would send, and a swap both owners can see the sense of in
 * one line is worth more than a clever three-way nobody accepts.
 */
export function findTrades(
  mine: RankedPlayer[],
  others: FinderTeam[],
  values: Map<string, { value: number }>,
  s: LeagueSettings,
  limit = 8,
): TradeIdea[] {
  const myBase = lineupPoints(mine, s);
  const ideas: TradeIdea[] = [];
  const myCandidates = [...mine].sort((a, b) => b.proj - a.proj).slice(0, CANDIDATES);

  for (const team of others) {
    if (!team.roster.length) continue;
    const theirBase = lineupPoints(team.roster, s);
    const theirCandidates = [...team.roster].sort((a, b) => b.proj - a.proj).slice(0, CANDIDATES);

    for (const give of myCandidates) {
      for (const get of theirCandidates) {
        if (give.id === get.id) continue;
        const gaveValue = values.get(give.id)?.value ?? 0;
        const gotValue = values.get(get.id)?.value ?? 0;
        const valueGap = Math.round((gaveValue - gotValue) * 10) / 10;
        if (Math.abs(valueGap) > MAX_VALUE_GAP) continue;

        const youGain = Math.round((lineupPoints(swap(mine, give, get), s) - myBase) * 10) / 10;
        if (youGain < MIN_GAIN) continue;
        const theyGain = Math.round((lineupPoints(swap(team.roster, get, give), s) - theirBase) * 10) / 10;
        if (theyGain < MIN_GAIN) continue;

        ideas.push({ give, get, teamId: team.id, teamName: team.name, youGain, theyGain, valueGap });
      }
    }
  }

  // Best for you first, but a trade the other owner gains more from is likelier to be
  // accepted, so ties go to the one that helps them most.
  ideas.sort((a, b) => b.youGain - a.youGain || b.theyGain - a.theyGain);

  // One idea per player of yours: ten variations on trading the same man is a list of
  // one idea pretending to be ten.
  const seen = new Set<string>();
  const out: TradeIdea[] = [];
  for (const idea of ideas) {
    if (seen.has(idea.give.id)) continue;
    seen.add(idea.give.id);
    out.push(idea);
    if (out.length >= limit) break;
  }
  return out;
}

/** One line explaining why this trade makes sense for both sides. */
export function explainTrade(idea: TradeIdea): string {
  const fair =
    Math.abs(idea.valueGap) <= 4
      ? 'an even swap on value'
      : idea.valueGap > 0
        ? `you give up ${idea.valueGap.toFixed(0)} points of trade value`
        : `you pick up ${Math.abs(idea.valueGap).toFixed(0)} points of trade value`;
  return `Your lineup gains ${idea.youGain.toFixed(1)} points, theirs gains ${idea.theyGain.toFixed(1)} — ${fair}. Both of you start someone better.`;
}
