/**
 * Data for every league outside the NFL: players, season statistics and news, from
 * ESPN's public endpoints.
 *
 * One provider covers soccer, basketball, hockey and baseball because ESPN publishes
 * the same shapes for all of them. Players come from two places, merged:
 *
 * - The per-athlete statistics feed, which lists everyone who has played, with position,
 *   team, age and photo, hundreds or thousands at a time. This is the main source, and
 *   the only workable one for college leagues with hundreds of teams.
 * - Club rosters, which are the only place injuries and availability come from. Fetched
 *   one club at a time, so they are only worth crawling for leagues of a sensible size.
 *
 * Soccer is the exception: its statistics feed carries no athletes, so there the squad
 * lists are the player source and the league's leaders feed supplies the statistics.
 *
 * These endpoints are public but undocumented, so every call fails soft: a league with
 * no statistics still shows players and news, and the app says which part is missing.
 * A commercial release needs a licensed feed; see the README.
 */
import { cached } from './cache';
import { mergePlayers, playerFromRoster, playerFromStats, statLineFrom, type RosterAthlete, type StatsAthlete } from './espnParse';
import type { NewsItem } from './newsParse';
import { statKey, type LeagueDef } from './sports';
import type { Player, StatLine } from './types';

const SITE = 'https://site.api.espn.com/apis/site/v2/sports';
const COMMON = 'https://site.web.api.espn.com/apis/common/v3/sports';
const HOUR = 60 * 60 * 1000;

/** Athletes per request. ESPN accepts 200 and ignores anything larger. */
const PAGE_SIZE = 200;
/** At most 2,000 players from the statistics feed, which covers every league's pool. */
const MAX_PAGES = 10;
/** Crawl club rosters only for leagues of this size; college leagues have hundreds. */
const ROSTER_TEAM_CAP = 40;

async function getJson<T>(url: string): Promise<T> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 15_000);
  try {
    const res = await fetch(url, { signal: controller.signal, headers: { accept: 'application/json' } });
    if (res.status === 429) throw new Error('ESPN is rate limiting requests. Try again in a minute.');
    if (!res.ok) throw new Error(`Request failed (${res.status})`);
    return (await res.json()) as T;
  } finally {
    clearTimeout(timer);
  }
}

function path(league: LeagueDef): string {
  return `${league.espn[0]}/${league.espn[1]}`;
}

/** Runs `job` over `items`, `workers` at a time, skipping anything that fails. */
async function pooled<T, R>(items: T[], workers: number, job: (item: T) => Promise<R | null>): Promise<R[]> {
  const queue = [...items];
  const out: R[] = [];
  const worker = async () => {
    while (queue.length) {
      const item = queue.shift()!;
      const result = await job(item).catch(() => null);
      if (result !== null) out.push(result);
    }
  };
  await Promise.all(Array.from({ length: Math.min(workers, items.length) }, worker));
  return out;
}

// ---------- Season and week ----------

export interface LeagueState {
  season: string;
  /** 1 pre, 2 regular, 3 post, as ESPN numbers them. */
  seasonType: number;
  week: number | null;
  inSeason: boolean;
}

interface ScoreboardResponse {
  season?: { year?: number; type?: number };
  week?: { number?: number };
  leagues?: { season?: { year?: number; type?: { id?: string } } }[];
}

export function getState(league: LeagueDef, force = false): Promise<LeagueState> {
  return cached(
    `espn-state-${league.id}`,
    6 * HOUR,
    async () => {
      const data = await getJson<ScoreboardResponse>(`${SITE}/${path(league)}/scoreboard`);
      const year = data.season?.year ?? data.leagues?.[0]?.season?.year ?? new Date().getFullYear();
      const type = data.season?.type ?? Number(data.leagues?.[0]?.season?.type?.id ?? 2);
      return {
        season: String(year),
        seasonType: type,
        week: data.week?.number ?? null,
        inSeason: type === 2 || type === 3,
      };
    },
    force,
  );
}

