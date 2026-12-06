/**
 * League sync for the Report Card: reads every roster (and the draft, when available)
 * from Sleeper or ESPN, or matches a pasted roster from any other site.
 */
import { normalizeText } from './newsParse.ts';
import type { DraftPick, LeagueTeam } from './reportCard.ts';
import { loadFantrax, makeMatcher, type RemoteLeague } from './platforms.ts';
import { presetFromRec, slotsFromRosterPositions } from './scoring.ts';
import type { LeagueSettings, Player, Slot } from './types.ts';

export interface SyncedLeague {
  source: 'sleeper' | 'espn' | 'fantrax';
  /** Set when this came from a draft link: the teams are the rosters as drafted. */
  draftOnly?: boolean;
  leagueId: string;
  season: string;
  name: string;
  settings: LeagueSettings;
  teams: (LeagueTeam & { ownerId?: string; ownerIds?: string[]; draftSlot?: number })[];
  picks: DraftPick[];
  /** When the draft started (ms), so the report can say which draft it used. */
  draftDate?: number | null;
}

async function getJson<T>(url: string): Promise<T> {
  const res = await fetch(url);
  if (!res.ok) throw new Error(`Request failed (${res.status})`);
  return (await res.json()) as T;
}

// ---------- Sleeper ----------

interface SleeperLeagueRaw {
  league_id: string;
  /** The league's main draft. */
  draft_id?: string;
  name: string;
  season: string;
  total_rosters: number;
  roster_positions: string[];
  scoring_settings: Record<string, number>;
}
interface SleeperRoster {
  roster_id: number;
  owner_id: string | null;
  co_owners?: string[] | null;
  players: string[] | null;
}
interface SleeperUserRaw {
  user_id: string;
  display_name: string;
  metadata?: { team_name?: string };
}
interface SleeperDraftPick {
  player_id: string;
  roster_id: number | string | null;
  picked_by: string;
  round: number;
  pick_no: number;
  draft_slot?: number;
}
interface SleeperDraft {
  draft_id: string;
  status: string;
  start_time?: number | null;
  season?: string;
  /** Draft slot ("1".."12") → roster that owns that slot. */
  slot_to_roster_id?: Record<string, number | null> | null;
  league_id?: string | null;
  type?: string;
  sport?: string;
  draft_order?: Record<string, number> | null;
  settings?: { teams?: number; rounds?: number } & Record<string, number | undefined>;
  metadata?: { name?: string; scoring_type?: string };
}
interface SleeperTradedPick {
  round: number;
  /** The slot's original roster. */
  roster_id: number;
  /** The roster that owns the pick now. */
  owner_id: number;
}

/**
 * Which roster made each pick. Sleeper records the roster that owned the pick on the
 * pick itself (traded picks included); the draft order (slot → roster, adjusted for
 * traded picks) and the user who clicked are fallbacks for older drafts.
 */
export function assignPicks(
  raw: SleeperDraftPick[],
  slotToRoster: Record<string, number | null> | null | undefined,
  traded: SleeperTradedPick[],
  rosterByOwner: Map<string | undefined, string>,
  knownTeams?: Set<string>,
): DraftPick[] {
  const tradedTo = new Map(traded.map((t) => [`${t.round}|${t.roster_id}`, t.owner_id]));
  return raw
    .map((p) => {
      let teamId: string | undefined;
      const own = p.roster_id != null && p.roster_id !== '' ? String(p.roster_id) : undefined;
      if (own && (!knownTeams || knownTeams.has(own))) teamId = own;
      const slotRoster = p.draft_slot != null ? slotToRoster?.[String(p.draft_slot)] : undefined;
      if (!teamId && slotRoster != null) teamId = String(tradedTo.get(`${p.round}|${slotRoster}`) ?? slotRoster);
      teamId ??= rosterByOwner.get(p.picked_by);
      teamId ??= own;
      return { playerId: p.player_id, teamId: teamId ?? '', round: p.round, pickNo: p.pick_no, slot: p.draft_slot };
    })
    .filter((p) => p.teamId && p.playerId);
}

