import { cached } from './cache';
import {
  logWeeks, POSITION_QUERY, projectionSeasons, SLEEPER_UNDOCUMENTED, SLEEPER_V1, slimPlayers, slimStats, slimWeek,
  statsSeason, type NflState, type RawPlayer, type RawStatRow, type RawWeekRow, type SeasonData, type TrendingEntry,
  type WeekLogRow,
} from './sleeperData';
import { STATIC_WEB, staticJson } from './staticData';
import type { Player, StatLine } from './types';

export type { NflState, SeasonData, TrendingEntry, WeekLogRow };

/**
 * Sleeper's API is free for non-commercial use only; a commercial release needs a
 * license from Sleeper. Projections and stats come from Sleeper's undocumented
 * endpoints, so every call here fails soft and the app falls back to ranks.
 * On the website these come from the prepared data files instead (staticData.ts).
 */
const DAY = 24 * 60 * 60 * 1000;
const HOUR = 60 * 60 * 1000;

async function getJson<T>(url: string): Promise<T> {
  const res = await fetch(url);
  if (res.status === 429) throw new Error('Sleeper is rate limiting requests. Try again in a minute.');
  if (!res.ok) throw new Error(`Request failed (${res.status})`);
  return (await res.json()) as T;
}

export function getNflState(force = false): Promise<NflState> {
  if (STATIC_WEB) return staticJson<NflState>('state.json');
  return cached('nfl-state', 6 * HOUR, () => getJson<NflState>(`${SLEEPER_V1}/state/nfl`), force);
}

/** All fantasy-relevant NFL players. Sleeper asks apps to fetch this at most once a day. */
export function getPlayers(force = false): Promise<Record<string, Player>> {
  if (STATIC_WEB) return staticJson<Record<string, Player>>('players.json');
  return cached(
    'players-v1',
    DAY,
    async () => slimPlayers(await getJson<Record<string, RawPlayer>>(`${SLEEPER_V1}/players/nfl`)),
    force,
  );
}

export async function getTrending(type: 'add' | 'drop', force = false): Promise<TrendingEntry[]> {
  if (STATIC_WEB) return (await staticJson<{ add: TrendingEntry[]; drop: TrendingEntry[] }>('trending.json'))[type] ?? [];
  return cached(
    `trending-${type}`,
    HOUR,
    () => getJson<TrendingEntry[]>(`${SLEEPER_V1}/players/nfl/trending/${type}?lookback_hours=24&limit=25`),
    force,
  );
}

async function loadSeasonRows(kind: 'projections' | 'stats', season: string): Promise<Record<string, StatLine>> {
  const rows = await getJson<RawStatRow[] | Record<string, RawStatRow>>(
    `${SLEEPER_UNDOCUMENTED}/${kind}/nfl/${season}?season_type=regular&${POSITION_QUERY}`,
  );
  return slimStats(Array.isArray(rows) ? rows : Object.values(rows));
}

/**
 * Season-long projections for drafting. Tries the season leagues are being created
 * for first, so next year's projections take over as soon as Sleeper publishes them.
 */
export function getProjections(state: NflState, force = false): Promise<SeasonData> {
  if (STATIC_WEB) return staticJson<SeasonData>('sleeper-projections.json');
  const seasons = projectionSeasons(state);
  return cached(
    `projections-${seasons.join('-')}`,
    12 * HOUR,
    async () => {
      for (const season of seasons) {
        const lines = await loadSeasonRows('projections', season).catch(() => ({}));
        if (Object.keys(lines).length > 50) return { season, lines };
      }
      return { season: seasons[0] ?? '', lines: {} };
    },
    force,
  );
}

/** Season-to-date stats for the current (or most recent) season. */
export function getSeasonStats(state: NflState, force = false): Promise<SeasonData> {
  if (STATIC_WEB) return staticJson<SeasonData>('stats.json');
  const season = statsSeason(state);
  return cached(
    `stats-${season}`,
    6 * HOUR,
    async () => ({ season, lines: await loadSeasonRows('stats', season).catch(() => ({})) }),
    force,
  );
}

export async function loadWeek(season: number, week: number): Promise<WeekLogRow[]> {
  return slimWeek(
    await getJson<RawWeekRow[] | Record<string, RawWeekRow>>(
      `${SLEEPER_UNDOCUMENTED}/stats/nfl/${season}/${week}?season_type=regular&${POSITION_QUERY}`,
    ),
  );
}

export interface LoadedLogs {
  logs: { playerId: string; season: number; week: number; team: string | null; stats: StatLine }[];
  weeksLoaded: number;
  weeksTried: number;
}

/**
 * Last season plus every finished week of this season. Finished weeks never change
 * (apart from stat corrections in the latest one), so they are cached for good and
 * only new weeks are downloaded on later launches. The website skips this: its
 * projections are computed by the hourly data workflow.
 */
export async function getGameLogs(
  state: NflState,
  onProgress?: (done: number, total: number) => void,
  force = false,
): Promise<LoadedLogs> {
  if (STATIC_WEB) return { logs: [], weeksLoaded: 0, weeksTried: 0 };
  const jobs = logWeeks(state);
  const logs: LoadedLogs['logs'] = [];
  let done = 0;
  let loaded = 0;
  const queue = [...jobs];
  const worker = async () => {
    while (queue.length) {
      const job = queue.shift()!;
      const rows = await cached(`wk-${job.season}-${job.week}`, job.recent ? 12 * HOUR : Infinity, () => loadWeek(job.season, job.week), force).catch(
        () => [] as WeekLogRow[],
      );
      if (rows.length) loaded++;
      for (const r of rows) logs.push({ playerId: r.id, season: job.season, week: job.week, team: r.team, stats: r.stats });
      onProgress?.(++done, jobs.length);
    }
  };
  await Promise.all([worker(), worker(), worker(), worker()]);
  return { logs, weeksLoaded: loaded, weeksTried: jobs.length };
}

// ---------- Users & leagues (always live) ----------

export interface SleeperUser {
  user_id: string;
  username: string;
  display_name: string;
}

export interface SleeperLeague {
  league_id: string;
  name: string;
  season: string;
  total_rosters: number;
  roster_positions: string[];
  scoring_settings: Record<string, number>;
  status: string;
}

export async function findUser(username: string): Promise<SleeperUser> {
  const user = await getJson<SleeperUser | null>(`${SLEEPER_V1}/user/${encodeURIComponent(username.trim())}`);
  if (!user || !user.user_id) throw new Error('No Sleeper user with that username.');
  return user;
}

export function getUserLeagues(userId: string, season: string): Promise<SleeperLeague[]> {
  return getJson<SleeperLeague[]>(`${SLEEPER_V1}/user/${userId}/leagues/nfl/${season}`).then((l) => l ?? []);
}
