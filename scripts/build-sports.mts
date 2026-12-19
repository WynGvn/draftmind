/**
 * Builds Fantasy Scout's data for every sport except the NFL (which build-data.mts
 * handles): players, stats, injuries, this week's schedule, projections and news.
 * Writes <out>/sports/<sport>.json. Each sport is independent: one failing source
 * never stops the others.
 *
 *   node --experimental-strip-types scripts/build-sports.mts public/data .data-cache
 */
import { mkdir, readFile, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { normalizeName } from '../src/lib/names.ts';
import { normalizeText, parseFeed } from '../src/lib/newsParse.ts';
import { projectPlayers, type RawSPlayer } from '../src/lib/multi/project.ts';
import type { SNews, SportData } from '../src/lib/multi/types.ts';
import { ACTIVE_SPORTS, fantasyPoints, SPORTS, type SportId } from '../src/lib/sports.ts';
import { headWindow } from '../src/lib/photoCrop.ts';
import { fillFocus } from './photoFocus.mts';
import { fetchCredits } from './photoCredit.mts';

const OUT = join(process.argv[2] ?? 'public/data', 'sports');
const CACHE = process.argv[3] ?? '.data-cache';
const UA = { 'user-agent': 'Fantasy Scout data builder (https://github.com/WynGvn/draftmind)', accept: '*/*' };
const ONLY = process.env.SPORTS?.split(',') as SportId[] | undefined;

async function get(url: string, timeoutMs = 30_000): Promise<Response> {
  const res = await fetch(url, { headers: UA, signal: AbortSignal.timeout(timeoutMs) });
  if (!res.ok) throw new Error(`${res.status} ${url}`);
  return res;
}
const json = async <T,>(url: string, timeoutMs?: number) => (await (await get(url, timeoutMs)).json()) as T;
const text = async (url: string) => (await get(url, 15_000)).text();

async function soft<T>(label: string, fallback: T, fn: () => Promise<T>): Promise<T> {
  try {
    return await fn();
  } catch (err) {
    console.warn(`  ! ${label}: ${err instanceof Error ? err.message : err}`);
    return fallback;
  }
}

/** Runs fn over items, n at a time. */
async function pool<T, R>(items: T[], n: number, fn: (t: T) => Promise<R>): Promise<R[]> {
  const out: R[] = new Array(items.length);
  let i = 0;
  await Promise.all(
    Array.from({ length: Math.min(n, items.length) }, async () => {
      while (i < items.length) {
        const k = i++;
        out[k] = await fn(items[k]);
      }
    }),
  );
  return out;
}

/** JSON from the cache when younger than maxAgeMs, otherwise fetched and cached. */
async function cached<T>(key: string, maxAgeMs: number, fn: () => Promise<T>): Promise<T> {
  const file = join(CACHE, `sports-${key}.json`);
  try {
    const saved = JSON.parse(await readFile(file, 'utf8')) as { at: number; data: T };
    if (Date.now() - saved.at < maxAgeMs) return saved.data;
  } catch {
    // not cached yet
  }
  const data = await fn();
  await mkdir(CACHE, { recursive: true });
  await writeFile(file, JSON.stringify({ at: Date.now(), data }));
  return data;
}

const now = new Date();
const today = now.toISOString().slice(0, 10);

/**
 * Players published per sport. Sports with fewer (the WNBA has about 150 under contract,
 * a 20-club soccer league about 550) publish everyone they have.
 */
const PUBLISHED_PLAYER_CAP = 1200;
const inDays = (d: number) => new Date(now.getTime() + d * 86_400_000).toISOString().slice(0, 10);
const ymd = (iso: string) => iso.replace(/-/g, '');
const month = now.getUTCMonth() + 1;
const year = now.getUTCFullYear();

interface Built {
  maxGames?: (pos: string) => number;
  gamesLeftByTeam?: Record<string, number>;
  regulars?: (pos: string) => boolean;
  season: string;
  phase: SportData['phase'];
  seasonGames: number;
  teamGames: Record<string, number>;
  week: Record<string, string[]>;
  raw: RawSPlayer[];
  news: { espn: string; rss: { name: string; url: string }[]; shared?: boolean };
  sources: SportData['sources'];
}

// ---------- Shared: ESPN injuries and news ----------

interface EspnInjuryGroup {
  injuries?: { status?: string; shortComment?: string; details?: { type?: string }; athlete?: { displayName?: string } }[];
}

async function espnInjuries(path: string): Promise<Map<string, { status: string; injury: string | null }>> {
  const data = await json<{ injuries?: EspnInjuryGroup[] }>(`https://site.api.espn.com/apis/site/v2/sports/${path}/injuries`);
  const map = new Map<string, { status: string; injury: string | null }>();
  for (const g of data.injuries ?? []) {
    for (const i of g.injuries ?? []) {
      const name = i.athlete?.displayName;
      if (name && i.status) map.set(normalizeText(name), { status: i.status, injury: i.details?.type ?? null });
    }
  }
  return map;
}

/**
 * Every headshot ESPN has for a league, keyed by the player's name.
 *
 * ESPN publishes these per team roster rather than in one list, so this walks the teams.
 * The name is the only key shared with the rest of the build — ESPN's athlete ids have
 * nothing to do with MLBAM's — so it is normalised the same way on both sides.
 */
async function espnHeadshots(path: string): Promise<Map<string, string>> {
  const base = `https://site.api.espn.com/apis/site/v2/sports/${path}`;
  const teams = await json<{ sports?: { leagues?: { teams?: { team?: { id?: string } }[] }[] }[] }>(`${base}/teams`);
  const ids = (teams.sports?.[0]?.leagues?.[0]?.teams ?? []).map((t) => t.team?.id).filter((id): id is string => !!id);
  const out = new Map<string, string>();
  await pool(ids, 6, async (id) => {
    const roster = await soft(`${path} roster ${id}`, { athletes: [] }, () =>
      json<{ athletes?: unknown }>(`${base}/teams/${id}/roster`),
    );
    const groups = (roster.athletes ?? []) as { items?: EspnAthlete[] }[] | EspnAthlete[];
    const players: EspnAthlete[] = Array.isArray(groups) && (groups as { items?: unknown }[])[0]?.items
      ? (groups as { items?: EspnAthlete[] }[]).flatMap((g) => g.items ?? [])
      : (groups as EspnAthlete[]);
    for (const a of players) {
      const href = a.headshot?.href;
      const name = a.displayName ?? a.fullName;
      if (href && name) out.set(normalizeName(name), href);
    }
  });
  console.log(`  ${path}: ${out.size} ESPN headshots across ${ids.length} teams`);
  return out;
}

interface EspnAthlete {
  displayName?: string;
  fullName?: string;
  headshot?: { href?: string };
}

function teamGamesFrom(raw: RawSPlayer[]): Record<string, number> {
  const out: Record<string, number> = {};
  for (const p of raw) if (p.team) out[p.team] = Math.max(out[p.team] ?? 0, p.gp);
  return out;
}

// ---------- NBA: Sleeper ----------

interface SleeperNbaPlayer {
  player_id: string;
  full_name?: string;
  first_name?: string;
  last_name?: string;
  team?: string | null;
  position?: string | null;
  fantasy_positions?: string[] | null;
  injury_status?: string | null;
  injury_body_part?: string | null;
  age?: number | null;
  active?: boolean;
  status?: string;
}
interface SleeperRow {
  player_id: string;
  date?: string | null;
  opponent?: string | null;
  team?: string | null;
  week?: number | null;
  stats: Record<string, number>;
}

const NBA_KEYS = ['pts', 'reb', 'ast', 'stl', 'blk', 'to', 'tpm', 'fgm', 'fga', 'ftm', 'fta'];
function nbaLine(stats: Record<string, number>): Record<string, number> {
  const out: Record<string, number> = {};
  for (const k of NBA_KEYS) if (typeof stats[k] === 'number') out[k] = stats[k];
  const min = typeof stats.min === 'number' ? stats.min : typeof stats.sp === 'number' ? stats.sp / 60 : undefined;
  if (min != null) out.min = min;
  return out;
}

async function nba(): Promise<Built> {
  const sport = SPORTS.nba;
  const state = await json<{ season: string; week: number; season_type: string }>('https://api.sleeper.app/v1/state/nba');
  const [players, season, wk, wkPrev, proj, projNext, adds, drops] = await Promise.all([
    json<Record<string, SleeperNbaPlayer>>('https://api.sleeper.app/v1/players/nba', 90_000),
    json<SleeperRow[]>(`https://api.sleeper.com/stats/nba/${state.season}?season_type=regular`, 90_000),
    soft('nba week stats', [] as SleeperRow[], () => json<SleeperRow[]>(`https://api.sleeper.com/stats/nba/${state.season}/${state.week}?season_type=regular`)),
    soft('nba last week stats', [] as SleeperRow[], () => json<SleeperRow[]>(`https://api.sleeper.com/stats/nba/${state.season}/${Math.max(1, state.week - 1)}?season_type=regular`)),
    soft('nba projections', [] as SleeperRow[], () => json<SleeperRow[]>(`https://api.sleeper.com/projections/nba/${state.season}/${state.week}?season_type=regular`)),
    soft('nba next projections', [] as SleeperRow[], () => json<SleeperRow[]>(`https://api.sleeper.com/projections/nba/${state.season}/${state.week + 1}?season_type=regular`)),
    soft('nba adds', [] as { player_id: string; count: number }[], () => json('https://api.sleeper.app/v1/players/nba/trending/add?lookback_hours=24&limit=40')),
    soft('nba drops', [] as { player_id: string; count: number }[], () => json('https://api.sleeper.app/v1/players/nba/trending/drop?lookback_hours=24&limit=40')),
  ]);

  // The next seven days of games, from Sleeper's per-game projections.
  const end = inDays(7);
  const games = [...proj, ...projNext].filter((r) => r.date && r.date >= today && r.date < end);
  const week: Record<string, string[]> = {};
  const seenGame = new Set<string>();
  const outside = new Map<string, number>();
  for (const r of games) {
    const team = r.team ?? players[r.player_id]?.team;
    if (team && r.opponent && !seenGame.has(`${team}|${r.date}`)) {
      seenGame.add(`${team}|${r.date}`);
      (week[team] ??= []).push(r.opponent);
    }
    const p = players[r.player_id];
    if (p) outside.set(r.player_id, (outside.get(r.player_id) ?? 0) + fantasyPoints(nbaLine(r.stats), p.position ?? 'SF', sport));
  }

  if (wk[0]) console.log(`  nba weekly row sample: ${JSON.stringify(wk.find((r) => r.stats && Object.keys(r.stats).length > 3) ?? wk[0]).slice(0, 300)}`);
  // Last two weeks of form.
  const recentPts = new Map<string, { pts: number; gp: number }>();
  for (const r of [...wk, ...wkPrev]) {
    const p = players[r.player_id];
    if (!p || !r.stats) continue;
    const played = r.stats.gp ?? ((r.stats.min ?? r.stats.sp ?? r.stats.pts ?? 0) > 0 ? 1 : 0);
    if (!played) continue;
    const cur = recentPts.get(r.player_id) ?? { pts: 0, gp: 0 };
    cur.pts += fantasyPoints(nbaLine(r.stats), p.position ?? 'SF', sport);
    cur.gp += played;
    recentPts.set(r.player_id, cur);
  }

  const addMap = new Map(adds.map((a) => [a.player_id, a.count]));
  const dropMap = new Map(drops.map((a) => [a.player_id, a.count]));
  const raw: RawSPlayer[] = [];
  for (const row of season) {
    const p = players[row.player_id];
    if (!p?.team || !row.stats) continue;
    const gp = row.stats.gp ?? 0;
    const positions = (p.fantasy_positions ?? [p.position ?? '']).filter((x) => sport.positions.includes(x));
    if (!positions.length) continue;
    const pos = positions.includes(p.position ?? '') ? p.position! : positions[0];
    const rec = recentPts.get(row.player_id);
    const totals = nbaLine(row.stats);
    if (!gp && !outside.has(row.player_id)) continue;
    raw.push({
      id: row.player_id,
      name: p.full_name ?? `${p.first_name ?? ''} ${p.last_name ?? ''}`.trim(),
      team: p.team,
      pos,
      positions,
      status: p.injury_status ?? null,
      injury: p.injury_body_part ?? null,
      photo: `https://sleepercdn.com/content/nba/players/${row.player_id}.jpg`,
      age: p.age ?? null,
      gp,
      totals,
      display: {
        fgPct: totals.fga ? Math.round((totals.fgm / totals.fga) * 1000) / 10 : 0,
        ftPct: totals.fta ? Math.round((totals.ftm / totals.fta) * 1000) / 10 : 0,
      },
      recent: rec && rec.gp >= 2 ? rec.pts / rec.gp : null,
      recentGp: wk.length || wkPrev.length ? (rec?.gp ?? 0) : null,
      outsideWeek: outside.get(row.player_id) ?? null,
      adds: addMap.get(row.player_id),
      drops: dropMap.get(row.player_id),
    });
  }
  const phase = state.season_type === 'regular' || state.season_type === 'post' ? 'in season' : state.season_type === 'pre' ? 'preseason' : 'offseason';
  return {
    season: `${state.season}-${String(Number(state.season) + 1).slice(2)}`,
    phase,
    seasonGames: 82,
    teamGames: teamGamesFrom(raw),
    week,
    raw,
    news: {
      espn: 'basketball/nba',
      rss: [
        { name: 'CBS Sports', url: 'https://www.cbssports.com/rss/headlines/nba/' },
        { name: 'Yahoo Sports', url: 'https://sports.yahoo.com/nba/rss/' },
        { name: 'RotoWire', url: 'https://www.rotowire.com/rss/news.php?sport=NBA' },
      ],
    },
    sources: [{ name: 'Sleeper', ok: true, items: raw.length }],
  };
}

// ---------- ESPN season stats (WNBA, and as a model for others) ----------

interface EspnByAthlete {
  athletes: {
    athlete: {
      id: string;
      displayName: string;
      age?: number;
      teamShortName?: string;
      headshot?: { href?: string };
      position?: { abbreviation?: string };
      status?: { type?: string; name?: string };
    };
    categories: { name: string; values: (number | null)[] }[];
  }[];
  categories: { name: string; names: string[] }[];
  currentSeason?: { type?: { name?: string } };
  requestedSeason?: { year?: number };
}

const BASKETBALL_NAMES: Record<string, string> = {
  points: 'pts', rebounds: 'reb', assists: 'ast', steals: 'stl', blocks: 'blk', turnovers: 'to',
  threepointfieldgoalsmade: 'tpm', minutes: 'min', fieldgoalsmade: 'fgm', fieldgoalsattempted: 'fga', freethrowsmade: 'ftm', freethrowsattempted: 'fta',
};

async function wnba(): Promise<Built> {
  const sport = SPORTS.wnba;
  const offseason = month < 5 || month > 9;
  const seasonYear = month < 5 ? year - 1 : year;
  const data = await json<EspnByAthlete>(
    `https://site.web.api.espn.com/apis/common/v3/sports/basketball/wnba/statistics/byathlete?limit=500&season=${seasonYear}&isqualified=false`,
    60_000,
  );
  const injuries = await soft('wnba injuries', new Map(), () => espnInjuries('basketball/wnba'));
  const raw: RawSPlayer[] = [];
  for (const a of data.athletes) {
    const totals: Record<string, number> = {};
    let gp = 0;
    a.categories.forEach((cat) => {
      const names = data.categories.find((c) => c.name === cat.name)?.names ?? [];
      names.forEach((n, i) => {
        const v = cat.values[i];
        if (v == null) return;
        if (n === 'gamesPlayed') gp = v;
      });
    });
    a.categories.forEach((cat) => {
      const names = data.categories.find((c) => c.name === cat.name)?.names ?? [];
      names.forEach((n, i) => {
        const v = cat.values[i];
        if (v == null) return;
        const avg = n.startsWith('avg');
        const key = BASKETBALL_NAMES[(avg ? n.slice(3) : n).toLowerCase()];
        if (!key) return;
        if (avg) totals[key] ??= v * gp;
        else totals[key] = v;
      });
    });
    const posRaw = (a.athlete.position?.abbreviation ?? 'F').toUpperCase();
    const pos = posRaw.startsWith('G') ? 'G' : posRaw.startsWith('C') ? 'C' : 'F';
    const positions = [...new Set(posRaw.split(/[-/]/).map((x) => (x.startsWith('G') ? 'G' : x.startsWith('C') ? 'C' : 'F')))];
    const inj = injuries.get(normalizeText(a.athlete.displayName));
    raw.push({
      id: a.athlete.id,
      name: a.athlete.displayName,
      team: a.athlete.teamShortName ?? null,
      pos,
      positions,
      status: inj?.status ?? null,
      injury: inj?.injury ?? null,
      photo: a.athlete.headshot?.href ?? null,
      age: a.athlete.age ?? null,
      gp,
      totals,
    });
  }
  void sport;
  return {
    season: String(seasonYear),
    phase: offseason ? 'offseason' : 'in season',
    seasonGames: 44,
    teamGames: teamGamesFrom(raw),
    week: {},
    raw,
    news: {
      espn: 'basketball/wnba',
      rss: [{ name: 'Yahoo Sports', url: 'https://sports.yahoo.com/wnba/rss/' }],
    },
    sources: [{ name: 'ESPN', ok: true, items: raw.length }],
  };
}

// ---------- NHL: the NHL's own stats API ----------

interface NhlSkater {
  playerId: number;
  skaterFullName: string;
  teamAbbrevs: string;
  positionCode: string;
  gamesPlayed: number;
  goals: number;
  assists: number;
  ppPoints: number;
  shots: number;
  plusMinus: number;
  penaltyMinutes: number;
}
interface NhlRealtime {
  playerId: number;
  hits: number;
  blockedShots: number;
}
interface NhlGoalie {
  playerId: number;
  goalieFullName: string;
  teamAbbrevs: string;
  gamesPlayed: number;
  gamesStarted: number;
  wins: number;
  saves: number;
  goalsAgainst: number;
  shutouts: number;
  savePct: number | null;
}

async function nhl(): Promise<Built> {
  const sport = SPORTS.nhl;
  const startYear = month >= 8 ? year : year - 1;
  const seasonId = `${startYear}${startYear + 1}`;
  const base = 'https://api.nhle.com/stats/rest/en';
  const sort = encodeURIComponent('[{"property":"playerId","direction":"ASC"}]');
  const q = (extra = '') => `limit=100&sort=${sort}&cayenneExp=seasonId=${seasonId}%20and%20gameTypeId=2${extra}`;
  /** The stats API returns 100 rows at a time. */
  const all = async <T,>(path: string, extra = ''): Promise<{ data: T[] }> => {
    const rows: T[] = [];
    for (let start = 0; start < 2000; start += 100) {
      const page = await json<{ data: T[]; total?: number }>(`${base}/${path}?start=${start}&${q(extra)}`);
      rows.push(...page.data);
      if (page.data.length < 100 || (page.total != null && rows.length >= page.total)) break;
    }
    return { data: rows };
  };
  const since = encodeURIComponent(`"${inDays(-14)}"`);
  const recentQ = `%20and%20gameDate%3E%3D${since}`;
  const [skaters, realtime, goalies, recentSk, recentRt, recentG, sched, injuries] = await Promise.all([
    all<NhlSkater>('skater/summary'),
    soft('nhl realtime', { data: [] as NhlRealtime[] }, () => all<NhlRealtime>('skater/realtime')),
    all<NhlGoalie>('goalie/summary'),
    soft('nhl recent', { data: [] as NhlSkater[] }, () => all<NhlSkater>('skater/summary', recentQ)),
    soft('nhl recent realtime', { data: [] as NhlRealtime[] }, () => all<NhlRealtime>('skater/realtime', recentQ)),
    soft('nhl recent goalies', { data: [] as NhlGoalie[] }, () => all<NhlGoalie>('goalie/summary', recentQ)),
    soft('nhl schedule', { gameWeek: [] as { date: string; games: { awayTeam: { abbrev: string }; homeTeam: { abbrev: string }; gameType: number }[] }[] }, () =>
      json(`https://api-web.nhle.com/v1/schedule/${today}`),
    ),
    soft('nhl injuries', new Map(), () => espnInjuries('hockey/nhl')),
  ]);
  const week: Record<string, string[]> = {};
  for (const day of sched.gameWeek ?? []) {
    for (const g of day.games ?? []) {
      if (g.gameType !== 2) continue;
      (week[g.awayTeam.abbrev] ??= []).push(`@${g.homeTeam.abbrev}`);
      (week[g.homeTeam.abbrev] ??= []).push(g.awayTeam.abbrev);
    }
  }
  const rt = new Map(realtime.data.map((r) => [r.playerId, r]));
  const recentRtMap = new Map(recentRt.data.map((r) => [r.playerId, r]));
  const lastTeam = (t: string) => t.split(',').pop()?.trim() ?? t;
  const skaterLine = (s: NhlSkater, r?: NhlRealtime) => ({
    goals: s.goals, assists: s.assists, ppp: s.ppPoints, shots: s.shots, plusMinus: s.plusMinus, pim: s.penaltyMinutes,
    hits: r?.hits ?? 0, blocks: r?.blockedShots ?? 0,
  });
  const recentSkMap = new Map(recentSk.data.map((s) => [s.playerId, s]));
  const recentGMap = new Map(recentG.data.map((g) => [g.playerId, g]));
  const raw: RawSPlayer[] = [];
  for (const s of skaters.data) {
    const team = lastTeam(s.teamAbbrevs);
    const pos = s.positionCode === 'L' ? 'LW' : s.positionCode === 'R' ? 'RW' : s.positionCode;
    const r = recentSkMap.get(s.playerId);
    const inj = injuries.get(normalizeText(s.skaterFullName));
    raw.push({
      id: String(s.playerId),
      name: s.skaterFullName,
      team,
      pos,
      status: inj?.status ?? null,
      injury: inj?.injury ?? null,
      photo: `https://assets.nhle.com/mugs/nhl/${seasonId}/${team}/${s.playerId}.png`,
      gp: s.gamesPlayed,
      totals: { gp: s.gamesPlayed, ...skaterLine(s, rt.get(s.playerId)) },
      recent: r && r.gamesPlayed >= 2 ? fantasyPoints(skaterLine(r, recentRtMap.get(s.playerId)), pos, sport) / r.gamesPlayed : null,
      recentGp: recentSk.data.length ? (r?.gamesPlayed ?? 0) : null,
    });
  }
  for (const g of goalies.data) {
    const team = lastTeam(g.teamAbbrevs);
    const r = recentGMap.get(g.playerId);
    const line = (x: NhlGoalie) => ({ wins: x.wins, saves: x.saves, goalsAgainst: x.goalsAgainst, shutouts: x.shutouts });
    const inj = injuries.get(normalizeText(g.goalieFullName));
    raw.push({
      id: String(g.playerId),
      name: g.goalieFullName,
      team,
      pos: 'G',
      status: inj?.status ?? null,
      injury: inj?.injury ?? null,
      photo: `https://assets.nhle.com/mugs/nhl/${seasonId}/${team}/${g.playerId}.png`,
      gp: g.gamesPlayed,
      totals: { gp: g.gamesPlayed, ...line(g) },
      display: { savePct: g.savePct != null ? Math.round(g.savePct * 1000) / 1000 : 0 },
      recent: r && r.gamesPlayed >= 2 ? fantasyPoints(line(r), 'G', sport) / r.gamesPlayed : null,
      recentGp: recentG.data.length ? (r?.gamesPlayed ?? 0) : null,
    });
  }
  // Team games: the most any skater on the team has played.
  const teamGames: Record<string, number> = {};
  for (const p of raw) if (p.team && p.pos !== 'G') teamGames[p.team] = Math.max(teamGames[p.team] ?? 0, p.gp);
  const games = Object.values(teamGames);
  const offseason = !games.length || (month >= 5 && month <= 8 && Object.keys(week).length === 0);
  return {
    season: `${startYear}-${String(startYear + 1).slice(2)}`,
    phase: offseason ? 'offseason' : 'in season',
    seasonGames: 82,
    teamGames,
    week,
    raw,
    news: {
      espn: 'hockey/nhl',
      rss: [
        { name: 'CBS Sports', url: 'https://www.cbssports.com/rss/headlines/nhl/' },
        { name: 'Yahoo Sports', url: 'https://sports.yahoo.com/nhl/rss/' },
        { name: 'RotoWire', url: 'https://www.rotowire.com/rss/news.php?sport=NHL' },
      ],
    },
    sources: [{ name: 'NHL', ok: true, items: raw.length }],
  };
}

// ---------- MLB: MLB's stats API ----------

interface MlbSplit {
  player: { id: number; fullName: string };
  team?: { id: number };
  position?: { abbreviation?: string };
  stat: Record<string, number | string>;
}

const num = (v: unknown) => (typeof v === 'number' ? v : typeof v === 'string' ? Number(v) || 0 : 0);
const ipToOuts = (ip: unknown) => {
  const [whole, part] = String(ip ?? '0').split('.');
  return Number(whole) * 3 + Number(part ?? 0);
};

async function mlb(): Promise<Built> {
  const offseason = month < 3 || month > 10;
  const season = month < 3 ? year - 1 : year;
  const base = 'https://statsapi.mlb.com/api/v1';
  const stats = (group: string) =>
    json<{ stats: { splits: MlbSplit[] }[] }>(`${base}/stats?stats=season&group=${group}&season=${season}&sportId=1&limit=3000&playerPool=ALL`, 60_000);
  const [hitting, pitching, teams, injuries] = await Promise.all([
    stats('hitting'),
    stats('pitching'),
    json<{ teams: { id: number; abbreviation: string }[] }>(`${base}/teams?sportId=1&season=${season}`),
    offseason ? Promise.resolve(new Map()) : soft('mlb injuries', new Map(), () => espnInjuries('baseball/mlb')),
  ]);
  const abbr = new Map(teams.teams.map((t) => [t.id, t.abbreviation]));
  // Baseball photos come from ESPN, matched by name.
  //
  // MLB's own image service looks like the obvious source and is a dead end: every URL
  // it answers returns the same generic shield. Aaron Judge and Shohei Ohtani come back
  // as pixel-identical placeholders, which is why the whole league showed silhouettes
  // while technically having a photo for all 1200 players. ESPN's headshots are real
  // and cover about nine in ten of a roster, but they are keyed by ESPN's own athlete
  // id rather than the MLBAM id the rest of this build uses, so the link is the name.
  const espnPhotos = await soft('mlb espn headshots', new Map<string, string>(), () =>
    espnHeadshots('baseball/mlb'),
  );
  const photo = (name: string) => espnPhotos.get(normalizeName(name)) ?? null;
  const raw: RawSPlayer[] = [];
  const hitterIds = new Set<number>();
  for (const s of hitting.stats[0]?.splits ?? []) {
    const st = s.stat;
    const gp = num(st.gamesPlayed);
    if (gp < 10 || num(st.plateAppearances) < 30) continue;
    const posAb = s.position?.abbreviation ?? 'DH';
    if (posAb === 'P') continue;
    hitterIds.add(s.player.id);
    const pos = ['LF', 'CF', 'RF', 'OF'].includes(posAb) ? 'OF' : posAb === 'TWP' ? 'DH' : posAb;
    const hits = num(st.hits);
    const totals = {
      gp, singles: hits - num(st.doubles) - num(st.triples) - num(st.homeRuns), doubles: num(st.doubles), triples: num(st.triples),
      hr: num(st.homeRuns), runs: num(st.runs), rbi: num(st.rbi), bb: num(st.baseOnBalls), sb: num(st.stolenBases), so: num(st.strikeOuts), hits,
    };
    const inj = injuries.get(normalizeText(s.player.fullName));
    raw.push({
      id: String(s.player.id),
      name: s.player.fullName,
      team: (s.team && abbr.get(s.team.id)) ?? null,
      pos: SPORTS.mlb.positions.includes(pos) ? pos : 'DH',
      positions: pos === 'DH' ? ['DH'] : [pos],
      status: inj?.status ?? null,
      injury: inj?.injury ?? null,
      photo: photo(s.player.fullName),
      gp,
      totals,
      display: { avg: num(st.avg), ops: num(st.ops) },
    });
  }
  for (const s of pitching.stats[0]?.splits ?? []) {
    const st = s.stat;
    const outs = ipToOuts(st.inningsPitched);
    if (outs < 30) continue;
    const gp = num(st.gamesPlayed);
    const pos = num(st.gamesStarted) >= gp * 0.5 ? 'SP' : 'RP';
    const inj = injuries.get(normalizeText(s.player.fullName));
    raw.push({
      id: hitterIds.has(s.player.id) ? `p${s.player.id}` : String(s.player.id),
      name: s.player.fullName,
      team: (s.team && abbr.get(s.team.id)) ?? null,
      pos,
      positions: [pos],
      status: inj?.status ?? null,
      injury: inj?.injury ?? null,
      photo: photo(s.player.fullName),
      gp,
      totals: { gp, outs, k: num(st.strikeOuts), w: num(st.wins), sv: num(st.saves), er: num(st.earnedRuns), ha: num(st.hits), bba: num(st.baseOnBalls) },
      display: { ip: outs / 3, era: num(st.era), whip: num(st.whip) },
    });
  }
  // Starters pitch every fifth day; their "games" are starts.
  return {
    season: String(season),
    phase: offseason ? 'offseason' : 'in season',
    seasonGames: 162,
    // A starter makes about 32 starts; a busy reliever about 65 appearances.
    maxGames: (pos) => (pos === 'SP' ? 32 : pos === 'RP' ? 65 : 162),
    teamGames: offseason ? {} : teamGamesFrom(raw.filter((p) => !['SP', 'RP'].includes(p.pos))),
    week: {},
    raw: raw.map((p) => (p.pos === 'SP' ? { ...p } : p)),
    news: {
      espn: 'baseball/mlb',
      rss: [
        { name: 'CBS Sports', url: 'https://www.cbssports.com/rss/headlines/mlb/' },
        { name: 'Yahoo Sports', url: 'https://sports.yahoo.com/mlb/rss/' },
        { name: 'RotoWire', url: 'https://www.rotowire.com/rss/news.php?sport=MLB' },
      ],
    },
    sources: [{ name: 'MLB', ok: true, items: raw.length }],
  };
}

// ---------- Premier League: the official Fantasy Premier League API ----------

interface FplElement {
  id: number;
  code: number;
  web_name: string;
  first_name: string;
  second_name: string;
  team: number;
  element_type: number;
  status: string;
  news: string;
  chance_of_playing_next_round: number | null;
  minutes: number;
  goals_scored: number;
  assists: number;
  clean_sheets: number;
  goals_conceded: number;
  saves: number;
  yellow_cards: number;
  red_cards: number;
  starts: number;
  form: string;
  selected_by_percent: string;
  transfers_in_event: number;
  transfers_out_event: number;
  total_points: number;
  threat?: string;
}
interface FplFixture {
  event: number | null;
  team_h: number;
  team_a: number;
  finished: boolean;
  kickoff_time: string | null;
}

const FPL_POS: Record<number, string> = { 1: 'GK', 2: 'DEF', 3: 'MID', 4: 'FWD' };
const FPL_STATUS: Record<string, string | null> = { a: null, d: 'Doubtful', i: 'Out', s: 'Suspended', u: 'Unavailable', n: 'Unavailable' };

async function epl(): Promise<Built> {
  const [boot, fixtures] = await Promise.all([
    json<{ elements: FplElement[]; teams: { id: number; short_name: string }[]; events: { id: number; is_next: boolean; is_current: boolean; finished: boolean }[] }>(
      'https://fantasy.premierleague.com/api/bootstrap-static/',
      60_000,
    ),
    json<FplFixture[]>('https://fantasy.premierleague.com/api/fixtures/'),
  ]);
  const team = new Map(boot.teams.map((t) => [t.id, t.short_name]));
  const teamGames: Record<string, number> = {};
  for (const f of fixtures) {
    if (!f.finished) continue;
    for (const id of [f.team_h, f.team_a]) teamGames[team.get(id)!] = (teamGames[team.get(id)!] ?? 0) + 1;
  }
  const next = boot.events.find((e) => e.is_next);
  const week: Record<string, string[]> = {};
  for (const f of fixtures) {
    if (!next || f.event !== next.id) continue;
    (week[team.get(f.team_h)!] ??= []).push(team.get(f.team_a)!);
    (week[team.get(f.team_a)!] ??= []).push(`@${team.get(f.team_h)!}`);
  }
  const raw: RawSPlayer[] = boot.elements
    .filter((e) => e.status !== 'u' || e.minutes > 0)
    .map((e) => {
      const pos = FPL_POS[e.element_type] ?? 'MID';
      const apps = Math.max(e.starts, Math.ceil(e.minutes / 90));
      // Long official names ("Bruno Borges Fernandes"): first and last word, as fans say them.
      const full = `${e.first_name} ${e.second_name}`.trim().replace(/\s+/g, ' ');
      const words = full.split(' ');
      const particle = /^(van|von|de|da|dos|das|di|del|der|le|la|el|al|ben|bin|mac)$/i;
      const shorten = words.length > 3 || (words.length === 3 && !particle.test(words[1]) && e.web_name.includes('.'));
      const name = shorten ? (e.web_name.includes('.') || e.web_name.length < 3 ? `${words[0]} ${words[words.length - 1]}` : e.web_name) : full;
      return {
        id: String(e.id),
        name,
        team: team.get(e.team) ?? null,
        pos,
        status: FPL_STATUS[e.status] ?? null,
        injury: e.news || null,
        photo: `https://resources.premierleague.com/premierleague25/photos/players/110x140/${e.code}.png`,
        gp: apps,
        totals: {
          app: apps, min: e.minutes, min60: Math.min(e.starts, apps), goals: e.goals_scored, assists: e.assists,
          cleanSheets: e.clean_sheets, goalsConceded: e.goals_conceded, saves: e.saves, saves3: Math.floor(e.saves / 3),
          yellow: e.yellow_cards, red: e.red_cards, fpl: e.total_points,
        },
        recent: e.minutes > 0 ? Number(e.form) || 0 : null,
        chance: e.chance_of_playing_next_round != null ? e.chance_of_playing_next_round / 100 : e.status === 'a' ? 1 : null,
        owned: Number(e.selected_by_percent) || 0,
        adds: e.transfers_in_event || undefined,
        drops: e.transfers_out_event || undefined,
      };
    });
  return {
    season: `${month >= 7 ? year : year - 1}-${String((month >= 7 ? year : year - 1) + 1).slice(2)}`,
    phase: next ? 'in season' : 'offseason',
    seasonGames: 38,
    teamGames,
    week,
    raw,
    news: {
      espn: 'soccer/eng.1',
      rss: [
        { name: 'BBC Sport', url: 'https://feeds.bbci.co.uk/sport/football/premier-league/rss.xml' },
        { name: 'The Guardian', url: 'https://www.theguardian.com/football/premierleague/rss' },
        { name: 'RotoWire', url: 'https://www.rotowire.com/rss/news.php?sport=SOCCER' },
      ],
    },
    sources: [{ name: 'Fantasy Premier League', ok: true, items: raw.length }],
  };
}

// ---------- Other soccer leagues: ESPN ----------

interface EspnRosterAthlete {
  id: string;
  displayName: string;
  age?: number;
  position?: { abbreviation?: string };
  headshot?: { href?: string };
  injuries?: { status?: string; type?: { description?: string }; details?: { type?: string } }[];
}
interface EspnScheduleEvent {
  date: string;
  competitions: {
    status?: { type?: { completed?: boolean } };
    competitors: { homeAway: string; team: { id: string; abbreviation: string }; score?: { value?: number } | string }[];
  }[];
}
interface EspnLeaders {
  categories: { name: string; leaders: { value: number; shortDisplayValue?: string; athlete: { $ref: string } }[] }[];
}

const SOCCER_LEAGUES: Partial<Record<SportId, { code: string; games: number; rss: { name: string; url: string }[] }>> = {
  laliga: { code: 'esp.1', games: 38, rss: [{ name: 'The Guardian', url: 'https://www.theguardian.com/football/laligafootball/rss' }] },
  seriea: { code: 'ita.1', games: 38, rss: [{ name: 'The Guardian', url: 'https://www.theguardian.com/football/serieafootball/rss' }] },
  bundesliga: { code: 'ger.1', games: 34, rss: [{ name: 'The Guardian', url: 'https://www.theguardian.com/football/bundesligafootball/rss' }] },
  ligue1: { code: 'fra.1', games: 34, rss: [{ name: 'The Guardian', url: 'https://www.theguardian.com/football/ligue1football/rss' }] },
  mls: { code: 'usa.1', games: 34, rss: [{ name: 'The Guardian', url: 'https://www.theguardian.com/football/mls/rss' }] },
};

const SOCCER_POS: Record<string, string> = { G: 'GK', GK: 'GK', D: 'DEF', CD: 'DEF', LB: 'DEF', RB: 'DEF', M: 'MID', CM: 'MID', AM: 'MID', DM: 'MID', F: 'FWD', ST: 'FWD', CF: 'FWD', LW: 'FWD', RW: 'FWD' };
const scoreOf = (s: { value?: number } | string | undefined) => (typeof s === 'string' ? Number(s) : (s?.value ?? NaN));

async function espnSoccer(id: SportId): Promise<Built> {
  const league = SOCCER_LEAGUES[id]!;
  const site = `https://site.api.espn.com/apis/site/v2/sports/soccer/${league.code}`;
  const teamsRes = await json<{ sports: { leagues: { teams: { team: { id: string; abbreviation: string } }[] }[] }[] }>(`${site}/teams`);
  const teams = teamsRes.sports[0]?.leagues[0]?.teams.map((t) => t.team) ?? [];
  // Rosters and results change at most daily; keep them for three hours.
  const perTeam = await cached(`${id}-teams-v2`, 3 * 3600_000, () =>
    pool(teams, 6, async (t) => {
      const [roster, ...schedule] = await Promise.all([
        soft(`${id} roster ${t.abbreviation}`, { athletes: [] as EspnRosterAthlete[], season: { year: 0 } }, () =>
          json<{ athletes: EspnRosterAthlete[]; season: { year: number } }>(`${site}/teams/${t.id}/roster`),
        ),
        soft(`${id} results ${t.abbreviation}`, { events: [] as EspnScheduleEvent[] }, () => json<{ events: EspnScheduleEvent[] }>(`${site}/teams/${t.id}/schedule`)),
        soft(`${id} fixtures ${t.abbreviation}`, { events: [] as EspnScheduleEvent[] }, () => json<{ events: EspnScheduleEvent[] }>(`${site}/teams/${t.id}/schedule?fixture=true`)),
      ]);
      const seen = new Set<string>();
      const events = [...(schedule[0].events ?? []), ...(schedule[1].events ?? [])].filter((e) => {
        const key = `${e.date}`;
        if (seen.has(key)) return false;
        seen.add(key);
        return true;
      });
      return { team: t, roster: roster.athletes ?? [], seasonYear: roster.season?.year ?? 0, events };
    }),
  );
  const seasonYear = perTeam.find((t) => t.seasonYear)?.seasonYear ?? (id === 'mls' ? year : month >= 7 ? year : year - 1);
  const leaders = await cached(`${id}-leaders-${seasonYear}`, 3 * 3600_000, async () => {
    const data = await json<EspnLeaders>(`https://sports.core.api.espn.com/v2/sports/soccer/leagues/${league.code}/seasons/${seasonYear}/types/1/leaders?limit=1000`, 90_000);
    // Keep only what we use: athlete id → value per category, plus matches played.
    const out: Record<string, Record<string, number>> = {};
    for (const c of data.categories) {
      for (const l of c.leaders) {
        const aid = l.athlete.$ref.match(/athletes\/(\d+)/)?.[1];
        if (!aid) continue;
        const row = (out[aid] ??= {});
        row[c.name] = l.value;
        const m = l.shortDisplayValue?.match(/M:\s*(\d+)/);
        if (m) row.matches = Math.max(row.matches ?? 0, Number(m[1]));
      }
    }
    return out;
  });

  // Team results: matches played, clean sheets, goals against; and the next seven days.
  const teamGames: Record<string, number> = {};
  const cleanSheets: Record<string, number> = {};
  const against: Record<string, number> = {};
  const week: Record<string, string[]> = {};
  const end = inDays(7);
  let upcoming = 0;
  for (const { team, events } of perTeam) {
    for (const e of events) {
      const c = e.competitions[0];
      if (!c) continue;
      const me = c.competitors.find((x) => x.team.id === team.id);
      const them = c.competitors.find((x) => x.team.id !== team.id);
      if (!me || !them) continue;
      if (c.status?.type?.completed) {
        teamGames[team.abbreviation] = (teamGames[team.abbreviation] ?? 0) + 1;
        const conceded = scoreOf(them.score);
        if (conceded === 0) cleanSheets[team.abbreviation] = (cleanSheets[team.abbreviation] ?? 0) + 1;
        if (Number.isFinite(conceded)) against[team.abbreviation] = (against[team.abbreviation] ?? 0) + conceded;
      } else {
        const day = e.date.slice(0, 10);
        if (day >= today && day < inDays(30)) upcoming++;
        if (day >= today && day < end) (week[team.abbreviation] ??= []).push(me.homeAway === 'home' ? them.team.abbreviation : `@${them.team.abbreviation}`);
      }
    }
  }

  const raw: RawSPlayer[] = [];
  for (const { team, roster } of perTeam) {
    for (const a of roster) {
      const l = leaders[a.id] ?? {};
      const apps = l.matches ?? 0;
      const pos = SOCCER_POS[(a.position?.abbreviation ?? 'M').toUpperCase()] ?? 'MID';
      const played = teamGames[team.abbreviation] ?? 0;
      const share = played ? Math.min(1, apps / played) : 0;
      const cs = Math.round((cleanSheets[team.abbreviation] ?? 0) * share);
      const inj = a.injuries?.[0];
      raw.push({
        id: a.id,
        name: a.displayName,
        team: team.abbreviation,
        pos,
        status: inj?.status ?? null,
        injury: inj?.details?.type ?? inj?.type?.description ?? null,
        photo: a.headshot?.href ?? null,
        age: a.age ?? null,
        gp: apps,
        totals: {
          app: apps,
          // ESPN gives no minutes: assume most appearances reach the hour mark.
          min60: Math.round(apps * 0.75),
          goals: l.goals ?? l.goalsLeaders ?? 0,
          assists: l.assists ?? l.assistsLeaders ?? 0,
          shots: l.totalShots ?? 0,
          shotsOnTarget: l.shotsOnTarget ?? 0,
          saves: l.saves ?? 0,
          saves3: Math.floor((l.saves ?? 0) / 3),
          cleanSheets: pos === 'FWD' ? 0 : cs,
          goalsConceded: Math.round((against[team.abbreviation] ?? 0) * share),
          yellow: l.yellowCards ?? 0,
          red: l.redCards ?? 0,
        },
      });
    }
  }
  return {
    season: id === 'mls' ? String(seasonYear) : `${seasonYear}-${String(seasonYear + 1).slice(2)}`,
    phase: upcoming ? 'in season' : 'offseason',
    seasonGames: league.games,
    teamGames,
    week,
    raw,
    news: { espn: `soccer/${league.code}`, rss: league.rss },
    sources: [{ name: 'ESPN', ok: raw.length > 0, items: raw.length }],
  };
}

// ---------- College football: ESPN ----------

interface EspnCfbEvent {
  date: string;
  competitions: { competitors: { homeAway: string; team: { id: string; abbreviation: string; shortDisplayName?: string; location?: string } }[] }[];
}

const CFB_NAMES: Record<string, Record<string, string>> = {
  passing: { passingYards: 'passYd', passingTouchdowns: 'passTd', interceptions: 'int' },
  rushing: { rushingYards: 'rushYd', rushingTouchdowns: 'rushTd', rushingFumblesLost: 'fumLost' },
  receiving: { receptions: 'rec', receivingYards: 'recYd', receivingTouchdowns: 'recTd', receivingFumblesLost: 'fumLost2' },
  general: { gamesPlayed: 'gp' },
};

const CFBD = 'https://api.collegefootballdata.com';

/**
 * CollegeFootballData needs a key, which lives in the CFBD_API_KEY repository secret and
 * never in the repo. Commercial use is permitted and scheduled polling is explicitly
 * encouraged, which is why college football is here rather than on ESPN's undocumented
 * endpoints, whose terms allow neither.
 */
async function cfbdJson<T>(path: string, timeoutMs = 90_000): Promise<T> {
  const key = process.env.CFBD_API_KEY;
  if (!key) throw new Error('CFBD_API_KEY is not set \u2014 add it as a repository secret');
  const res = await fetch(`${CFBD}${path}`, {
    headers: { ...UA, authorization: `Bearer ${key}` },
    signal: AbortSignal.timeout(timeoutMs),
  });
  if (!res.ok) throw new Error(`${res.status} ${path}`);
  return (await res.json()) as T;
}

interface CfbdStat {
  playerId?: string | number;
  player?: string;
  team?: string;
  category?: string;
  statType?: string;
  stat?: number | string;
}
interface CfbdRosterPlayer {
  id?: string | number;
  firstName?: string;
  lastName?: string;
  team?: string;
  position?: string;
}
interface CfbdTeam {
  school?: string;
  abbreviation?: string;
}
/** The games endpoint has carried flat and nested team fields at different times; read both. */
interface CfbdGame {
  week?: number;
  startDate?: string;
  completed?: boolean;
  status?: string;
  homeTeam?: string | { name?: string };
  awayTeam?: string | { name?: string };
}

const teamName = (v: string | { name?: string } | undefined): string | null =>
  typeof v === 'string' ? v : (v?.name ?? null);

/** The (category, statType) pairs the app scores on. Everything else is ignored. */
const CFBD_STATS: Record<string, Record<string, string>> = {
  passing: { YDS: 'passYd', TD: 'passTd', INT: 'int' },
  rushing: { YDS: 'rushYd', TD: 'rushTd' },
  receiving: { YDS: 'recYd', TD: 'recTd', REC: 'rec' },
  fumbles: { LOST: 'fumLost' },
};

async function cfb(): Promise<Built> {
  const sport = SPORTS.cfb;
  const seasonYear = month >= 8 ? year : year - 1;

  // School names to the abbreviations the schedule and rosters are keyed on.
  const teams = await cached(`cfbd-teams-${seasonYear}`, 7 * 24 * 3600_000, () =>
    cfbdJson<CfbdTeam[]>(`/teams/fbs?year=${seasonYear}`),
  );
  const abbrOf = new Map<string, string>();
  for (const t of teams) if (t.school) abbrOf.set(t.school, t.abbreviation || t.school);

  // Season stat lines in long form: one row per player, category and stat type.
  const stats = await cached(`cfbd-stats-${seasonYear}`, 6 * 3600_000, () =>
    cfbdJson<CfbdStat[]>(`/stats/player/season?year=${seasonYear}&classification=fbs`),
  );

  // What the endpoint actually returns, logged so the mapping above can be checked
  // against reality rather than against the documentation.
  const seen = new Map<string, Set<string>>();
  for (const st of stats) {
    if (!st.category) continue;
    const set = seen.get(st.category) ?? new Set<string>();
    if (st.statType) set.add(st.statType);
    seen.set(st.category, set);
  }
  console.log(
    `  cfb: ${stats.length} stat rows; ${[...seen].map(([c, t]) => `${c}[${[...t].join('|')}]`).join(' ')}`,
  );

  // Positions come from the roster; the stat lines do not carry them.
  const roster = await cached(`cfbd-roster-${seasonYear}`, 7 * 24 * 3600_000, () =>
    cfbdJson<CfbdRosterPlayer[]>(`/roster?year=${seasonYear}&classification=fbs`),
  );
  const posOf = new Map<string, string>();
  const nameOf = new Map<string, string>();
  for (const r of roster) {
    if (r.id == null) continue;
    const id = String(r.id);
    if (r.position) posOf.set(id, r.position);
    const full = [r.firstName, r.lastName].filter(Boolean).join(' ').trim();
    if (full) nameOf.set(id, full);
  }
  console.log(`  cfb: ${roster.length} roster entries, ${posOf.size} with a position`);

  const byPlayer = new Map<string, { name: string; team: string | null; totals: Record<string, number> }>();
  for (const st of stats) {
    if (st.playerId == null) continue;
    const key = CFBD_STATS[st.category ?? '']?.[st.statType ?? ''];
    if (!key) continue;
    const value = typeof st.stat === 'string' ? Number(st.stat) : st.stat;
    if (value == null || !Number.isFinite(value)) continue;
    const id = String(st.playerId);
    const row = byPlayer.get(id) ?? {
      name: st.player ?? nameOf.get(id) ?? id,
      team: st.team ? (abbrOf.get(st.team) ?? st.team) : null,
      totals: {} as Record<string, number>,
    };
    row.totals[key] = (row.totals[key] ?? 0) + value;
    byPlayer.set(id, row);
  }

  // The regular season and the postseason, which in December is the whole point.
  const games = await cached(`cfbd-games-${seasonYear}-${today}`, 6 * 3600_000, async () =>
    (
      await Promise.all(
        (['regular', 'postseason'] as const).map((t) =>
          soft(`cfb games ${t}`, [] as CfbdGame[], () =>
            cfbdJson<CfbdGame[]>(`/games?year=${seasonYear}&seasonType=${t}&classification=fbs`),
          ),
        ),
      )
    ).flat(),
  );

  const week: Record<string, string[]> = {};
  const gamesLeftByTeam: Record<string, number> = {};
  const played: Record<string, number> = {};
  const end = inDays(7);
  let shapeLogged = false;
  for (const g of games) {
    const home = teamName(g.homeTeam);
    const away = teamName(g.awayTeam);
    if (!home || !away) {
      if (!shapeLogged) {
        console.log(`  ! cfb game shape unexpected: ${JSON.stringify(g).slice(0, 200)}`);
        shapeLogged = true;
      }
      continue;
    }
    const h = abbrOf.get(home) ?? home;
    const a = abbrOf.get(away) ?? away;
    const day = (g.startDate ?? '').slice(0, 10);
    if (g.completed === true || g.status === 'completed') {
      played[h] = (played[h] ?? 0) + 1;
      played[a] = (played[a] ?? 0) + 1;
      continue;
    }
    gamesLeftByTeam[h] = (gamesLeftByTeam[h] ?? 0) + 1;
    gamesLeftByTeam[a] = (gamesLeftByTeam[a] ?? 0) + 1;
    if (day && day >= today && day < end) {
      (week[h] ??= []).push(a);
      (week[a] ??= []).push(`@${h}`);
    }
  }

  const raw: RawSPlayer[] = [];
  for (const [id, row] of byPlayer) {
    const pos = posOf.get(id);
    if (!pos || !['QB', 'RB', 'WR', 'TE'].includes(pos)) continue;
    // Games played is not in the season stat lines, so the team's completed games stand
    // in for it. That is right for a player who started every week and generous to one
    // who missed time; the per-game rates it feeds are labelled accordingly.
    const gp = (row.team && played[row.team]) || 0;
    raw.push({
      id,
      name: row.name,
      team: row.team,
      pos,
      // CFBD publishes no headshots, so the shared Wikimedia pass supplies what it can
      // and the rest show a silhouette. Nothing is hotlinked from anyone.
      photo: null,
      gp,
      totals: { gp, ...row.totals },
    });
  }
  console.log(`  cfb: ${raw.length} skill players with stats, ${Object.keys(week).length} teams playing inside a week`);

  raw.sort((x, y) => fantasyPoints(y.totals, y.pos, sport) - fantasyPoints(x.totals, x.pos, sport));
  const kept = raw.slice(0, 1800);
  const busy = Object.keys(week).length;
  // Two games is enough to mean football is being played. A higher bar reads bowl
  // season as the offseason — a regular Saturday has a hundred-odd teams out, December
  // has a dozen — and the app would then offer next-season projections to someone
  // whose team kicks off on Saturday. In the real offseason nothing is scheduled
  // inside a week, so this still lands on 'offseason' from February to August.
  const anyGames = busy >= 4;
  return {
    season: String(seasonYear),
    phase: anyGames ? 'in season' : 'offseason',
    seasonGames: 12,
    teamGames: teamGamesFrom(kept),
    gamesLeftByTeam: anyGames ? gamesLeftByTeam : undefined,
    maxGames: () => 12,
    week,
    raw: kept,
    news: {
      // No ESPN news for college football: their terms do not allow it. The feeds below
      // carry a headline, a snippet and a link to the publisher, nothing more.
      espn: '',
      rss: [
        { name: 'CBS Sports', url: 'https://www.cbssports.com/rss/headlines/college-football/' },
        { name: 'Yahoo Sports', url: 'https://sports.yahoo.com/college-football/rss/' },
      ],
    },
    sources: [{ name: 'CollegeFootballData', ok: kept.length > 0, items: kept.length }],
  };
}

// ---------- Photos from Wikipedia ----------

/**
 * ESPN has few soccer (and some WNBA) headshots. Wikipedia has free photos for most
 * professionals: look up to 50 names per request, keep a photo only when the page
 * describes the right kind of athlete, and remember answers between runs.
 */
let wikiQueue: Promise<unknown> = Promise.resolve();

/**
 * `disambiguator` is the parenthetical Wikipedia hangs on a name that several people
 * share — "(footballer)" for soccer, "(American football)" for the college game. It
 * matters more than it looks: the second pass was asking every college player for a
 * "(footballer)" page, which is the soccer convention and does not exist for them, so
 * the fallback for common names had never once fired for college football.
 */
/** A photo and the size it is served at. */
interface Shot { url: string; w: number; h: number }

async function wikiPhotos(names: string[], sportWords: RegExp, key: string, disambiguator: string): Promise<Map<string, Shot>> {
  // v2: the previous cache filled with nulls for players Wikipedia does have, and a
  // week-long memory of a wrong answer meant a whole league's worth of misses stuck.
  // Of forty Ligue 1 players carrying no photo, twenty-nine resolve on a fresh ask.
  // v3: every college miss was recorded under a fallback that asked for a "(footballer)"
  // page — the soccer spelling — so those nulls are answers to a question nobody meant
  // to ask and should not be believed.
  // v4: entries now carry the thumbnail's width and height, which is what lets the app
  // frame a photo without measuring it. v3 rows have the URL but not the size.
  const file = join(CACHE, `sports-photos-v4-${key}.json`);
  let known: Record<string, { url: string | null; w?: number; h?: number; at: number }> = {};
  try {
    known = JSON.parse(await readFile(file, 'utf8'));
  } catch {
    // first run
  }
  // A miss is worth re-asking sooner than a hit is worth re-checking: players acquire
  // Wikipedia photos, and a run that was rate-limited should not cost a league a week.
  const RETRY_MISS = 2 * 86_400_000;
  const todo = [...new Set(names)].filter((n) => !known[n] || (!known[n].url && Date.now() - known[n].at > RETRY_MISS)).slice(0, 900);
  const ask = async (titles: string[]) => {
    const url = `https://en.wikipedia.org/w/api.php?action=query&format=json&prop=pageimages%7Cdescription&piprop=thumbnail&pithumbsize=240&redirects=1&titles=${encodeURIComponent(titles.join('|'))}`;
    const data = await json<{
      query?: {
        normalized?: { from: string; to: string }[];
        redirects?: { from: string; to: string }[];
        pages?: Record<
          string,
          { title: string; description?: string; thumbnail?: { source: string; width?: number; height?: number } }
        >;
      };
    }>(url);
    const back = new Map<string, string>();
    for (const t of titles) back.set(t, t);
    const follow = (list?: { from: string; to: string }[]) => {
      for (const r of list ?? []) for (const [orig, cur] of back) if (cur === r.from) back.set(orig, r.to);
    };
    follow(data.query?.normalized);
    follow(data.query?.redirects);
    const byTitle = new Map(Object.values(data.query?.pages ?? {}).map((p) => [p.title, p]));
    // The dimensions come back with the thumbnail for nothing, and they are what lets
    // the app frame the picture without waiting to measure it after it loads.
    const found = new Map<string, Shot>();
    for (const [orig, cur] of back) {
      const page = byTitle.get(cur);
      const t = page?.thumbnail;
      if (t?.source && page?.description && sportWords.test(page.description)) {
        found.set(orig, { url: t.source, w: t.width ?? 0, h: t.height ?? 0 });
      }
    }
    return found;
  };
  // One request at a time across every sport, politely spaced, backing off when asked.
  const polite = async (titles: string[]): Promise<Map<string, Shot> | null> => {
    for (let attempt = 0; attempt < 4; attempt++) {
      const run = wikiQueue.then(async () => {
        await new Promise((r) => setTimeout(r, 1200 * (attempt + 1) ** 2));
        return ask(titles);
      });
      wikiQueue = run.catch(() => undefined);
      try {
        return await run;
      } catch (err) {
        if (!String(err).includes('429')) break;
      }
    }
    return null;
  };
  for (let i = 0; i < todo.length; i += 50) {
    const batch = todo.slice(i, i + 50);
    const found = await polite(batch);
    if (!found) continue; // not answered: try again next run
    // A common name usually needs the disambiguated page instead.
    const missing = batch.filter((n) => !found.has(n));
    if (missing.length && disambiguator) {
      const alt = await polite(missing.map((n) => `${n} (${disambiguator})`));
      if (!alt) continue;
      for (const n of missing) {
        const u = alt.get(`${n} (${disambiguator})`);
        if (u) found.set(n, u);
      }
    }
    for (const n of batch) {
      const shot = found.get(n);
      known[n] = { url: shot?.url ?? null, w: shot?.w, h: shot?.h, at: Date.now() };
    }
  }
  await mkdir(CACHE, { recursive: true });
  await writeFile(file, JSON.stringify(known));
  const out = new Map<string, Shot>();
  for (const [n, v] of Object.entries(known)) if (v.url) out.set(n, { url: v.url, w: v.w ?? 0, h: v.h ?? 0 });
  return out;
}

/**
 * Wikidata's own picture of a person, for players whose Wikipedia article has none.
 *
 * An article and a photograph are separate things: plenty of these players have a page
 * with no image in the infobox while Wikidata holds a file for them. The search is
 * gated on the entity describing a footballer, because searching a name alone will
 * cheerfully return a different person entirely — asking Spanish Wikipedia about one
 * Ligue 1 squad returned Nathan, son of David.
 */
const commonsFile = (file: string) =>
  `https://commons.wikimedia.org/wiki/Special:FilePath/${encodeURIComponent(file)}?width=320`;

async function wikidataPhoto(name: string): Promise<{ url: string | null; category: string | null }> {
  const found = await json<{ search?: { id: string; description?: string }[] }>(
    `https://www.wikidata.org/w/api.php?action=wbsearchentities&format=json&language=en&type=item&limit=3&search=${encodeURIComponent(name)}`,
  );
  for (const hit of found.search ?? []) {
    if (!/footballer|soccer/i.test(hit.description ?? '')) continue;
    // P18 is the picture, P373 the name of his folder on Commons.
    const claims = await json<{
      claims?: Record<'P18' | 'P373', { mainsnak?: { datavalue?: { value?: string } } }[] | undefined>;
    }>(`https://www.wikidata.org/w/api.php?action=wbgetclaims&format=json&property=P18%7CP373&entity=${hit.id}`);
    const file = claims.claims?.P18?.[0]?.mainsnak?.datavalue?.value ?? null;
    const category = claims.claims?.P373?.[0]?.mainsnak?.datavalue?.value ?? null;
    if (file || category) return { url: file ? commonsFile(file) : null, category };
  }
  return { url: null, category: null };
}

/**
 * A photograph from the player's own folder on Commons.
 *
 * The previous version searched Commons for the player's name and took any file whose
 * title carried it. Names are not unique: that rule put a 1978 snapshot of a different
 * Juan Iglesias, in a wide-lapelled suit, on a Getafe defender's card, and offered a
 * scan of the Bolivian vice-president's signature for Alvaro Garcia. Checking the
 * file's categories does not save it either, because the other Juan Iglesias has a
 * category of his own under the same name.
 *
 * So nothing is searched by name here any more. Wikidata has already resolved which
 * person this is, and only accepts one described as a footballer; this lists that
 * entity's own Commons category. A wrong photo now requires Wikidata to hold the wrong
 * category for the player, rather than merely requiring two people to share a name.
 */
const NOT_A_PORTRAIT = /signature|firma de|logo|crest|coat of arms|stadium|estadio|jersey|\bkit\b|\bmap\b|graph|chart|celebrat|trophy|\bfans\b/i;

async function commonsFromCategory(category: string): Promise<string | null> {
  const data = await json<{
    query?: { categorymembers?: { title: string }[] };
  }>(
    `https://commons.wikimedia.org/w/api.php?action=query&format=json&list=categorymembers&cmtype=file` +
      `&cmlimit=20&cmtitle=${encodeURIComponent(`Category:${category}`)}`,
  );
  for (const m of data.query?.categorymembers ?? []) {
    const title = m.title.replace(/^File:/, '');
    if (NOT_A_PORTRAIT.test(title)) continue;
    if (!/\.(jpe?g|png)$/i.test(title)) continue;
    return commonsFile(title);
  }
  return null;
}

async function fillPhotos(raw: RawSPlayer[], sportWords: RegExp, key: string, disambiguator: string) {
  const need = raw.filter((p) => !p.photo && p.gp > 0);
  if (!need.length) return;
  const photos = await wikiPhotos(need.map((p) => p.name), sportWords, key, disambiguator);
  let n = 0;
  for (const p of need) {
    const shot = photos.get(p.name);
    if (shot) {
      p.photo = shot.url;
      // Work out the crop here, where the photo's size is known for nothing. The app
      // used to measure it after the picture loaded, which never happened on the web
      // build: the dimensions it read come from a React Native event that the browser
      // does not provide, so every photo fell back to a centred square — the middle of
      // a standing player, which is his waist.
      if (shot.w > 0 && shot.h > 0) {
        const win = headWindow(shot.w, shot.h);
        p.focus = [Math.round(win.x), Math.round(win.y), Math.round(win.side), shot.w, shot.h];
      }
      n++;
    }
  }
  console.log(`  photos from Wikipedia: ${n} of ${need.length}`);

  // Whoever Wikipedia's infobox could not supply, try Wikidata and then Commons. Both
  // are a request or two per player, so a run takes a bounded bite and the rest keep
  // until the next one; a cache stops a miss being paid for twice in the same week.
  if (!sportWords.source.includes('football')) return;
  const stillMissing = need.filter((p) => !p.photo).sort((a, b) => b.gp - a.gp);
  if (!stillMissing.length) return;
  // v3: v2 was filled under a rule that accepted any file whose title held the name,
  // which is how a different Juan Iglesias and a scan of a signature got in.
  const extraFile = join(CACHE, `sports-photos-extra-v3-${key}.json`);
  let extra: Record<string, { url: string | null; at: number }> = {};
  try {
    extra = JSON.parse(await readFile(extraFile, 'utf8'));
  } catch {
    // first run
  }
  const RETRY = 5 * 86_400_000;
  const todo = stillMissing.filter((p) => !extra[p.name] || (!extra[p.name].url && Date.now() - extra[p.name].at > RETRY));
  let found = 0;
  let asked = 0;
  /**
   * "Nobody has a photo of him" and "Wikimedia would not answer me" are different
   * answers, and only the first is worth remembering. Writing a rate-limited request
   * down as a miss is how the Wikipedia cache came to be full of wrong nulls, and doing
   * it again here would bury each player for five days over a 429.
   */
  const lookUp = async (name: string): Promise<{ answered: true; url: string | null } | { answered: false }> => {
    try {
      const { url, category } = await wikidataPhoto(name);
      if (url) return { answered: true, url };
      if (category) return { answered: true, url: await commonsFromCategory(category) };
      return { answered: true, url: null };
    } catch (err) {
      const rateLimited = String(err).includes('429');
      if (!rateLimited) console.warn(`  ! photo ${name}: ${err instanceof Error ? err.message : err}`);
      return { answered: false };
    }
  };
  // Most-played first, so the players anybody actually looks at are served first, and
  // slowly: this is somebody else's free API and a build has all the time in the world.
  // A run takes a small bite and the rest keep until the next one.
  for (const p of todo.slice(0, 40)) {
    const result = await lookUp(p.name);
    if (!result.answered) {
      console.warn('  ! photo lookups rate-limited; stopping early and keeping the rest for next run');
      break;
    }
    asked++;
    extra[p.name] = { url: result.url, at: Date.now() };
    if (result.url) found++;
    await new Promise((r) => setTimeout(r, 1100));
  }
  for (const p of stillMissing) {
    const hit = extra[p.name]?.url;
    if (hit) p.photo = hit;
  }
  await mkdir(CACHE, { recursive: true });
  await writeFile(extraFile, JSON.stringify(extra));
  const total = raw.filter((x) => x.photo).length;
  console.log(`  photos from Wikidata/Commons: ${found} of ${asked} asked, ${total} of ${raw.length} players now have one`);
}

// ---------- News ----------

interface EspnNews {
  articles?: { headline: string; description?: string; published?: string; links?: { web?: { href?: string } }; byline?: string }[];
}

async function sportNews(b: Built, players: { id: string; name: string; team: string | null }[]): Promise<{ items: SNews[]; sources: SportData['sources'] }> {
  const sources: SportData['sources'] = [];
  const items: SNews[] = [];
  // A sport with no ESPN path takes none of its news from ESPN.
  const espn = b.news.espn
    ? await soft(`espn news ${b.news.espn}`, null, () => json<EspnNews>(`https://site.api.espn.com/apis/site/v2/sports/${b.news.espn}/news?limit=50`))
    : null;
  if (b.news.espn) sources.push({ name: 'ESPN', ok: !!espn, items: espn?.articles?.length ?? 0 });
  for (const a of espn?.articles ?? []) {
    const url = a.links?.web?.href;
    if (!url) continue;
    items.push({ id: url, source: 'ESPN', title: a.headline, summary: a.description ?? '', url, at: a.published ? Date.parse(a.published) : 0, playerIds: [] });
  }
  for (const feed of b.news.rss) {
    const parsed = await soft(`${feed.name} ${feed.url}`, null, async () => parseFeed(await text(feed.url), feed.name, feed.name));
    sources.push({ name: feed.name, ok: !!parsed, items: parsed?.length ?? 0 });
    for (const p of parsed ?? []) items.push({ id: p.url, source: feed.name, title: p.title, summary: p.summary.slice(0, 400), url: p.url, at: p.publishedAt, playerIds: [] });
  }
  // Match full names only; last names alone hit too many wrong players.
  const names = new Map<string, string>();
  for (const p of players) {
    const key = normalizeText(p.name).replace(/ (jr|sr|ii|iii|iv|v) $/, ' ');
    if (key.trim().split(' ').length >= 2 && !names.has(key)) names.set(key, p.id);
  }
  const seen = new Set<string>();
  const out: SNews[] = [];
  for (const it of items.sort((a, b2) => b2.at - a.at)) {
    const key = normalizeText(it.title);
    if (seen.has(it.url) || seen.has(key)) continue;
    seen.add(it.url);
    seen.add(key);
    const hay = normalizeText(`${it.title} ${it.summary}`);
    for (const [n, id] of names) if (hay.includes(n)) it.playerIds.push(id);
    out.push(it);
  }
  return { items: out.slice(0, 120), sources };
}

// ---------- Main ----------

const BUILDERS: Record<Exclude<SportId, 'nfl'>, () => Promise<Built>> = {
  cfb,
  nba,
  wnba,
  nhl,
  mlb,
  epl,
  laliga: () => espnSoccer('laliga'),
  seriea: () => espnSoccer('seriea'),
  bundesliga: () => espnSoccer('bundesliga'),
  ligue1: () => espnSoccer('ligue1'),
  mls: () => espnSoccer('mls'),
};

async function buildOne(id: Exclude<SportId, 'nfl'>) {
  const started = Date.now();
  const b = await BUILDERS[id]();
  const sport = SPORTS[id];
  const offseason = b.phase !== 'in season';
  // Photos for players the main source has none for; the app shows a silhouette otherwise.
  // College football used to take its headshots from ESPN, so this pass skipped it.
  // ESPN is gone, and skipping left all twelve hundred players faceless. Wikipedia has
  // a photo for about a quarter of the ones anybody looks at — the rest fall back to
  // initials, which is honest and beats a wall of identical silhouettes.
  const photoWords =
    id === 'cfb'
      ? /american football|college football/i
      : sport.group === 'Soccer'
        ? /football|soccer/i
        : sport.group === 'Basketball'
          ? /basketball/i
          : sport.group === 'Hockey'
            ? /hockey/i
            : /baseball/i;
  await fillPhotos(b.raw, photoWords, id, id === 'cfb' ? 'American football' : 'footballer');
  // Where each face sits in its photo, so the app frames heads instead of guessing from
  // the image's proportions. Cached forever per photo; a few hundred new ones per run.
  if (sport.photoAlign === 'head' && sport.detectFaces !== false) {
    await soft(`${id} photo framing`, undefined, () => fillFocus(b.raw, CACHE, 400));
  }
  const players = projectPlayers(b.raw, {
    sport, offseason, seasonGames: b.seasonGames, teamGames: b.teamGames, week: b.week, maxGames: b.maxGames, gamesLeftByTeam: b.gamesLeftByTeam,
    // Healthy regulars play every game, except where rotation is real: goalies, pitchers, soccer.
    regulars: b.regulars ?? ((pos) => sport.group === 'Basketball' || sport.group === 'Football' || (sport.group === 'Hockey' && pos !== 'G') || (sport.group === 'Baseball' && pos !== 'SP' && pos !== 'RP')),
  })
    // Keep the pool to players who matter in fantasy. A thousand is the floor worth
    // publishing: deep leagues, two-quarterback formats and waiver digging all reach
    // past the first few hundred, and every value here is already rounded, so the extra
    // rows cost little once the file is served gzipped.
    .filter((p, i) => i < PUBLISHED_PLAYER_CAP && (p.gp > 0 || p.week.proj > 0));
  const news = await sportNews(b, players);
  const played = Object.values(b.teamGames).sort((a, c) => a - c);
  const median = played.length ? played[Math.floor(played.length / 2)] : 0;
  const data: SportData = {
    sport: id,
    generatedAt: new Date().toISOString(),
    season: b.season,
    phase: b.phase,
    periodLabel: sport.periodLabel,
    gamesLeft: offseason ? b.seasonGames : Math.max(0, b.seasonGames - median),
    players,
    news: news.items,
    sources: [...b.sources, ...news.sources],
  };
  await writeFile(join(OUT, `${id}.json`), JSON.stringify(data));

  // Who took these photographs. Almost all are CC-BY or CC-BY-SA, which are free to use
  // and require the photographer to be named, so the app ships the credits alongside the
  // pictures. Kept in a file of its own: it is only read on the screen that shows it.
  await soft(`${id} photo credits`, undefined, async () => {
    const credits = await fetchCredits(players.map((p) => p.photo).filter((u): u is string => !!u), CACHE);
    const byUrl: Record<string, { artist: string; licence: string; licenceUrl: string | null; page: string }> = {};
    for (const [url, c] of credits) byUrl[url] = c;
    await writeFile(join(OUT, `credits-${id}.json`), JSON.stringify({ generatedAt: new Date().toISOString(), credits: byUrl }));
    console.log(`  photo credits: ${credits.size} of ${players.filter((p) => p.photo).length} photos attributed`);
  });
  console.log(`  ${id}: ${players.length} players, ${news.items.length} news, ${b.phase}, ${Object.keys(b.week).length} teams playing this week (${((Date.now() - started) / 1000).toFixed(1)}s)`);
}

async function main() {
  await mkdir(OUT, { recursive: true });
  console.log('Building Fantasy Scout data for other sports…');
  // Only the sports the app actually offers. A sport switched off in ACTIVE_SPORTS is
  // not fetched at all: the point of switching it off was to stop reaching for data
  // this project has no licence to take, and a build that keeps fetching it hourly
  // while the app hides the result would have missed the point entirely.
  const ids = (Object.keys(BUILDERS) as Exclude<SportId, 'nfl'>[])
    .filter((id) => ACTIVE_SPORTS.includes(id))
    .filter((id) => !ONLY || ONLY.includes(id));
  const archived = (Object.keys(BUILDERS) as SportId[]).filter((id) => !ACTIVE_SPORTS.includes(id));
  if (archived.length) console.log(`  archived, not fetched: ${archived.join(', ')}`);
  const failed: string[] = [];
  const rescued: string[] = [];
  await pool(ids, 4, async (id) => {
    try {
      await buildOne(id);
    } catch (err) {
      failed.push(id);
      console.warn(`  ! ${id} failed: ${err instanceof Error ? err.stack : err}`);
      // Keep what the site already has rather than leaving the sport empty.
      const live = process.env.LIVE_SITE;
      if (live) {
        await soft(`${id} keep live copy`, null, async () => {
          const body = await text(`${live}/data/sports/${id}.json`);
          await writeFile(join(OUT, `${id}.json`), body);
          rescued.push(id);
          console.log(`  ${id}: kept the live copy`);
        });
      }
    }
  });
  await writeFile(join(OUT, 'index.json'), JSON.stringify({ generatedAt: new Date().toISOString(), failed }));
  // Failing the job here fails the whole deploy, NFL and the rest of the site with it.
  // That was a fair trade when this script built ten sports and a total failure meant
  // something was badly wrong; now that it builds one, a single sport's bad afternoon
  // would take the site down with it. So stop only when a sport is both broken and
  // unrecoverable, leaving nothing at all to serve for it.
  const lost = failed.filter((id) => !rescued.includes(id));
  if (lost.length === ids.length && ids.length > 0) {
    console.error(`  ! every sport failed with no copy to fall back on: ${lost.join(', ')}`);
    process.exit(1);
  }
  if (failed.length) console.log(`  finished with ${failed.length} failed, ${rescued.length} kept from the live site`);
}

main();