/** The draft board column a team drafted from: the slot most of its picks came from. */
export function mainSlot(picks: DraftPick[], teamId: string): number | undefined {
  const count = new Map<number, number>();
  for (const p of picks) if (p.teamId === teamId && p.slot != null) count.set(p.slot, (count.get(p.slot) ?? 0) + 1);
  return [...count.entries()].sort((a, b) => b[1] - a[1])[0]?.[0];
}

/** Every user who manages a roster: the owner and any co-owners. */
function ownersOf(r: SleeperRoster): string[] {
  return [r.owner_id, ...(r.co_owners ?? [])].filter((x): x is string => !!x);
}

/** Lineup slots from a draft's settings (slots_qb, slots_flex, …). */
function slotsFromDraft(settings: SleeperDraft['settings']): Partial<Record<Slot, number>> {
  const map: Record<string, Slot> = { qb: 'QB', rb: 'RB', wr: 'WR', te: 'TE', k: 'K', def: 'DEF', flex: 'FLEX', super_flex: 'SUPER_FLEX', bn: 'BN' };
  const slots: Partial<Record<Slot, number>> = {};
  for (const [k, slot] of Object.entries(map)) {
    const n = settings?.[`slots_${k}`];
    if (n) slots[slot] = n;
  }
  return Object.keys(slots).length ? slots : { QB: 1, RB: 2, WR: 2, TE: 1, FLEX: 1, K: 1, DEF: 1, BN: 6 };
}

/** Pulls the draft ID out of a Sleeper draft link (sleeper.com/draft/nfl/123…) or a bare ID. */
export function sleeperDraftId(input: string): string | null {
  const fromUrl = input.match(/draft\/[a-z]+\/(\d{6,})/i);
  if (fromUrl) return fromUrl[1];
  const digits = input.trim().match(/^\d{6,}$/);
  return digits ? digits[0] : null;
}

/**
 * Loads one Sleeper draft from its link, league draft or mock draft. Each team is the
 * roster exactly as drafted, so the grade is about the draft, not later trades.
 */
