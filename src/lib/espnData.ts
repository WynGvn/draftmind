/**
 * ESPN's fantasy projections and ownership, as a second opinion on the board.
 *
 * Why this is here: the model is built from one team's game logs and nothing else, and a
 * board built from a single opinion drifts. ESPN publishes a weekly projection for every
 * remaining week of the season, which summed is a genuine rest-of-season number from a
 * provider with a real projections staff behind it — the market anchor the board has been
 * missing. It also publishes percent-owned, which is the closest thing to a live read on
 * what everyone else thinks a player is worth.
 *
 * What to know before trusting it:
 *
 * ESPN has no documented API, no key and no published terms for third-party use. These
 * endpoints are the ones its own site calls, and they change without notice — the older
 * `fantasy.espn.com/apis/v3` host now redirects to HTML unless you send browser headers,
 * which is why this uses `lm-api-reads`. Everything here is wrapped so that a failure
 * costs a second opinion and nothing else; the board still builds without it. If this app
 * is ever published commercially, this source needs a legal look first, and a licensed
 * consensus feed (FantasyPros' commercial tier) would be the thing to replace it with.
 *
 * Pure module: parsing only, no network, so the build and the tests can both use it.
 */
import type { Player } from './types.ts';

/** ESPN's `statSourceId`: 0 is what happened, 1 is what they think will happen. */
const SOURCE_ACTUAL = 0;
const SOURCE_PROJECTED = 1;
/** ESPN's `statSplitTypeId`: 1 is a single week, 0 is a season total. */
const SPLIT_WEEK = 1;

const POSITION: Record<number, string> = { 1: 'QB', 2: 'RB', 3: 'WR', 4: 'TE', 5: 'K', 16: 'DEF' };

/** ESPN's `proTeamId`, in its own order, mapped to the abbreviations Sleeper uses. */
const PRO_TEAM: Record<number, string> = {
  1: 'ATL', 2: 'BUF', 3: 'CHI', 4: 'CIN', 5: 'CLE', 6: 'DAL', 7: 'DEN', 8: 'DET', 9: 'GB', 10: 'TEN',
  11: 'IND', 12: 'KC', 13: 'LV', 14: 'LAR', 15: 'MIA', 16: 'MIN', 17: 'NE', 18: 'NO', 19: 'NYG',
  20: 'NYJ', 21: 'PHI', 22: 'ARI', 23: 'PIT', 24: 'LAC', 25: 'SF', 26: 'SEA', 27: 'TB', 28: 'WAS',
  29: 'CAR', 30: 'JAX', 33: 'BAL', 34: 'HOU',
};

export interface EspnPlayer {
  espnId: number;
  name: string;
  pos: string | null;
  team: string | null;
  /** Percent of ESPN leagues rostering him, 0-100. */
  owned: number | null;
  /** Their projection for the coming week. */
  week: number | null;
  /** Their projections for every week still to be played, added up. */
  restOfSeason: number | null;
  /** Weeks that rest-of-season number covers, so a stale feed is visible rather than silent. */
  weeksAhead: number;
  /**
   * Their projection for each week still to come, by week number.
   *
   * Kept week by week rather than only as a total, because a total answers one question
   * and the board is asked several. Dak Prescott is on bye in week 14, so his rest-of-
   * season sum is a quarter short of a quarterback with the same weekly rate — true, and
   * beside the point for somebody drafting for the fantasy playoffs in weeks 15 to 17,
   * where he outprojects Patrick Mahomes in every single week.
   */
  byWeek: Record<number, number>;
  /** Weeks in the window with no game: a bye, or a team-mate's season already over. */
  byes: number[];
}

interface RawStat {
  statSourceId?: number;
  statSplitTypeId?: number;
  scoringPeriodId?: number;
  seasonId?: number;
  appliedTotal?: number;
}
interface RawEntry {
  id?: number;
  player?: {
    fullName?: string;
    defaultPositionId?: number;
    proTeamId?: number;
    ownership?: { percentOwned?: number };
    stats?: RawStat[];
  };
}

/**
 * The request body ESPN requires. Without a filter `kona_player_info` returns about fifty
 * players in no guaranteed order, which is the single most common way this endpoint is
 * used wrongly.
 */
export function espnFilter(limit = 1500): string {
  return JSON.stringify({ players: { limit, sortPercOwned: { sortPriority: 1, sortAsc: false } } });
}

export function espnUrl(season: number): string {
  // leaguedefaults/3 is ESPN's PPR scoring, which is the currency everyone quotes.
  return `https://lm-api-reads.fantasy.espn.com/apis/v3/games/ffl/seasons/${season}/segments/0/leaguedefaults/3?view=kona_player_info`;
}

