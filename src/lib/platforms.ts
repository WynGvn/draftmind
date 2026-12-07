/**
 * Every fantasy platform Fantasy Scout knows, and loaders for the ones whose data a
 * browser can read: Sleeper (in leagueSync), ESPN public leagues and Fantrax. The rest
 * (Yahoo, NFL Fantasy, CBS, Fleaflicker, MyFantasyLeague, FPL…) need a sign-in or block
 * other websites, so their rosters come in by copy and paste.
 */
import { normalizeText } from './newsParse.ts';
import type { SportId } from './sports.ts';

export type PlatformId = 'sleeper' | 'espn' | 'fantrax' | 'yahoo' | 'nflcom' | 'cbs' | 'fleaflicker' | 'mfl' | 'fpl' | 'underdog' | 'other';

export interface Platform {
  id: PlatformId;
  name: string;
  /** Sports this platform runs. */
  sports: SportId[];
  /** Sports Fantasy Scout can sync automatically (everything else: paste the roster). */
  sync: SportId[];
  /** How to find the league, or how to copy the roster. */
  help: string;
}

const ALL: SportId[] = ['nfl', 'cfb', 'nba', 'wnba', 'nhl', 'mlb', 'epl', 'laliga', 'seriea', 'bundesliga', 'ligue1', 'mls'];

export const PLATFORMS: Platform[] = [
  { id: 'sleeper', name: 'Sleeper', sports: ['nfl', 'nba'], sync: ['nfl', 'nba'], help: 'Enter your Sleeper username. No password needed.' },
  {
    id: 'espn', name: 'ESPN', sports: ['nfl', 'nba', 'wnba', 'nhl', 'mlb'], sync: ['nfl', 'nba', 'wnba', 'nhl', 'mlb'],
    help: 'Paste your league\'s web address from espn.com (it contains "leagueId="). The league must be viewable to the public: League → Settings → Basic Settings.',
  },
  {
    id: 'fantrax', name: 'Fantrax', sports: ['nfl', 'cfb', 'nba', 'nhl', 'mlb', 'epl', 'laliga', 'seriea', 'bundesliga', 'ligue1', 'mls'], sync: ['nfl', 'cfb', 'nba', 'nhl', 'mlb', 'epl', 'mls', 'laliga', 'seriea'],
    help: 'Paste your league\'s web address from fantrax.com (fantrax.com/fantasy/league/…).',
  },
  { id: 'yahoo', name: 'Yahoo', sports: ['nfl', 'nba', 'nhl', 'mlb'], sync: [], help: 'Yahoo requires a Yahoo sign-in for every request, so copy your roster: open My Team in Yahoo, select the player list, copy, and paste below.' },
  { id: 'nflcom', name: 'NFL Fantasy', sports: ['nfl'], sync: [], help: 'NFL Fantasy needs your NFL sign-in, so copy your roster from My Team and paste it below.' },
  { id: 'cbs', name: 'CBS', sports: ['nfl', 'nba', 'nhl', 'mlb'], sync: [], help: 'CBS needs your CBS sign-in, so copy your roster from your team page and paste it below.' },
  { id: 'fleaflicker', name: 'Fleaflicker', sports: ['nfl', 'nba', 'nhl', 'mlb'], sync: [], help: "Fleaflicker doesn't let other websites read leagues, so copy your roster from your team page and paste it below." },
  { id: 'mfl', name: 'MyFantasyLeague', sports: ['nfl'], sync: [], help: "MyFantasyLeague doesn't let other websites read leagues, so copy your roster and paste it below." },
  { id: 'fpl', name: 'Fantasy Premier League', sports: ['epl'], sync: [], help: "FPL doesn't let other websites read teams, so open Pick Team or Points, copy your 15 players and paste them below." },
  { id: 'underdog', name: 'Underdog', sports: ['nfl', 'cfb', 'nba', 'mlb'], sync: [], help: 'Copy your drafted team from Underdog and paste it below.' },
  { id: 'other', name: 'Other site', sports: ALL, sync: [], help: 'Copy your roster from any fantasy app and paste it below; one player per line works best.' },
];

export function platformsFor(sport: SportId): Platform[] {
  return PLATFORMS.filter((p) => p.sports.includes(sport));
}

export function canSync(platform: PlatformId, sport: SportId): boolean {
  return !!PLATFORMS.find((p) => p.id === platform)?.sync.includes(sport);
}

// ---------- Names-based leagues ----------

