/**
 * Builds the data files the Fantasy Scout website reads. Run by the GitHub workflow every
 * hour (and on every code change):
 *
 *   node --experimental-strip-types scripts/build-data.mts [outDir] [cacheDir]
 *
 * It downloads players, stats, trending players and ADP, reads the news feeds, runs the
 * Fantasy Scout projection model (as the team is now and with everyone healthy, for "Next
 * man up"), and writes small JSON files to outDir (default public/data). Finished weeks
 * of game logs are kept in cacheDir between runs so each run downloads only new weeks.
 *
 * Every source fails soft: a source that is down keeps the app working with less data.
 */
import { mkdir, readFile, writeFile } from 'node:fs/promises';
import { gunzipSync, gzipSync } from 'node:zlib';
import { join } from 'node:path';
import { NEWS_SOURCES } from '../src/lib/newsSources.ts';
import { buildNameIndex, organize, parseFeed, type NewsItem } from '../src/lib/newsParse.ts';
import { projectAll, type GameLog, type PlayerProjection } from '../src/lib/projectionEngine.ts';
import { buildPlayerNotes } from '../src/lib/playerNotes.ts';
import { espnFilter, espnScoredWeeks, espnUrl, matchEspnToSleeper, parseEspnPlayers } from '../src/lib/espnData.ts';
import {
  logWeeks, POSITION_QUERY, projectionSeasons, SLEEPER_UNDOCUMENTED, SLEEPER_V1, slimPlayers, slimStats, slimWeek, sumWeeklyProjections,
  statsSeason, type NflState, type RawPlayer, type RawStatRow, type RawWeekRow, type WeekLogRow,
} from '../src/lib/sleeperData.ts';
import type { Player, StatLine } from '../src/lib/types.ts';
import { applyStatus, statusFromNews } from '../src/lib/newsStatus.ts';
import {
  aggregateCoverage, buildMatchups, defenseVsPosition, opponentMap, parseCsv, parseGames, type Defender,
} from '../src/lib/matchups.ts';
import { updateAccuracy } from './accuracyStore.mts';
import { updateChanges } from './changeStore.mts';

const OUT = process.argv[2] ?? 'public/data';
/** Last week of the NFL regular season. */
const LAST_WEEK = 18;
const CACHE = process.argv[3] ?? '.data-cache';
const SEASON_GAMES = 17;
const UA = { 'user-agent': 'Fantasy Scout data builder (github.com)' };

async function json<T>(url: string): Promise<T> {
  const res = await fetch(url, { headers: UA });
  if (!res.ok) throw new Error(`${res.status} ${url}`);
  return (await res.json()) as T;
}

async function text(url: string, timeoutMs = 15_000): Promise<string> {
  const res = await fetch(url, {
    headers: { ...UA, accept: '*/*' },
    signal: AbortSignal.timeout(timeoutMs),
  });
  if (!res.ok) throw new Error(`${res.status} ${url}`);
  return res.text();
}