export async function loadSleeperDraft(input: string): Promise<SyncedLeague> {
  const draftId = sleeperDraftId(input);
  if (!draftId) throw new SyncError('Paste your Sleeper draft link, like sleeper.com/draft/nfl/1234567890.');
  const base = 'https://api.sleeper.app/v1';
  const [draft, raw, traded] = await Promise.all([
    getJson<SleeperDraft>(`${base}/draft/${draftId}`).catch(() => {
      throw new SyncError("Sleeper couldn't find that draft. Check the link.");
    }),
    getJson<SleeperDraftPick[]>(`${base}/draft/${draftId}/picks`).catch(() => []),
    getJson<SleeperTradedPick[]>(`${base}/draft/${draftId}/traded_picks`).catch(() => []),
  ]);
  if (!raw.length) throw new SyncError('That draft has no picks yet.');

  let league: SleeperLeagueRaw | null = null;
  let rosters: SleeperRoster[] = [];
  let users: SleeperUserRaw[] = [];
  if (draft.league_id && draft.league_id !== '0') {
    [league, rosters, users] = await Promise.all([
      getJson<SleeperLeagueRaw>(`${base}/league/${draft.league_id}`).catch(() => null),
      getJson<SleeperRoster[]>(`${base}/league/${draft.league_id}/rosters`).catch(() => []),
      getJson<SleeperUserRaw[]>(`${base}/league/${draft.league_id}/users`).catch(() => []),
    ]);
  }
  const userById = new Map(users.map((u) => [u.user_id, u]));
  const nameOf = (userId?: string | null) => {
    const u = userId ? userById.get(userId) : undefined;
    return u?.metadata?.team_name || u?.display_name;
  };

  let picks: DraftPick[];
  const teamMeta = new Map<string, { name: string; ownerIds: string[] }>();
  if (rosters.length) {
    const known = new Set(rosters.map((r) => String(r.roster_id)));
    const rosterByOwner = new Map<string | undefined, string>();
    for (const r of rosters) for (const o of ownersOf(r)) rosterByOwner.set(o, String(r.roster_id));
    picks = assignPicks(raw, draft.slot_to_roster_id, traded, rosterByOwner, known);
    for (const r of rosters) teamMeta.set(String(r.roster_id), { name: nameOf(r.owner_id) ?? `Team ${r.roster_id}`, ownerIds: ownersOf(r) });
  } else {
    // Mock draft: one team per draft slot.
    picks = raw.map((p) => ({ playerId: p.player_id, teamId: String(p.draft_slot ?? ''), round: p.round, pickNo: p.pick_no })).filter((p) => p.teamId && p.playerId);
    const slotOwner = new Map(Object.entries(draft.draft_order ?? {}).map(([u, slot]) => [String(slot), u]));
    for (const id of new Set(picks.map((p) => p.teamId))) {
      const by = slotOwner.get(id) ?? raw.find((p) => String(p.draft_slot) === id)?.picked_by;
      teamMeta.set(id, { name: `Slot ${id}`, ownerIds: by ? [by] : [] });
    }
  }
  const teamIds = [...new Set(picks.map((p) => p.teamId))].sort((a, b) => Number(a) - Number(b));
  const teams = teamIds.map((id) => ({
    id,
    name: teamMeta.get(id)?.name ?? `Team ${id}`,
    ownerId: teamMeta.get(id)?.ownerIds[0],
    ownerIds: teamMeta.get(id)?.ownerIds ?? [],
    playerIds: picks.filter((p) => p.teamId === id).sort((a, b) => a.pickNo - b.pickNo).map((p) => p.playerId),
  }));
  const name = draft.metadata?.name || league?.name || 'Sleeper draft';
  return {
    source: 'sleeper',
    draftOnly: true,
    leagueId: draft.league_id ?? draftId,
    season: draft.season ?? league?.season ?? '',
    name,
    settings: {
      name,
      leagueId: draft.league_id ?? null,
      teams: draft.settings?.teams ?? teams.length,
      slots: league?.roster_positions?.length ? slotsFromRosterPositions(league.roster_positions) : slotsFromDraft(draft.settings),
      scoringPreset: league ? presetFromRec(league.scoring_settings?.rec) : draft.metadata?.scoring_type === 'std' ? 'std' : draft.metadata?.scoring_type?.includes('half') ? 'half' : 'ppr',
      customScoring: league?.scoring_settings ?? null,
    },
    teams,
    picks,
    draftDate: draft.start_time ?? null,
  };
}

interface SleeperTx {
  type: string;
  status: string;
  created: number;
  adds?: Record<string, number> | null;
  drops?: Record<string, number> | null;
}

/**
 * Who had each player right after the draft. Starts from today's rosters and undoes
 * every recorded transaction (trades, waivers, free agents) back to the end of the
 * draft. A pick traded away during the draft shows up here even when Sleeper's draft
 * board still credits the team that made the pick.
 */
export function ownersAfterDraft(current: Map<string, string>, txs: SleeperTx[], draftEnd: number): Map<string, string> {
  const owner = new Map(current);
  const done = txs.filter((t) => t.status === 'complete' && t.created > draftEnd).sort((a, b) => b.created - a.created);
  for (const t of done) {
    const players = new Set([...Object.keys(t.adds ?? {}), ...Object.keys(t.drops ?? {})]);
    for (const p of players) {
      const from = t.drops?.[p];
      if (from != null) owner.set(p, String(from));
      else owner.delete(p);
    }
  }
  return owner;
}

/** Moves each drafted player to the team that actually got him after the draft. */
export function applyDraftOwners(picks: DraftPick[], after: Map<string, string>, known: Set<string>): DraftPick[] {
  return picks.map((p) => {
    const real = after.get(p.playerId);
    return real && known.has(real) && real !== p.teamId ? { ...p, teamId: real, boardTeamId: p.teamId } : p;
  });
}