export function parseEspnPlayers(raw: unknown, season: number, fromWeek: number, lastWeek = 18): EspnPlayer[] {
  const entries = (raw as { players?: RawEntry[] })?.players ?? [];
  const out: EspnPlayer[] = [];
  for (const entry of entries) {
    const p = entry.player;
    if (!p?.fullName) continue;
    const stats = p.stats ?? [];
    let rest = 0;
    let weeksAhead = 0;
    let week: number | null = null;
    const byWeek: Record<number, number> = {};
    const byes: number[] = [];
    for (const s of stats) {
      if (s.statSourceId !== SOURCE_PROJECTED || s.statSplitTypeId !== SPLIT_WEEK) continue;
      if (s.seasonId !== season) continue;
      const period = s.scoringPeriodId ?? 0;
      if (period < fromWeek || period > lastWeek) continue;
      const pts = s.appliedTotal ?? 0;
      rest += pts;
      weeksAhead++;
      byWeek[period] = Math.round(pts * 100) / 100;
      if (pts === 0) byes.push(period);
      if (period === fromWeek) week = pts;
    }
    out.push({
      espnId: entry.id ?? 0,
      name: p.fullName,
      pos: POSITION[p.defaultPositionId ?? -1] ?? null,
      team: PRO_TEAM[p.proTeamId ?? -1] ?? null,
      owned: p.ownership?.percentOwned ?? null,
      week,
      restOfSeason: weeksAhead > 0 ? Math.round(rest * 100) / 100 : null,
      weeksAhead,
      byWeek,
      byes: realByes(byes, weeksAhead).sort((a, b) => a - b),
    });
  }
  return out;
}

/** Has ESPN actually scored this week yet? Used to decide where "rest of season" starts. */
/**
 * A zero means two different things and only one of them is a bye.
 *
 * ESPN carries a bye week as a projected zero, which is how a bye is spotted at all. But
 * it also projects zero for every week of a third-string quarterback's season, and
 * labelling Joe Flacco "BYE 14, 15, 16, 17, 18" is both wrong and daft. A bye is a gap in
 * a season that is otherwise being played, so a player whose every week is zero is not on
 * bye — he is simply not playing, which his projection of nothing already says.
 */
function realByes(zeroWeeks: number[], weeksAhead: number): number[] {
  if (weeksAhead === 0) return [];
  // No team has two byes left in the same stretch; more than one usually means a backup.
  if (zeroWeeks.length >= weeksAhead || zeroWeeks.length > 1) return [];
  return zeroWeeks;
}

export function espnScoredWeeks(raw: unknown, season: number): number {
  const entries = (raw as { players?: RawEntry[] })?.players ?? [];
  let latest = 0;
  for (const entry of entries.slice(0, 50)) {
    for (const s of entry.player?.stats ?? []) {
      if (s.statSourceId !== SOURCE_ACTUAL || s.statSplitTypeId !== SPLIT_WEEK || s.seasonId !== season) continue;
      latest = Math.max(latest, s.scoringPeriodId ?? 0);
    }
  }
  return latest;
}

/**
 * Names, stripped to what two sources are likely to agree on. ESPN writes "Marvin
 * Harrison Jr." where Sleeper writes "Marvin Harrison"; punctuation and suffixes are
 * where almost all of the mismatches live.
 */
export function normalizeName(name: string): string {
  return name
    .toLowerCase()
    .normalize('NFD')
    .replace(/[̀-ͯ]/g, '')
    .replace(/\b(jr|sr|ii|iii|iv|v)\b/g, '')
    .replace(/[^a-z ]/g, '')
    .replace(/\s+/g, ' ')
    .trim();
}

/**
 * Matches ESPN's players onto Sleeper ids, keyed by normalised name and position. Team is
 * used only to break a tie, because mid-season moves leave the two sources disagreeing
 * about where a player is for a week or so, and a name-and-position match is already
 * strong enough that dropping it over a stale team would lose more than it saves.
 */
export function matchEspnToSleeper(
  espn: EspnPlayer[],
  players: Record<string, Player>,
): { byId: Record<string, EspnPlayer>; matched: number; unmatched: number } {
  const index = new Map<string, Player[]>();
  for (const p of Object.values(players)) {
    const key = `${normalizeName(p.name)}|${p.pos}`;
    const list = index.get(key) ?? [];
    list.push(p);
    index.set(key, list);
  }
  const byId: Record<string, EspnPlayer> = {};
  let matched = 0;
  let unmatched = 0;
  for (const e of espn) {
    if (!e.pos) {
      unmatched++;
      continue;
    }
    const candidates = index.get(`${normalizeName(e.name)}|${e.pos}`) ?? [];
    const pick =
      candidates.length === 1
        ? candidates[0]
        : candidates.find((c) => c.team && e.team && c.team === e.team) ?? candidates[0];
    if (!pick) {
      unmatched++;
      continue;
    }
    // Two ESPN rows onto one Sleeper id: keep whichever says more.
    const existing = byId[pick.id];
    if (existing && (existing.restOfSeason ?? 0) >= (e.restOfSeason ?? 0)) continue;
    if (!existing) matched++;
    byId[pick.id] = e;
  }
  return { byId, matched, unmatched };
}