export interface RemotePlayer {
  name: string;
  pos?: string;
  team?: string;
}
export interface RemoteTeam {
  id: string;
  name: string;
  players: RemotePlayer[];
}
export interface RemoteLeague {
  platform: PlatformId;
  leagueId: string;
  season: string;
  name: string;
  size: number;
  teams: RemoteTeam[];
  picks: { teamId: string; round: number; pickNo: number; player: RemotePlayer }[];
  draftDate?: number | null;
}

export class ConnectError extends Error {}

async function getJson<T>(url: string, privateMsg?: string): Promise<T> {
  let res: Response;
  try {
    res = await fetch(url);
  } catch {
    throw new ConnectError(privateMsg ?? "Couldn't reach the league. Check your connection and try again.");
  }
  if (res.status === 401 || res.status === 403) throw new ConnectError(privateMsg ?? 'This league is private.');
  if (res.status === 404) throw new ConnectError("That league wasn't found. Check the link and the season.");
  if (!res.ok) throw new ConnectError(`The site answered ${res.status}.`);
  return (await res.json()) as T;
}

// ---------- ESPN (every sport) ----------

const ESPN_GAME: Partial<Record<SportId, string>> = { nfl: 'ffl', nba: 'fba', wnba: 'wfba', nhl: 'fhl', mlb: 'flb' };

export function espnLeagueIdFrom(input: string): string | null {
  return input.match(/leagueId=(\d+)/i)?.[1] ?? input.trim().match(/^\d{3,}$/)?.[0] ?? null;
}

interface EspnRaw {
  settings?: { name?: string; size?: number };
  teams?: {
    id: number;
    name?: string;
    location?: string;
    nickname?: string;
    roster?: { entries?: { playerPoolEntry?: { player?: { id: number; fullName: string } } }[] };
  }[];
  draftDetail?: { completeDate?: number; picks?: { playerId: number; teamId: number; roundId: number; overallPickNumber: number }[] };
}

/** ESPN seasons are named by the year they end in (2026-27 NBA is 2027). */
export function espnSeason(sport: SportId, season: string): string {
  const start = Number(season.slice(0, 4));
  return sport === 'nba' || sport === 'nhl' ? String(season.includes('-') ? start + 1 : start) : String(start);
}

export async function loadEspnAny(sport: SportId, input: string, season: string): Promise<RemoteLeague> {
  const game = ESPN_GAME[sport];
  if (!game) throw new ConnectError('ESPN fantasy does not run this sport.');
  const leagueId = espnLeagueIdFrom(input);
  if (!leagueId) throw new ConnectError('Paste your ESPN league link: the number after "leagueId=".');
  const year = espnSeason(sport, season);
  const raw = await getJson<EspnRaw>(
    `https://lm-api-reads.fantasy.espn.com/apis/v3/games/${game}/seasons/${year}/segments/0/leagues/${leagueId}?view=mTeam&view=mRoster&view=mSettings&view=mDraftDetail`,
    'ESPN only shares leagues that are viewable to the public. In ESPN: League → Settings → Basic Settings → "Make League Viewable to Public". Or paste your roster instead.',
  );
  const names = new Map<number, string>();
  const teams: RemoteTeam[] = (raw.teams ?? []).map((t) => ({
    id: String(t.id),
    name: t.name || `${t.location ?? ''} ${t.nickname ?? ''}`.trim() || `Team ${t.id}`,
    players: (t.roster?.entries ?? [])
      .map((e) => e.playerPoolEntry?.player)
      .filter((p): p is { id: number; fullName: string } => !!p)
      .map((p) => {
        names.set(p.id, p.fullName);
        return { name: p.fullName };
      }),
  }));
  if (!teams.length) throw new ConnectError('ESPN returned no teams. Check the link and that the league is public.');
  const picks = (raw.draftDetail?.picks ?? [])
    .filter((p) => names.has(p.playerId))
    .map((p) => ({ teamId: String(p.teamId), round: p.roundId, pickNo: p.overallPickNumber, player: { name: names.get(p.playerId)! } }));
  const name = raw.settings?.name ?? `ESPN league ${leagueId}`;
  return { platform: 'espn', leagueId, season: year, name, size: raw.settings?.size ?? teams.length, teams, picks, draftDate: raw.draftDetail?.completeDate ?? null };
}

// ---------- Fantrax ----------

const FANTRAX_SPORT: Partial<Record<SportId, string>> = { nfl: 'NFL', cfb: 'NCAAF', nba: 'NBA', nhl: 'NHL', mlb: 'MLB', epl: 'EPL', mls: 'MLS', laliga: 'LIGA', seriea: 'ITA' };