export async function loadSleeperLeague(leagueId: string): Promise<SyncedLeague> {
  const base = 'https://api.sleeper.app/v1';
  const [league, rosters, users, drafts] = await Promise.all([
    getJson<SleeperLeagueRaw>(`${base}/league/${leagueId}`),
    getJson<SleeperRoster[]>(`${base}/league/${leagueId}/rosters`),
    getJson<SleeperUserRaw[]>(`${base}/league/${leagueId}/users`),
    getJson<SleeperDraft[]>(`${base}/league/${leagueId}/drafts`).catch(() => []),
  ]);
  const userById = new Map(users.map((u) => [u.user_id, u]));
  const teams = rosters.map((r) => {
    const u = r.owner_id ? userById.get(r.owner_id) : undefined;
    return {
      id: String(r.roster_id),
      ownerId: r.owner_id ?? undefined,
      ownerIds: ownersOf(r),
      name: u?.metadata?.team_name || u?.display_name || `Team ${r.roster_id}`,
      playerIds: r.players ?? [],
    };
  });
  let picks: DraftPick[] = [];
  let draftDate: number | null = null;
  // The league's own main draft first; otherwise its latest completed one.
  const chosen =
    drafts.find((d) => d.draft_id === league.draft_id && d.status === 'complete') ??
    [...drafts].filter((d) => d.status === 'complete').sort((a, b) => (b.start_time ?? 0) - (a.start_time ?? 0))[0];
  if (chosen) {
    const [detail, raw, traded] = await Promise.all([
      getJson<SleeperDraft>(`${base}/draft/${chosen.draft_id}`).catch(() => chosen),
      getJson<SleeperDraftPick[]>(`${base}/draft/${chosen.draft_id}/picks`).catch(() => []),
      getJson<SleeperTradedPick[]>(`${base}/draft/${chosen.draft_id}/traded_picks`).catch(() => []),
    ]);
    const rosterByOwner = new Map<string | undefined, string>();
    for (const t of teams) for (const o of t.ownerIds) rosterByOwner.set(o, t.id);
    const known = new Set(teams.map((t) => t.id));
    picks = assignPicks(raw, detail.slot_to_roster_id, traded, rosterByOwner, known);
    // Follow every transaction since the draft to see who really got each player.
    const draftEnd = (detail as SleeperDraft & { last_picked?: number }).last_picked ?? 0;
    if (draftEnd) {
      const weeks = await Promise.all(
        Array.from({ length: 19 }, (_, w) => getJson<SleeperTx[]>(`${base}/league/${leagueId}/transactions/${w}`).catch(() => [] as SleeperTx[])),
      );
      const current = new Map<string, string>();
      for (const t of teams) for (const p of t.playerIds) current.set(p, t.id);
      picks = applyDraftOwners(picks, ownersAfterDraft(current, weeks.flat(), draftEnd), known);
    }
    for (const t of teams) (t as { draftSlot?: number }).draftSlot = mainSlot(picks, t.id);
    draftDate = detail.start_time ?? chosen.start_time ?? null;
  }
  return {
    source: 'sleeper',
    leagueId,
    season: league.season,
    name: league.name,
    settings: {
      name: league.name,
      leagueId,
      teams: league.total_rosters || teams.length,
      slots: slotsFromRosterPositions(league.roster_positions ?? []),
      scoringPreset: presetFromRec(league.scoring_settings?.rec),
      customScoring: league.scoring_settings ?? null,
    },
    teams,
    picks,
    draftDate,
  };
}

// ---------- ESPN (public leagues) ----------

const ESPN_TEAMS: Record<number, string> = {
  1: 'ATL', 2: 'BUF', 3: 'CHI', 4: 'CIN', 5: 'CLE', 6: 'DAL', 7: 'DEN', 8: 'DET', 9: 'GB', 10: 'TEN', 11: 'IND',
  12: 'KC', 13: 'LV', 14: 'LAR', 15: 'MIA', 16: 'MIN', 17: 'NE', 18: 'NO', 19: 'NYG', 20: 'NYJ', 21: 'PHI',
  22: 'ARI', 23: 'PIT', 24: 'LAC', 25: 'SF', 26: 'SEA', 27: 'TB', 28: 'WAS', 29: 'CAR', 30: 'JAX', 33: 'BAL', 34: 'HOU',
};
const ESPN_POS: Record<number, string> = { 1: 'QB', 2: 'RB', 3: 'WR', 4: 'TE', 5: 'K', 16: 'DEF' };
const ESPN_SLOTS: Record<string, Slot> = { '0': 'QB', '2': 'RB', '4': 'WR', '6': 'TE', '7': 'SUPER_FLEX', '16': 'DEF', '17': 'K', '20': 'BN', '23': 'FLEX' };