// ---------- Teams and rosters ----------

interface EspnTeam {
  id?: string;
  abbreviation?: string;
  shortDisplayName?: string;
  displayName?: string;
  athletes?: (RosterAthlete | { items?: RosterAthlete[] })[];
}

interface TeamsResponse {
  sports?: { leagues?: { teams?: { team?: EspnTeam }[] }[] }[];
}

function getTeams(league: LeagueDef): Promise<EspnTeam[]> {
  return cached(
    `espn-teams-${league.id}`,
    7 * 24 * HOUR,
    async () => {
      const res = await getJson<TeamsResponse>(`${SITE}/${path(league)}/teams?limit=500`);
      return (res.sports?.[0]?.leagues?.[0]?.teams ?? [])
        .map((t) => t.team)
        .filter((t): t is EspnTeam => !!t?.id);
    },
    false,
  );
}

function flattenAthletes(team: EspnTeam): RosterAthlete[] {
  const out: RosterAthlete[] = [];
  for (const entry of team.athletes ?? []) {
    if (entry && typeof entry === 'object' && 'items' in entry && Array.isArray(entry.items)) out.push(...entry.items);
    else out.push(entry as RosterAthlete);
  }
  return out;
}

async function loadRosters(league: LeagueDef, teams: EspnTeam[]): Promise<Player[]> {
  const perTeam = await pooled(teams, 6, async (team) => {
    const res = await getJson<{ team?: EspnTeam }>(`${SITE}/${path(league)}/teams/${team.id}?enable=roster`);
    const full = { ...team, ...(res.team ?? {}) };
    const players: Player[] = [];
    for (const athlete of flattenAthletes(full)) {
      const player = playerFromRoster(league, athlete, full, 0);
      if (player) players.push(player);
    }
    return players;
  });
  return perTeam.flat();
}

// ---------- Statistics ----------

interface ByAthleteResponse {
  categories?: { name?: string; names?: string[] }[];
  athletes?: { athlete?: StatsAthlete; categories?: { name?: string; values?: number[] }[] }[];
  pagination?: { count?: number; pages?: number };
}

/** One page of the per-athlete statistics feed: players and their stat lines together. */
async function byAthletePage(
  league: LeagueDef,
  season: string,
  page: number,
): Promise<{ players: Player[]; lines: Record<string, StatLine>; pages: number; count: number }> {
  const url =
    `${COMMON}/${path(league)}/statistics/byathlete` +
    `?region=us&lang=en&contentorigin=espn&limit=${PAGE_SIZE}&page=${page}&season=${season}&seasontype=2`;
  const data = await getJson<ByAthleteResponse>(url);
  const names = new Map<string, string[]>();
  for (const c of data.categories ?? []) if (c.name && c.names) names.set(c.name, c.names);

  const players: Player[] = [];
  const lines: Record<string, StatLine> = {};
  let rank = (page - 1) * PAGE_SIZE;
  for (const row of data.athletes ?? []) {
    const athlete = row.athlete;
    if (!athlete?.id) continue;
    const player = playerFromStats(league, athlete, ++rank);
    if (!player) continue;
    players.push(player);
    const line = statLineFrom(names, row.categories);
    if (Object.keys(line).length) lines[athlete.id] = line;
  }
  return { players, lines, pages: data.pagination?.pages ?? 1, count: data.pagination?.count ?? players.length };
}

/**
 * Which season's statistics to use: the one with more players in it.
 *
 * A provider labels a season differently from one sport to the next, and rolls the
 * label over as soon as the last game is played, so "this season" can be a nearly
 * empty page while last season holds the whole league. Reading the first page of each
 * candidate costs two small requests and settles it on the numbers.
 */