export function fantraxLeagueIdFrom(input: string): string | null {
  return input.match(/league\/([a-z0-9]{8,})/i)?.[1] ?? input.trim().match(/^[a-z0-9]{8,}$/i)?.[0] ?? null;
}

/** "Mahomes, Patrick" → "Patrick Mahomes". */
export function fantraxName(name: string): string {
  const [last, first] = name.split(',').map((s) => s.trim());
  return first ? `${first} ${last}` : name;
}

interface FantraxPlayerIds {
  [id: string]: { name: string; team?: string; position?: string };
}

export async function loadFantrax(sport: SportId, input: string): Promise<RemoteLeague> {
  const code = FANTRAX_SPORT[sport];
  if (!code) throw new ConnectError("Fantasy Scout can't read Fantrax leagues for this sport yet. Paste your roster instead.");
  const leagueId = fantraxLeagueIdFrom(input);
  if (!leagueId) throw new ConnectError('Paste your Fantrax league link (fantrax.com/fantasy/league/…).');
  const base = 'https://www.fantrax.com/fxea/general';
  const [info, rosters, ids, draft] = await Promise.all([
    getJson<Record<string, unknown>>(`${base}/getLeagueInfo?leagueId=${leagueId}`).catch(() => ({}) as Record<string, unknown>),
    getJson<Record<string, unknown>>(`${base}/getTeamRosters?leagueId=${leagueId}`),
    getJson<FantraxPlayerIds>(`${base}/getPlayerIds?sport=${code}`),
    getJson<Record<string, unknown>>(`${base}/getDraftResults?leagueId=${leagueId}`).catch(() => ({}) as Record<string, unknown>),
  ]);
  if ((rosters as { error?: { message?: string } }).error) throw new ConnectError("Fantrax couldn't find that league. Check the link.");
  const player = (id: string): RemotePlayer | null => {
    const p = ids[id];
    return p ? { name: fantraxName(p.name), pos: p.position, team: p.team } : null;
  };
  const rosterMap = ((rosters as { rosters?: Record<string, { teamName?: string; rosterItems?: { id: string }[] }> }).rosters ?? {}) as Record<
    string,
    { teamName?: string; rosterItems?: { id: string }[] }
  >;
  const teamInfo = ((info as { teamInfo?: Record<string, { name?: string }> }).teamInfo ?? {}) as Record<string, { name?: string }>;
  const teams: RemoteTeam[] = Object.entries(rosterMap).map(([id, r]) => ({
    id,
    name: r.teamName ?? teamInfo[id]?.name ?? `Team ${id}`,
    players: (r.rosterItems ?? []).map((it) => player(it.id)).filter((p): p is RemotePlayer => !!p),
  }));
  if (!teams.length) throw new ConnectError('Fantrax returned no rosters for that league.');
  const rawPicks = ((draft as { draftPicks?: { teamId: string; round: number; pick: number; playerId?: string }[] }).draftPicks ?? []) as {
    teamId: string;
    round: number;
    pick: number;
    playerId?: string;
  }[];
  const picks = rawPicks
    .filter((p) => p.playerId && player(p.playerId))
    .map((p) => ({ teamId: String(p.teamId), round: p.round, pickNo: p.pick, player: player(p.playerId!)! }));
  const name = (info as { leagueName?: string; name?: string }).leagueName ?? (info as { name?: string }).name ?? 'Fantrax league';
  return { platform: 'fantrax', leagueId, season: '', name, size: teams.length, teams, picks };
}

// ---------- Matching names to Fantasy Scout players ----------

export function nameKey(name: string): string {
  return normalizeText(name).replace(/ (jr|sr|ii|iii|iv|v) $/, ' ').trim();
}

/**
 * Matches platform players to our ids by full name; when two players share a name,
 * the same team wins, then the better-ranked player.
 */
export function makeMatcher<T extends { id: string; name: string; team: string | null; rank: number }>(players: T[]) {
  const byName = new Map<string, T[]>();
  for (const p of players) {
    const k = nameKey(p.name);
    byName.set(k, [...(byName.get(k) ?? []), p]);
  }
  return (rp: RemotePlayer): string | undefined => {
    const list = byName.get(nameKey(rp.name));
    if (!list?.length) return undefined;
    if (list.length === 1) return list[0].id;
    const sameTeam = list.find((p) => p.team && rp.team && p.team.toUpperCase() === rp.team.toUpperCase());
    return (sameTeam ?? [...list].sort((a, b) => a.rank - b.rank)[0]).id;
  };
}
