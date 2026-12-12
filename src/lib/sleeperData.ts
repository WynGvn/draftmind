/**
 * Sleeper data shapes and the pure transforms shared by the app and the hourly data
 * pipeline (scripts/build-data.mts). No app dependencies.
 */
import { POSITIONS, type Player, type Position, type StatLine } from './types.ts';

export const SLEEPER_V1 = 'https://api.sleeper.app/v1';
export const SLEEPER_UNDOCUMENTED = 'https://api.sleeper.app';

export interface NflState {
  season: string;
  season_type: string;
  week: number;
  previous_season: string;
  league_season: string;
}

export interface TrendingEntry {
  player_id: string;
  count: number;
}

export interface SeasonData {
  season: string;
  lines: Record<string, StatLine>;
}

export interface RawPlayer {
  player_id?: string;
  first_name?: string;
  last_name?: string;
  full_name?: string;
  position?: string;
  fantasy_positions?: string[] | null;
  team?: string | null;
  age?: number | null;
  years_exp?: number | null;
  injury_status?: string | null;
  /** When Sleeper last changed this player's news/injury info (ms). */
  news_updated?: number | null;
  injury_body_part?: string | null;
  injury_notes?: string | null;
  search_rank?: number | null;
  depth_chart_order?: number | null;
  active?: boolean;
}

/**
 * Whether a player with no NFL team should be kept.
 *
 * In season, a teamless player is a free agent nobody is starting, and keeping him only
 * lengthens the list. Between the Super Bowl and the draft he may instead be an incoming
 * rookie who has not been assigned to anyone yet, and leaving the whole class out means
 * an offseason draft board with no rookies in it at all.
 */
export interface SlimOptions {
  /** True in the offseason, when a teamless rookie is a prospect rather than a castoff. */
  keepUnsignedRookies?: boolean;
}

/** An incoming rookie: no NFL team yet, and no NFL seasons behind him. */
export function isUnsignedRookie(p: { team: string | null; exp: number | null }): boolean {
  return !p.team && (p.exp ?? 0) === 0;
}

export function slimPlayer(id: string, p: RawPlayer, opts: SlimOptions = {}): Player | null {
  const pos = p.position as Position | undefined;
  if (!pos || !POSITIONS.includes(pos)) return null;
  const prospect = opts.keepUnsignedRookies && !p.team && (p.years_exp ?? 0) === 0;
  if (pos !== 'DEF' && ((!p.team && !prospect) || p.active === false)) return null;
  const name =
    pos === 'DEF'
      ? `${p.first_name ?? id} ${p.last_name ?? 'D/ST'}`.trim()
      : p.full_name ?? `${p.first_name ?? ''} ${p.last_name ?? ''}`.trim();
  const injuryParts = [p.injury_body_part, p.injury_notes].filter(Boolean);
  return {
    id,
    name,
    pos,
    team: pos === 'DEF' ? id : p.team ?? null,
    age: p.age ?? null,
    exp: p.years_exp ?? null,
    injury: p.injury_status ?? null,
    injuryNotes: injuryParts.length ? injuryParts.join(' – ') : null,
    rank: p.search_rank ?? 9_999_999,
    depth: p.depth_chart_order ?? null,
  };
}

export function slimPlayers(raw: Record<string, RawPlayer>, opts: SlimOptions = {}): Record<string, Player> {
  const out: Record<string, Player> = {};
  for (const [id, p] of Object.entries(raw)) {
    const slim = slimPlayer(id, p, opts);
    if (slim) out[id] = slim;
  }
  return out;
}

export interface RawStatRow {
  player_id?: string;
  stats?: Record<string, unknown>;
}

export const POSITION_QUERY = POSITIONS.map((p) => `position[]=${p}`).join('&');

export function slimStats(rows: RawStatRow[]): Record<string, StatLine> {
  const out: Record<string, StatLine> = {};
  for (const row of rows) {
    if (!row.player_id || !row.stats) continue;
    const line: StatLine = {};
    for (const [k, v] of Object.entries(row.stats)) {
      if (typeof v === 'number' && v !== 0) line[k] = v;
    }
    if (Object.keys(line).length) out[row.player_id] = line;
  }
  return out;
}