async function fattestSeason(league: LeagueDef, seasons: string[]) {
  const probes = await Promise.all(
    seasons.map((season) =>
      byAthletePage(league, season, 1)
        .then((first) => ({ season, first }))
        .catch(() => null),
    ),
  );
  const found = probes.filter((p): p is { season: string; first: Awaited<ReturnType<typeof byAthletePage>> } => !!p);
  if (found.length === 0) return null;
  // More players is a better season; ties keep the order the seasons were given in.
  found.sort((a, b) => b.first.players.length - a.first.players.length);
  return found[0];
}

/** Every page of the statistics feed worth reading, up to 2,000 players. */
async function loadByAthlete(league: LeagueDef, seasons: string[]) {
  const best = await fattestSeason(league, seasons);
  if (!best) return null;
  const { season, first } = best;
  const players = [...first.players];
  const lines = { ...first.lines };
  // ESPN's `pages` counts to the whole league; cap it so a 7,000-player college feed
  // doesn't turn into 38 requests on a phone.
  const pages = Math.min(first.pages, MAX_PAGES);
  if (pages > 1) {
    const rest = await pooled(
      Array.from({ length: pages - 1 }, (_, i) => i + 2),
      4,
      (page) => byAthletePage(league, season, page),
    );
    // Pages arrive out of order; the rank on each player keeps the feed's own order.
    for (const r of rest.sort((a, b) => (a.players[0]?.rank ?? 0) - (b.players[0]?.rank ?? 0))) {
      players.push(...r.players);
      Object.assign(lines, r.lines);
    }
  }
  players.sort((a, b) => a.rank - b.rank);
  return { players, lines, available: first.count, season };
}

interface SoccerStatsResponse {
  stats?: { leaders?: { athlete?: { id?: string; statistics?: { name?: string; value?: number }[] } }[] }[];
}

/** Soccer, across candidate seasons: whichever has statistics for more players. */
async function bestSoccerStats(league: LeagueDef, seasons: string[]) {
  const probes = await Promise.all(
    seasons.map((season) =>
      soccerStats(league, season)
        .then((lines) => ({ season, lines }))
        .catch(() => ({ season, lines: {} as Record<string, StatLine> })),
    ),
  );
  probes.sort((a, b) => Object.keys(b.lines).length - Object.keys(a.lines).length);
  return probes[0];
}

/** Soccer: every statistic ESPN publishes for a player appears on its leaders feed. */
async function soccerStats(league: LeagueDef, season: string): Promise<Record<string, StatLine>> {
  const data = await getJson<SoccerStatsResponse>(`${SITE}/${path(league)}/statistics?season=${season}`);
  const lines: Record<string, StatLine> = {};
  for (const category of data.stats ?? []) {
    for (const leader of category.leaders ?? []) {
      const id = leader.athlete?.id;
      if (!id) continue;
      const line = (lines[id] ??= {});
      for (const stat of leader.athlete?.statistics ?? []) {
        if (stat.name && typeof stat.value === 'number' && Number.isFinite(stat.value)) line[statKey(stat.name)] = stat.value;
      }
    }
  }
  return lines;
}

// ---------- The whole league in one pass ----------

export interface LeagueData {
  players: Record<string, Player>;
  /** Season the statistics cover, which can be last season before a new one starts. */
  season: string;
  /** Season totals per player id, keyed by stat name reduced to letters and digits. */
  lines: Record<string, StatLine>;
  coverage: {
    /** Players in the pool. */
    players: number;
    /** How many of them have statistics, so a projection. */
    withStats: number;
    /** Players the statistics feed says the league has, when it says. */
    available: number;
    /** Whether club rosters were read, which is where injuries come from. */
    rosters: boolean;
  };
}

/**
 * Everything the app needs for one league: the player pool, this season's statistics,
 * and how complete both are. Falls back to last season when the current one has barely
 * started, so a draft before the opening round still has numbers.
 */