interface EspnPlayer {
  id: number;
  fullName: string;
  defaultPositionId: number;
  proTeamId: number;
}
interface EspnTeam {
  id: number;
  name?: string;
  location?: string;
  nickname?: string;
  roster?: { entries?: { playerPoolEntry?: { player?: EspnPlayer } }[] };
}
interface EspnLeagueRaw {
  settings?: {
    name?: string;
    size?: number;
    rosterSettings?: { lineupSlotCounts?: Record<string, number> };
    scoringSettings?: { scoringItems?: { statId: number; points: number }[] };
  };
  teams?: EspnTeam[];
  draftDetail?: { picks?: { playerId: number; teamId: number; roundId: number; overallPickNumber: number }[] };
}

export class SyncError extends Error {}

/** Accepts a league ID or a pasted ESPN league URL. */
export function espnLeagueId(input: string): string | null {
  const fromUrl = input.match(/leagueId=(\d+)/i);
  if (fromUrl) return fromUrl[1];
  const digits = input.trim().match(/^\d{3,}$/);
  return digits ? digits[0] : null;
}

function playerKey(name: string, pos: string) {
  return `${pos}|${normalizeText(name).replace(/ (jr|sr|ii|iii|iv|v) $/, ' ').trim()}`;
}

export async function loadEspnLeague(input: string, season: string, players: Record<string, Player>): Promise<SyncedLeague> {
  const leagueId = espnLeagueId(input);
  if (!leagueId) throw new SyncError('Enter your ESPN league ID: the number after "leagueId=" in your league\'s web address.');
  const url = `https://lm-api-reads.fantasy.espn.com/apis/v3/games/ffl/seasons/${season}/segments/0/leagues/${leagueId}?view=mTeam&view=mRoster&view=mSettings&view=mDraftDetail`;
  let raw: EspnLeagueRaw;
  try {
    const res = await fetch(url);
    if (res.status === 401 || res.status === 403) throw new SyncError('private');
    if (!res.ok) throw new SyncError(`ESPN answered ${res.status}.`);
    raw = (await res.json()) as EspnLeagueRaw;
  } catch (err) {
    if (err instanceof SyncError && err.message !== 'private') throw err;
    throw new SyncError(
      "ESPN didn't let Fantasy Scout read this league. ESPN only shares leagues that are set to public: in ESPN, open League → Settings → Basic Settings and turn on \"Make League Viewable to Public\", then try again. Or use \"Other site\" and paste your roster.",
    );
  }

  const index = new Map<string, string>();
  for (const p of Object.values(players)) {
    if (p.pos === 'DEF') index.set(`DEF|${p.id}`, p.id);
    else if (!index.has(playerKey(p.name, p.pos)) || (p.team && players[index.get(playerKey(p.name, p.pos))!]?.team == null)) index.set(playerKey(p.name, p.pos), p.id);
  }
  const espnToSleeper = new Map<number, string>();
  const mapPlayer = (ep: EspnPlayer): string | undefined => {
    const pos = ESPN_POS[ep.defaultPositionId];
    if (!pos) return undefined;
    const id = pos === 'DEF' ? index.get(`DEF|${ESPN_TEAMS[ep.proTeamId]}`) : index.get(playerKey(ep.fullName, pos));
    if (id) espnToSleeper.set(ep.id, id);
    return id;
  };

  const teams = (raw.teams ?? []).map((t) => ({
    id: String(t.id),
    name: t.name || `${t.location ?? ''} ${t.nickname ?? ''}`.trim() || `Team ${t.id}`,
    playerIds: (t.roster?.entries ?? [])
      .map((e) => e.playerPoolEntry?.player)
      .filter((p): p is EspnPlayer => !!p)
      .map(mapPlayer)
      .filter((id): id is string => !!id),
  }));
  if (!teams.length) throw new SyncError("ESPN returned no teams for this league. Check the league ID and season.");

  const slots: Partial<Record<Slot, number>> = {};
  for (const [k, n] of Object.entries(raw.settings?.rosterSettings?.lineupSlotCounts ?? {})) {
    const slot = ESPN_SLOTS[k];
    if (slot && n) slots[slot] = (slots[slot] ?? 0) + n;
  }
  const rec = raw.settings?.scoringSettings?.scoringItems?.find((i) => i.statId === 53)?.points;
  const name = raw.settings?.name ?? `ESPN league ${leagueId}`;
  const picks: DraftPick[] = (raw.draftDetail?.picks ?? [])
    .map((p) => ({ playerId: espnToSleeper.get(p.playerId) ?? '', teamId: String(p.teamId), round: p.roundId, pickNo: p.overallPickNumber }))
    .filter((p) => p.playerId);

  return {
    source: 'espn',
    leagueId,
    season,
    name,
    settings: {
      name,
      leagueId: null,
      teams: raw.settings?.size ?? teams.length,
      slots: Object.keys(slots).length ? slots : { QB: 1, RB: 2, WR: 2, TE: 1, FLEX: 1, K: 1, DEF: 1, BN: 6 },
      scoringPreset: presetFromRec(rec),
      customScoring: null,
    },
    teams,
    picks,
  };
}