/** Stats the projection model and common scoring settings use; the rest is dropped to save space. */
export const LOG_KEEP =
  /^(gp|gs|off_snp|tm_off_snp|pass_(att|cmp|yd|td|int|2pt)|rush_(att|yd|td|2pt)|rec|rec_(tgt|yd|td|2pt)|fum_lost|fg.*|xp.*|pts_(ppr|half_ppr|std)|pts_allow.*|yds_allow.*|def_.*|sack|int|fum_rec|safe|ff|blk_kick|st_td)$/;

export interface RawWeekRow extends RawStatRow {
  team?: string | null;
}

export interface WeekLogRow {
  id: string;
  team: string | null;
  stats: StatLine;
}

export function slimWeek(raw: RawWeekRow[] | Record<string, RawWeekRow>): WeekLogRow[] {
  const rows = Array.isArray(raw) ? raw : Object.values(raw);
  const out: WeekLogRow[] = [];
  for (const row of rows) {
    if (!row.player_id || !row.stats) continue;
    const stats: StatLine = {};
    for (const [k, v] of Object.entries(row.stats)) {
      if (typeof v === 'number' && v !== 0 && LOG_KEEP.test(k)) stats[k] = v;
    }
    if (Object.keys(stats).length) out.push({ id: row.player_id, team: row.team ?? null, stats });
  }
  return out;
}

/** Seasons to try for draft projections: the one leagues are forming for first. */
export function projectionSeasons(state: NflState): string[] {
  return [...new Set([state.league_season, state.season, state.previous_season].filter(Boolean))];
}

export function statsSeason(state: NflState): string {
  return state.season_type === 'pre' || state.season_type === 'off' ? state.previous_season : state.season;
}

/**
 * Weeks of game logs the projection model uses: last season plus every finished week of
 * this one. `recent` marks the latest weeks, which can still get stat corrections.
 */
export function logWeeks(state: NflState): { season: number; week: number; recent: boolean }[] {
  const current = Number(state.season);
  const inSeason = state.season_type === 'regular' || state.season_type === 'post';
  const lastFinished = state.season_type === 'post' ? 18 : inSeason ? Math.max(0, state.week - 1) : 0;
  const previous = Number(state.previous_season) || current - 1;
  const jobs: { season: number; week: number; recent: boolean }[] = [];
  for (let w = 1; w <= 18; w++) jobs.push({ season: previous, week: w, recent: false });
  for (let w = 1; w <= lastFinished; w++) jobs.push({ season: current, week: w, recent: w >= lastFinished - 1 });
  // Offseason: "previous" may still be the season before the one that just ended.
  if (!inSeason && state.season_type !== 'pre') {
    for (let w = 1; w <= 18; w++) jobs.push({ season: current, week: w, recent: true });
  }
  return jobs;
}

/**
 * Sleeper's weekly projections for the weeks still to be played, added together.
 *
 * Sleeper publishes two different things and they are easy to confuse. The season-level
 * projection is made in the preseason and is not revised: in week 14 it still had Matthew
 * Golden down for 170 PPR points over the year, by which point he had already scored 206.
 * Taking the remaining share of a number like that is not a rest-of-season projection, it
 * is a record of what somebody expected in August — the same mistake as drafting off
 * preseason ADP in December, which this app already stopped doing.
 *
 * The weekly endpoint is revised every week. Summed across the weeks that are left it is
 * a current projection, and it can be compared with ESPN's like for like.
 */
export function sumWeeklyProjections(weeks: (RawWeekRow[] | Record<string, RawWeekRow>)[]): Record<string, StatLine> {
  const out: Record<string, StatLine> = {};
  for (const raw of weeks) {
    const rows = Array.isArray(raw) ? raw : Object.values(raw ?? {});
    for (const row of rows) {
      if (!row.player_id || !row.stats) continue;
      const line = out[row.player_id] ?? (out[row.player_id] = {});
      for (const [k, v] of Object.entries(row.stats)) {
        if (typeof v === 'number' && LOG_KEEP.test(k)) line[k] = (line[k] ?? 0) + v;
      }
    }
  }
  for (const line of Object.values(out)) {
    for (const k of Object.keys(line)) line[k] = Math.round(line[k] * 100) / 100;
  }
  return out;
}