export function getLeagueData(league: LeagueDef, state: LeagueState, force = false): Promise<LeagueData> {
  // This season, last season, and next season's label too: a provider names a season by
  // the year it starts in one sport and the year it ends in another, and rolls the label
  // over the moment the last game is played. Probing all three settles which one holds
  // the league, and costs three small requests.
  const year = Number(state.season);
  const seasons = [...new Set([state.season, String(year - 1), String(year + 1)])].filter((s) => /^\d{4}$/.test(s));
  return cached(
    `espn-league-${league.id}-${seasons[0]}`,
    3 * HOUR,
    async () => {
      let fromStats: Player[] = [];
      let lines: Record<string, StatLine> = {};
      let available = 0;
      let season = seasons[0];

      if (league.sport === 'soccer') {
        const best = await bestSoccerStats(league, seasons);
        lines = best.lines;
        season = best.season;
      } else {
        const loaded = await loadByAthlete(league, seasons).catch(() => null);
        if (loaded) {
          fromStats = loaded.players;
          lines = loaded.lines;
          available = loaded.available;
          season = loaded.season;
        }
      }

      // Rosters: the only source of injuries, and the player source where the statistics
      // feed has none (soccer) or hasn't started (pre-season).
      const teams = await getTeams(league).catch(() => [] as EspnTeam[]);
      const worthCrawling = teams.length > 0 && (teams.length <= ROSTER_TEAM_CAP || fromStats.length === 0);
      const fromRosters = worthCrawling ? await loadRosters(league, teams.slice(0, ROSTER_TEAM_CAP)) : [];

      const players = mergePlayers(fromStats, fromRosters);
      const total = Object.keys(players).length;
      if (total === 0) throw new Error(`No ${league.name} players came back from ESPN.`);

      return {
        players,
        season,
        lines,
        coverage: {
          players: total,
          withStats: Object.keys(lines).filter((id) => players[id]).length,
          available: Math.max(available, total),
          rosters: worthCrawling,
        },
      };
    },
    force,
  );
}

// ---------- News ----------

interface NewsResponse {
  articles?: {
    headline?: string;
    description?: string;
    published?: string;
    links?: { web?: { href?: string } };
    categories?: { type?: string; athleteId?: number; athlete?: { id?: number } }[];
  }[];
}

/**
 * ESPN's league news. Worth having on top of the RSS feeds because ESPN tags every
 * article with the players it is about, so a story reaches the right player page even
 * when the headline never spells his name out.
 */
export function getNews(league: LeagueDef, force = false): Promise<NewsItem[]> {
  const sourceId = `espn-${league.id}`;
  return cached(
    `news-${sourceId}`,
    15 * 60 * 1000,
    async () => {
      const data = await getJson<NewsResponse>(`${SITE}/${path(league)}/news?limit=50`);
      const items: NewsItem[] = [];
      for (const a of data.articles ?? []) {
        const url = a.links?.web?.href;
        if (!a.headline || !url) continue;
        const published = a.published ? Date.parse(a.published) : NaN;
        const playerIds = (a.categories ?? [])
          .filter((c) => c.type === 'athlete')
          .map((c) => String(c.athleteId ?? c.athlete?.id ?? ''))
          .filter(Boolean);
        items.push({
          id: `${sourceId}:${url}`,
          sourceId,
          sourceName: `ESPN ${league.name}`,
          title: a.headline,
          summary: a.description ?? '',
          url,
          publishedAt: Number.isFinite(published) ? published : 0,
          playerIds: [...new Set(playerIds)],
        });
      }
      if (items.length === 0) throw new Error('No ESPN articles.');
      return items;
    },
    force,
  );
}

/** A player's page on ESPN, for the "more on…" links. */
export function playerUrl(league: LeagueDef, id: string): string {
  const sportPath = league.espn[0] === 'football' ? 'nfl' : league.espn[0];
  return `https://www.espn.com/${sportPath}/player/_/id/${id}`;
}