// ---------- Any site: paste a roster ----------

/**
 * Finds players in text copied from any fantasy app: one player per line, with or
 * without positions, teams and stats around the name. Defenses match by team name.
 */
export function matchRosterText(text: string, players: Record<string, Player>): { ids: string[]; unmatched: string[] } {
  const names = Object.values(players)
    .filter((p) => p.pos !== 'DEF' && p.team)
    .map((p) => ({ p, key: normalizeText(p.name).replace(/ (jr|sr|ii|iii|iv|v) $/, ' ') }))
    .sort((a, b) => b.key.length - a.key.length || a.p.rank - b.p.rank);
  const defenses = Object.values(players).filter((p) => p.pos === 'DEF');
  const ids: string[] = [];
  const unmatched: string[] = [];
  for (const line of text.split(/\r?\n/)) {
    const hay = normalizeText(line);
    if (hay.trim().length < 3) continue;
    const hit = names.find((n) => hay.includes(n.key));
    let id = hit?.p.id;
    if (!id && /\b(d st|dst|def|defense)\b/.test(hay)) {
      id = defenses.find((d) => hay.includes(` ${d.id.toLowerCase()} `) || hay.includes(normalizeText(d.name.split(' ').pop() ?? '')))?.id;
    }
    if (id && !ids.includes(id)) ids.push(id);
    else if (!id) unmatched.push(line.trim());
  }
  return { ids, unmatched };
}

// ---------- Fantrax (and any names-based league) ----------

/** Turns a league read by player names into our NFL player ids. */
export function remoteToSynced(r: RemoteLeague, players: Record<string, Player>): SyncedLeague {
  const pool = Object.values(players).filter((p) => p.pos !== 'DEF');
  const match = makeMatcher(pool.map((p) => ({ id: p.id, name: p.name, team: p.team, rank: p.rank })));
  const teams = r.teams.map((t) => ({ id: t.id, name: t.name, playerIds: t.players.map(match).filter((id): id is string => !!id) }));
  const picks: DraftPick[] = r.picks
    .map((p) => ({ playerId: match(p.player) ?? '', teamId: p.teamId, round: p.round, pickNo: p.pickNo }))
    .filter((p) => p.playerId);
  return {
    source: r.platform === 'fantrax' ? 'fantrax' : 'espn',
    leagueId: r.leagueId,
    season: r.season,
    name: r.name,
    settings: {
      name: r.name,
      leagueId: null,
      teams: r.size,
      slots: { QB: 1, RB: 2, WR: 2, TE: 1, FLEX: 1, K: 1, DEF: 1, BN: 6 },
      scoringPreset: 'ppr',
      customScoring: null,
    },
    teams,
    picks,
    draftDate: r.draftDate ?? null,
  };
}

export async function loadFantraxNfl(input: string, players: Record<string, Player>): Promise<SyncedLeague> {
  return remoteToSynced(await loadFantrax('nfl', input), players);
}