async function download(url: string): Promise<string> {
  const res = await fetch(url, { headers: UA, signal: AbortSignal.timeout(60_000) });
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
  const status: { id: string; ok: boolean; count: number; error?: string }[] = [];
  const all: NewsItem[] = [];
  await Promise.all(
    NEWS_SOURCES.map(async (s) => {
      // Record why a source failed (HTTP status, timeout), so a missing source can be diagnosed.
      let error: string | undefined;
      const items = await text(s.url)
        .then((body) => {
          const parsed = parseFeed(body, s.id, s.name);
          // A feed that answers but holds no articles: note what came back instead.
          if (parsed.length === 0) error = `no articles; got ${body.length} bytes: ${body.slice(0, 90).replace(/\s+/g, ' ')}`;
          return parsed;
        })
        .catch((err: unknown) => {
          error = err instanceof Error ? err.message.slice(0, 120) : String(err);
          console.warn(`  ! news ${s.name}: ${error}`);
          return [] as NewsItem[];
        });
      if (!error && items.length === 0) error = 'feed had no articles';
      status.push({ id: s.id, ok: items.length > 0, count: items.length, ...(error ? { error } : {}) });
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

interface RawSleeperPlayer extends RawPlayer {
  depth_chart_position?: string | null;
}

/**
 * Start/Sit matchups for the current week: schedule and Vegas lines (nflverse), coverage
 * allowed by each defender (Pro Football Reference via nflverse), defense vs position
 * (from the game logs) and depth-chart alignment (Sleeper).
 */
async function matchups(state: NflState, raw: Record<string, RawSleeperPlayer>, players: Record<string, Player>, logs: GameLog[]) {
  const season = Number(state.season);
  const inSeason = state.season_type === 'regular';
  if (!inSeason) return { available: false, reason: 'Start/Sit returns when the regular season starts.', season, week: state.week, players: {} };

  const gamesCsv = await soft('schedule', '', () =>
    download('https://raw.githubusercontent.com/nflverse/nfldata/master/data/games.csv').catch(() =>
      download('https://github.com/nflverse/nflverse-data/releases/download/schedules/games.csv'),
    ),
  );
  const games = parseGames(parseCsv(gamesCsv), [season, season - 1]);

  const coverageRows: Record<string, string>[] = [];
  for (const yr of [season, season - 1]) {
    const csv = await soft(`coverage ${yr}`, '', () =>
      download(`https://github.com/nflverse/nflverse-data/releases/download/pfr_advstats/advstats_week_def_${yr}.csv`),
    );
    coverageRows.push(...parseCsv(csv));
  }
  if (!coverageRows.length) {
    const csv = await soft('coverage (season file)', '', () =>
      download('https://github.com/nflverse/nflverse-data/releases/download/pfr_advstats/advstats_season_def.csv'),
    );
    coverageRows.push(...parseCsv(csv).filter((r) => Number(r.season) >= season - 1));
  }
  const coverage = aggregateCoverage(coverageRows, season);

  const defenders: Defender[] = Object.entries(raw)
    .filter(([, p]) => p.team && ['CB', 'S', 'DB'].includes(p.position ?? ''))
    .map(([id, p]) => ({
      id,
      name: p.full_name ?? `${p.first_name ?? ''} ${p.last_name ?? ''}`.trim(),
      team: p.team!,
      pos: p.position!,
      spot: p.depth_chart_position ?? null,
      depth: p.depth_chart_order ?? null,
      injury: p.injury_status ?? null,
    }));
  const spots: Record<string, string | null> = {};
  for (const id of Object.keys(players)) spots[id] = raw[id]?.depth_chart_position ?? null;

  const dvpSeason = logs.some((l) => l.season === season && l.week >= 3) ? season : season - 1;
  const dvp = defenseVsPosition(logs, players, opponentMap(games), dvpSeason);
  const result = buildMatchups({ players, spots, defenders, coverage, dvp, games, week: state.week, season });
  console.log(`  matchups: ${Object.keys(result).length} players, ${coverage.size} defenders with coverage, ${games.length} games`);
  return { available: Object.keys(result).length > 0, season, week: state.week, players: result };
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

/**
 * Fetch a big file no more often than it changes.
 *
 * Sleeper's player directory is 14.6 MB of JSON, which is why their documentation asks
 * that it not be pulled more than once a day. Taking that literally cost something
 * though: the file carries every player's injury designation, and a build that only
 * refreshes it at dawn is showing Saturday's "Questionable" on Sunday afternoon. For a
 * fantasy app that is the single worst field to be stale on, and the What Changed feed
 * reads the same field, so it would have missed rulings too.
 *
 * The way out is that the thing Sleeper is protecting is bandwidth, not freshness —
 * and they serve an ETag and a ten-minute cache-control on that endpoint, so asking
 * "has it changed?" costs a few hundred bytes instead of fourteen megabytes. This
 * revalidates roughly hourly and only pulls the body when the answer is yes.
 *
 * If their server turns out to ignore conditional requests and sends the whole file
 * every time, that is the situation their guidance describes, so this notices and backs
 * off to once a day by itself rather than quietly hammering a free API.
 */
async function cachedBig<T>(key: string, url: string, minIntervalMs = 55 * 60_000): Promise<T> {
  const file = join(CACHE, `big-${key}.json.gz`);
  const metaFile = join(CACHE, `big-${key}.meta.json`);
  type Meta = { at: number; etag: string | null; ignoredConditional: number };
  let meta: Meta | null = null;
  let cached: T | null = null;
  try {
    meta = JSON.parse(await readFile(metaFile, 'utf8')) as Meta;
    cached = JSON.parse(gunzipSync(await readFile(file)).toString('utf8')) as T;
  } catch {
    meta = null;
    cached = null;
  }

  // Three strikes of the server ignoring our ETag and we fall back to their stated rule.
  const interval = meta && meta.ignoredConditional >= 3 ? 23 * 3_600_000 : minIntervalMs;
  if (cached && meta && Date.now() - meta.at < interval) {
    // Say so. A step that silently does nothing is indistinguishable from a step that
    // silently fails, which is how a fortnight of empty photo credits went unnoticed.
    console.log(`  ${key}: reusing the copy from ${Math.round((Date.now() - meta.at) / 60_000)} min ago`);
    return cached;
  }

  const headers: Record<string, string> = { ...UA };
  if (meta?.etag && cached) headers['if-none-match'] = meta.etag;

  try {
    const res = await fetch(url, { headers, signal: AbortSignal.timeout(90_000) });
    if (res.status === 304 && cached) {
      await writeFile(
        metaFile,
        JSON.stringify({ at: Date.now(), etag: meta?.etag ?? null, ignoredConditional: meta?.ignoredConditional ?? 0 } satisfies Meta),
      );
      console.log(`  ${key}: unchanged (304), nothing downloaded`);
      return cached;
    }
    if (!res.ok) throw new Error(`HTTP ${res.status}`);
    const etag = res.headers.get('etag');
    const data = (await res.json()) as T;
    // Same ETag on a 200 means the conditional request was disregarded.
    const ignored = meta?.etag && etag === meta.etag ? (meta.ignoredConditional ?? 0) + 1 : 0;
    await mkdir(CACHE, { recursive: true });
    await writeFile(file, gzipSync(Buffer.from(JSON.stringify(data), 'utf8')));
    await writeFile(metaFile, JSON.stringify({ at: Date.now(), etag, ignoredConditional: ignored } satisfies Meta));
    console.log(`  ${key}: downloaded${ignored ? ` (conditional ignored ${ignored}x)` : ''}`);
    if (ignored === 3) console.warn(`  ! ${key}: server ignores If-None-Match — backing off to once a day`);
    return data;
  } catch (err) {
    if (cached) {
      console.warn(`  ! ${key} refresh failed, using the copy on hand: ${err instanceof Error ? err.message : err}`);
      return cached;
    }
    throw err;
  }
}

async function main() {
  await mkdir(OUT, { recursive: true });
  console.log('Building Fantasy Scout data…');

  const state = await json<NflState>(`${SLEEPER_V1}/state/nfl`);
  // Sleeper's own documentation asks that this one — a several-megabyte dump of every
  // player in the league — be fetched at most once a day. This build runs hourly, so it
  // keeps yesterday's copy and only asks again when it is a day old. Player biography
  // changes slowly; the things that move hourly (stats, news, injuries) come from
  // elsewhere and are still fetched every run.
  const rawPlayers = await cachedBig<Record<string, RawSleeperPlayer>>(
    'sleeper-players-nfl',
    `${SLEEPER_V1}/players/nfl`,
  );
  const listedPlayers = slimPlayers(rawPlayers);
  console.log(`  ${Object.keys(listedPlayers).length} players, ${state.season} ${state.season_type} week ${state.week}`);

  // News first: game-day headlines can update injury designations before Sleeper does.
  const newsData = await news(listedPlayers);
  const listedAt: Record<string, number | undefined> = {};
  for (const [id, p] of Object.entries(rawPlayers)) listedAt[id] = p.news_updated ?? undefined;
  const updates = statusFromNews(listedPlayers, newsData.items, listedAt);
  const players = applyStatus(listedPlayers, updates);
  console.log(`  news status updates: ${[...updates.values()].map((u) => `${u.playing ? 'playing' : 'out'}: ${u.text}`).join(' | ') || 'none'}`);

  const [trendAdd, trendDrop, stats, sleeperProj, adpData, logs] = await Promise.all([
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
    gameLogs(state),
  ]);

  // Project the games that are actually left. A full-season projection in week 13
  // ranks players as if the season restarted, which is not what anyone is deciding.
  const horizonGames =
    state.season_type === 'post' ? 1
    // Week 14 of an 18-week season has five games left, not four: this week counts.
    : state.season_type === 'regular' ? Math.max(1, LAST_WEEK + 1 - Number(state.week ?? 1))
    : SEASON_GAMES;
  console.log(`  projecting ${horizonGames} games (week ${state.week}, ${state.season_type})`);
  const model = projectAll(players, logs, { seasonGames: horizonGames });
  const healthyPlayers: Record<string, Player> = {};
  for (const [id, p] of Object.entries(players)) healthyPlayers[id] = p.injury ? { ...p, injury: null } : p;
  const healthy = projectAll(healthyPlayers, logs, { seasonGames: horizonGames });
  console.log(`  projections for ${model.size} players`);
  const matchupData = await soft(
    'matchups',
    // The same shape a real result has, so a failed fetch publishes an honest empty
    // week rather than a file the app has to special-case.
    { available: false, reason: 'not built', season: Number(state.season), week: Number(state.week ?? 0), players: {} },
    () => matchups(state, rawPlayers, players, logs),
  );

  await write('state.json', state);
  await write('players.json', players);
  await write('trending.json', { add: trendAdd, drop: trendDrop });
  await write('stats.json', { season: statsSeason(state), lines: stats });
  await write('sleeper-projections.json', sleeperProj);
  await write('adp.json', adpData);
  await write('news.json', newsData);
  await write('matchups.json', { generatedAt: new Date().toISOString(), ...matchupData });
  await write('model.json', { generatedAt: new Date().toISOString(), players: compactModel(model, healthy) });

  // A plain-language read and a week-by-week PPR line for every player on the board,
  // written from his own game logs rather than from a news feed that only covers the
  // famous. Game weeks are [week, points] pairs so the file stays small enough to ship.
  const season = Number(statsSeason(state));
  const { notes: playerNotes, season: seasonLogs } = buildPlayerNotes(players, logs, season);
  const noteFile: Record<string, { notes: string[]; games: [number, number][]; total: number }> = {};
  for (const [id, log] of Object.entries(seasonLogs)) {
    const notes = playerNotes[id] ?? [];
    if (!notes.length && !log.weeks.length) continue;
    noteFile[id] = {
      notes,
      games: log.weeks.map((g) => [g.week, Math.round(g.pts * 10) / 10] as [number, number]),
      total: Math.round(log.total * 10) / 10,
    };
  }
  const withNotes = Object.values(noteFile).filter((p) => p.notes.length).length;
  console.log(`  notes for ${withNotes} players, game logs for ${Object.values(noteFile).filter((p) => p.games.length).length}`);
  await write('notes-player.json', { season, weeks: Number(state.week ?? 0), players: noteFile });

  // ESPN's own projections, as a second opinion. Undocumented and unlicensed, so it is
  // wrapped: if it fails the board still builds, one opinion lighter.
  const espnData = await soft('espn projections', null, async () => {
    const res = await fetch(espnUrl(season), {
      headers: {
        'X-Fantasy-Filter': espnFilter(1500),
        accept: 'application/json',
        'user-agent': 'Mozilla/5.0 (compatible; FantasyScout/1.0)',
      },
    });
    if (!res.ok) throw new Error(`ESPN ${res.status}`);
    const raw = await res.json();
    const scored = espnScoredWeeks(raw, season);
    const fromWeek = scored + 1;
    const parsed = parseEspnPlayers(raw, season, fromWeek);
    const { byId, matched, unmatched } = matchEspnToSleeper(parsed, players);
    console.log(`  espn: ${parsed.length} players, ${matched} matched, ${unmatched} unmatched, ROS from week ${fromWeek}`);
    const lines: Record<string, { ros: number | null; week: number | null; owned: number | null; byWeek: Record<number, number>; byes: number[] }> = {};
    for (const [id, e] of Object.entries(byId)) {
      lines[id] = { ros: e.restOfSeason, week: e.week, owned: e.owned, byWeek: e.byWeek, byes: e.byes };
    }
    const onBye = Object.values(lines).filter((l) => l.byes.length).length;
    console.log(`  espn: ${onBye} players with a bye or no game in the window`);
    return { season, fromWeek, weeksAhead: Math.max(0, LAST_WEEK + 1 - fromWeek), matched, lines };
  });
  if (espnData) await write('espn.json', { generatedAt: new Date().toISOString(), ...espnData });

  // Sleeper's weekly projections for the weeks still to be played. Its season-level
  // projection is a preseason number that is never revised, so the share of it that is
  // left is not a rest-of-season figure at all; these are.
  const sleeperRos = await soft('sleeper rest-of-season', null, async () => {
    if (state.season_type !== 'regular' && state.season_type !== 'post') return null;
    const first = Number(state.week ?? 1);
    const weeks: number[] = [];
    for (let w = first; w <= LAST_WEEK; w++) weeks.push(w);
    const pages = await Promise.all(
      weeks.map((w) =>
        json<RawWeekRow[] | Record<string, RawWeekRow>>(
          `${SLEEPER_UNDOCUMENTED}/projections/nfl/${state.season}/${w}?season_type=regular&${POSITION_QUERY}`,
        ).catch(() => [] as RawWeekRow[]),
      ),
    );
    const lines = sumWeeklyProjections(pages);
    // Per week as well as summed, so the board can be asked about the fantasy playoffs
    // rather than only about every week that is left.
    const byWeek: Record<string, Record<number, number>> = {};
    pages.forEach((page, i) => {
      const week = weeks[i];
      const rows = Array.isArray(page) ? page : Object.values(page ?? {});
      for (const row of rows) {
        if (!row.player_id || !row.stats) continue;
        const pts = row.stats.pts_ppr;
        if (typeof pts !== 'number') continue;
        (byWeek[row.player_id] ??= {})[week] = Math.round(pts * 100) / 100;
      }
    });
    console.log(`  sleeper rest-of-season: weeks ${first}-${LAST_WEEK}, ${Object.keys(lines).length} players`);
    return { season: String(state.season), fromWeek: first, weeks: weeks.length, lines, byWeek };
  });
  if (sleeperRos) await write('sleeper-ros.json', { generatedAt: new Date().toISOString(), ...sleeperRos });

  // What has moved since the last build: a ruling, or a projection that shifted enough
  // to change a lineup. The feed is the thing a manager opens the app for mid-week.
  await soft('changes', undefined, () =>
    updateChanges({
      season,
      week: Number(state.week ?? 0),
      current: Object.fromEntries(
        [...model].map(([id, proj]) => [
          id,
          {
            pts: Math.round(((proj.week as unknown as Record<string, number | undefined>).pts_ppr ?? 0) * 10) / 10,
            status: players[id]?.injury ?? null,
          },
        ]),
      ),
      cacheDir: CACHE,
      outDir: OUT,
    }),
  );

  // How wrong last week's projections were — ours, ESPN's and Sleeper's, measured
  // against what the players actually scored. Nobody has to enter anything: the build
  // keeps a snapshot of every source's numbers from before kickoff and grades it after.
  await soft('accuracy', undefined, () =>
    updateAccuracy({
      season,
      week: Number(state.week ?? 0),
      seasonType: state.season_type,
      model,
      espnLines: espnData?.lines ?? null,
      sleeperByWeek: sleeperRos?.byWeek ?? null,
      positions: Object.fromEntries(Object.entries(players).map(([id, p]) => [id, p.pos])),
      logs,
      cacheDir: CACHE,
      outDir: OUT,
      liveSite: process.env.LIVE_SITE,
    }),
  );

  await write('meta.json', {
    generatedAt: new Date().toISOString(),
    newsItems: newsData.items.length,
    modelPlayers: model.size,
    statusUpdates: updates.size,
    playerNotes: withNotes,
  });
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
