/**
 * Builds the data files the DraftMind website reads. Run by the GitHub workflow every
 * hour (and on every code change):
 *
 *   node --experimental-strip-types scripts/build-data.mts [outDir] [cacheDir]
 *
 * It downloads players, stats, trending players and ADP, reads the news feeds, runs the
 * DraftMind projection model (as the team is now and with everyone healthy, for "Next
 * man up"), and writes small JSON files to outDir (default public/data). Finished weeks
 * of game logs are kept in cacheDir between runs so each run downloads only new weeks.
 *
 * Every source fails soft: a source that is down keeps the app working with less data.
 */
import { mkdir, readFile, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { NEWS_SOURCES } from '../src/lib/newsSources.ts';
import { buildNameIndex, organize, parseFeed, type NewsItem } from '../src/lib/newsParse.ts';
import { projectAll, type GameLog, type PlayerProjection } from '../src/lib/projectionEngine.ts';
import {
  logWeeks, POSITION_QUERY, projectionSeasons, SLEEPER_UNDOCUMENTED, SLEEPER_V1, slimPlayers, slimStats, slimWeek,
  statsSeason, type NflState, type RawPlayer, type RawStatRow, type RawWeekRow, type WeekLogRow,
} from '../src/lib/sleeperData.ts';
import type { Player, StatLine } from '../src/lib/types.ts';

const OUT = process.argv[2] ?? 'public/data';
const CACHE = process.argv[3] ?? '.data-cache';
const SEASON_GAMES = 17;
const UA = { 'user-agent': 'DraftMind data builder (github.com)' };

async function json<T>(url: string): Promise<T> {
  const res = await fetch(url, { headers: UA });
  if (!res.ok) throw new Error(`${res.status} ${url}`);
  return (await res.json()) as T;
}

async function text(url: string, timeoutMs = 15_000): Promise<string> {
  const res = await fetch(url, {
    headers: { ...UA, accept: 'application/rss+xml, application/atom+xml, application/xml, text/xml' },
    signal: AbortSignal.timeout(timeoutMs),
  });
  if (!res.ok) throw new Error(`${res.status} ${url}`);
  return res.text();
}

async function write(name: string, data: unknown) {
  await writeFile(join(OUT, name), JSON.stringify(data));
  console.log(`  wrote ${name}`);
}

async function soft<T>(label: string, fallback: T, fn: () => Promise<T>): Promise<T> {
  try {
    return await fn();
  } catch (err) {
    console.warn(`  ! ${label}: ${err instanceof Error ? err.message : err}`);
    return fallback;
  }
}

const round = (line: StatLine | undefined): StatLine => {
  const out: StatLine = {};
  for (const [k, v] of Object.entries(line ?? {})) if (v) out[k] = Math.round(v * 100) / 100;
  return out;
};

async function seasonRows(kind: 'projections' | 'stats', season: string) {
  const rows = await json<RawStatRow[] | Record<string, RawStatRow>>(
    `${SLEEPER_UNDOCUMENTED}/${kind}/nfl/${season}?season_type=regular&${POSITION_QUERY}`,
  );
  return slimStats(Array.isArray(rows) ? rows : Object.values(rows));
}

/** Weekly game logs, reusing finished weeks saved by earlier runs. */
async function gameLogs(state: NflState): Promise<GameLog[]> {
  await mkdir(CACHE, { recursive: true });
  const logs: GameLog[] = [];
  let fetched = 0;
  for (const job of logWeeks(state)) {
    const file = join(CACHE, `wk-${job.season}-${job.week}.json`);
    let rows: WeekLogRow[] | null = null;
    if (!job.recent) rows = await readFile(file, 'utf8').then((t) => JSON.parse(t) as WeekLogRow[]).catch(() => null);
    if (!rows) {
      rows = await soft(`week ${job.season}-${job.week}`, [] as WeekLogRow[], async () =>
        slimWeek(
          await json<RawWeekRow[] | Record<string, RawWeekRow>>(
            `${SLEEPER_UNDOCUMENTED}/stats/nfl/${job.season}/${job.week}?season_type=regular&${POSITION_QUERY}`,
          ),
        ),
      );
      fetched++;
      if (rows.length) await writeFile(file, JSON.stringify(rows));
    }
    for (const r of rows) logs.push({ playerId: r.id, season: job.season, week: job.week, team: r.team, stats: r.stats });
  }
  console.log(`  game logs: ${logs.length} rows (${fetched} weeks downloaded)`);
  return logs;
}

async function news(players: Record<string, Player>) {
  const status: { id: string; ok: boolean; count: number }[] = [];
  const all: NewsItem[] = [];
  await Promise.all(
    NEWS_SOURCES.map(async (s) => {
      const items = await soft(`news ${s.name}`, [] as NewsItem[], async () => parseFeed(await text(s.url), s.id, s.name));
      status.push({ id: s.id, ok: items.length > 0, count: items.length });
      all.push(...items);
    }),
  );
  // Keep a week of stories; enough for player pages, small enough to load fast.
  const weekAgo = Date.now() - 7 * 24 * 60 * 60 * 1000;
  const items = organize(all, buildNameIndex(players)).filter((i) => !i.publishedAt || i.publishedAt >= weekAgo).slice(0, 600);
  return { items, status: status.sort((a, b) => NEWS_SOURCES.findIndex((x) => x.id === a.id) - NEWS_SOURCES.findIndex((x) => x.id === b.id)) };
}

async function adp(seasons: string[]) {
  for (const season of seasons) {
    const year = Number(season);
    const formats: Record<string, unknown[]> = {};
    for (const f of ['ppr', 'half-ppr', 'standard', '2qb']) {
      formats[f] = await soft(`ADP ${f} ${year}`, [] as unknown[], async () =>
        (await json<{ players?: unknown[] }>(`https://fantasyfootballcalculator.com/api/v1/adp/${f}?teams=12&year=${year}`)).players ?? [],
      );
    }
    if (formats.ppr.length >= 50) return { year, formats };
  }
  return { year: Number(seasons[0]) || 0, formats: {} };
}

function compactModel(model: Map<string, PlayerProjection>, healthy: Map<string, PlayerProjection>) {
  const players: Record<string, unknown> = {};
  for (const [id, p] of model) {
    players[id] = {
      id,
      perGame: round(p.perGame),
      week: round(p.week),
      season: round(p.season),
      availability: p.availability,
      expectedGames: p.expectedGames,
      notes: p.notes,
      healthyWeek: round(healthy.get(id)?.week),
    };
  }
  return players;
}

async function main() {
  await mkdir(OUT, { recursive: true });
  console.log('Building DraftMind data…');

  const state = await json<NflState>(`${SLEEPER_V1}/state/nfl`);
  const players = slimPlayers(await json<Record<string, RawPlayer>>(`${SLEEPER_V1}/players/nfl`));
  console.log(`  ${Object.keys(players).length} players, ${state.season} ${state.season_type} week ${state.week}`);

  const [trendAdd, trendDrop, stats, sleeperProj, adpData, newsData, logs] = await Promise.all([
    soft('trending add', [], () => json(`${SLEEPER_V1}/players/nfl/trending/add?lookback_hours=24&limit=25`)),
    soft('trending drop', [], () => json(`${SLEEPER_V1}/players/nfl/trending/drop?lookback_hours=24&limit=25`)),
    soft('season stats', {}, () => seasonRows('stats', statsSeason(state))),
    soft('sleeper projections', { season: '', lines: {} }, async () => {
      for (const season of projectionSeasons(state)) {
        const lines = await seasonRows('projections', season).catch(() => ({}));
        if (Object.keys(lines).length > 50) return { season, lines };
      }
      return { season: '', lines: {} };
    }),
    adp(projectionSeasons(state)),
    news(players),
    gameLogs(state),
  ]);

  const model = projectAll(players, logs, { seasonGames: SEASON_GAMES });
  const healthyPlayers: Record<string, Player> = {};
  for (const [id, p] of Object.entries(players)) healthyPlayers[id] = p.injury ? { ...p, injury: null } : p;
  const healthy = projectAll(healthyPlayers, logs, { seasonGames: SEASON_GAMES });
  console.log(`  projections for ${model.size} players`);

  await write('state.json', state);
  await write('players.json', players);
  await write('trending.json', { add: trendAdd, drop: trendDrop });
  await write('stats.json', { season: statsSeason(state), lines: stats });
  await write('sleeper-projections.json', sleeperProj);
  await write('adp.json', adpData);
  await write('news.json', newsData);
  await write('model.json', { generatedAt: new Date().toISOString(), players: compactModel(model, healthy) });
  await write('meta.json', { generatedAt: new Date().toISOString(), newsItems: newsData.items.length, modelPlayers: model.size });
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
