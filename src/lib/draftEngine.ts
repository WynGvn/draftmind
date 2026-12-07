import { isFootball, isSuperflex, leagueOf, rosterSize } from './scoring.ts';
import { eligibleSlots, slotOrder } from './sports.ts';
import type { LeagueSettings, Player, Position, RankedPlayer, Slot } from './types.ts';

/** Starter slots each position can fill in this league, most specific first. */
export function eligibleFor(s: LeagueSettings, pos: Position): Slot[] {
  return eligibleSlots(leagueOf(s), pos);
}

/**
 * How many players at each position the whole league is expected to start.
 *
 * Football keeps hand-tuned flex shares, because a FLEX spot goes to a running back or
 * a receiver far more often than to a tight end. Other sports split each flex slot
 * evenly between the positions that can fill it.
 */
export function leagueStarterDemand(s: LeagueSettings): Record<Position, number> {
  const n = s.teams;
  const slot = (k: Slot) => s.slots[k] ?? 0;
  if (isFootball(s)) {
    const flex = slot('FLEX');
    return {
      QB: n * (slot('QB') + slot('SUPER_FLEX') * 0.9),
      RB: n * (slot('RB') + flex * 0.45 + slot('WRRB_FLEX') * 0.5 + slot('SUPER_FLEX') * 0.04),
      WR: n * (slot('WR') + flex * 0.45 + slot('WRRB_FLEX') * 0.5 + slot('REC_FLEX') * 0.8 + slot('SUPER_FLEX') * 0.04),
      TE: n * (slot('TE') + flex * 0.1 + slot('REC_FLEX') * 0.2 + slot('SUPER_FLEX') * 0.02),
      K: n * slot('K'),
      DEF: n * slot('DEF'),
    };
  }
  const league = leagueOf(s);
  const sharers = new Map<Slot, number>();
  for (const pos of league.positions) {
    for (const sl of eligibleFor(s, pos)) sharers.set(sl, (sharers.get(sl) ?? 0) + 1);
  }
  const demand: Record<Position, number> = {};
  for (const pos of league.positions) {
    let starters = slot(pos);
    for (const sl of eligibleFor(s, pos)) {
      if (sl === pos) continue;
      starters += slot(sl) / Math.max(1, sharers.get(sl) ?? 1);
    }
    demand[pos] = n * starters;
  }
  return demand;
}

/**
 * Ranks players by value over replacement: projected points minus the points of the
 * best player at the same position who would not start in this league.
 */
export function rankPlayers(
  players: Player[],
  projOf: (id: string) => number,
  s: LeagueSettings,
  adpOf?: (id: string) => { adp: number; stdev: number } | undefined,
): RankedPlayer[] {
  const demand = leagueStarterDemand(s);
  const byPos = new Map<Position, number[]>();
  for (const p of players) {
    const list = byPos.get(p.pos) ?? [];
    list.push(projOf(p.id));
    byPos.set(p.pos, list);
  }
  const replacement = new Map<Position, number>();
  for (const [pos, list] of byPos) {
    list.sort((a, b) => b - a);
    const idx = Math.min(list.length - 1, Math.max(0, Math.round(demand[pos] ?? s.teams)));
    replacement.set(pos, list[idx] ?? 0);
  }
  return players
    .map((p) => {
      const proj = projOf(p.id);
      const adp = adpOf?.(p.id);
      return {
        ...p,
        proj,
        vor: Math.round((proj - (replacement.get(p.pos) ?? 0)) * 10) / 10,
        ...(adp ? { adp: adp.adp, adpStdev: adp.stdev } : {}),
      };
    })
    .sort((a, b) => b.vor - a.vor || b.proj - a.proj || a.rank - b.rank);
}

// ---------- Draft state ----------

export interface DraftPick {
  overall: number;
  round: number;
  team: number;
  playerId: string;
}

export interface DraftState {
  settings: LeagueSettings;
  userTeam: number;
  rounds: number;
  picks: DraftPick[];
}

/**
 * A fresh draft. `rounds` defaults to a full roster, and is worth capping when the
 * board is short: a league whose data source lists fewer players than the draft needs
 * would otherwise run out of players mid-draft.
 */
export function newDraft(settings: LeagueSettings, userTeam: number, rounds?: number): DraftState {
  return { settings, userTeam, rounds: Math.max(1, rounds ?? rosterSize(settings)), picks: [] };
}

/** Rounds a draft can actually fill from a board of this size. */
export function roundsForBoard(settings: LeagueSettings, boardSize: number): number {
  return Math.max(1, Math.min(rosterSize(settings), Math.floor(boardSize / Math.max(1, settings.teams))));
}

export function totalPicks(d: DraftState): number {
  return d.rounds * d.settings.teams;
}

export function isComplete(d: DraftState): boolean {
  return d.picks.length >= totalPicks(d);
}

/** Snake order: odd rounds run 1→N, even rounds run N→1. Teams are 0-indexed. */
export function teamForPick(overall: number, teams: number): number {
  const round = Math.floor(overall / teams);
  const i = overall % teams;
  return round % 2 === 0 ? i : teams - 1 - i;
}

export function onTheClock(d: DraftState): number {
  return teamForPick(d.picks.length, d.settings.teams);
}

export function teamRoster(d: DraftState, team: number, byId: Map<string, RankedPlayer>): RankedPlayer[] {
  return d.picks
    .filter((p) => p.team === team)
    .map((p) => byId.get(p.playerId))
    .filter((p): p is RankedPlayer => !!p);
}

/** Fills starting slots greedily by projection; returns starters and their total points. */
export function bestLineup(roster: RankedPlayer[], s: LeagueSettings): { starters: { slot: Slot; player: RankedPlayer }[]; points: number } {
  const order: Slot[] = isFootball(s)
    ? ['QB', 'RB', 'WR', 'TE', 'K', 'DEF', 'WRRB_FLEX', 'REC_FLEX', 'FLEX', 'SUPER_FLEX']
    : slotOrder(leagueOf(s));
  const pool = [...roster].sort((a, b) => b.proj - a.proj);
  const used = new Set<string>();
  const starters: { slot: Slot; player: RankedPlayer }[] = [];
  for (const slot of order) {
    for (let i = 0; i < (s.slots[slot] ?? 0); i++) {
      const pick = pool.find((p) => !used.has(p.id) && eligibleFor(s, p.pos).includes(slot));
      if (!pick) break;
      used.add(pick.id);
      starters.push({ slot, player: pick });
    }
  }
  const points = Math.round(starters.reduce((t, x) => t + x.player.proj, 0) * 10) / 10;
  return { starters, points };
}

/** How much a team still needs a position, from 0 (no need) to ~1.2 (empty starter slot). */
export function needWeight(roster: RankedPlayer[], pos: Position, s: LeagueSettings, picksLeft: number): number {
  const have = roster.filter((p) => p.pos === pos).length;
  const dedicated = s.slots[pos] ?? 0;
  const late = leagueOf(s).late ?? [];

  // Kickers and defenses: only once the starters are close to set.
  if (late.includes(pos)) {
    if (have >= dedicated) return 0;
    const lateSlotsNeeded = late.reduce(
      (t, p) => t + Math.max(0, (s.slots[p] ?? 0) - roster.filter((r) => r.pos === p).length),
      0,
    );
    return picksLeft <= lateSlotsNeeded + 1 ? 2 : 0;
  }

  if (have < dedicated) return 1.2;
  const flexSlots = eligibleFor(s, pos).filter((slot) => slot !== pos).reduce((t, slot) => t + (s.slots[slot] ?? 0), 0);
  if (have < dedicated + flexSlots) return 1;
  // Depth: one-slot positions matter less beyond the starter (quarterbacks, goalkeepers).
  if (pos === 'QB') return isSuperflex(s) ? (have < 3 ? 0.6 : 0.15) : have < 2 ? 0.25 : 0.05;
  if (pos === 'TE') return have < 2 ? 0.2 : 0.03;
  if (dedicated === 1 && flexSlots === 0) return have < 2 ? 0.25 : 0.05;
  return have < dedicated + flexSlots + 3 ? 0.7 : 0.4;
}

export interface Suggestion {
  player: RankedPlayer;
  score: number;
  reason: string;
}

/** Scores every available player for a team and returns the best few, with a short reason. */
export function suggest(
  d: DraftState,
  team: number,
  available: RankedPlayer[],
  byId: Map<string, RankedPlayer>,
  count = 3,
): Suggestion[] {
  const roster = teamRoster(d, team, byId);
  const picksLeft = d.rounds - roster.length;
  const nextTurn = picksUntilNextTurn(d, team);
  const overall = d.picks.length + 1;
  const scored = available.slice(0, 150).map((p, index) => {
    const need = needWeight(roster, p.pos, d.settings, picksLeft);
    // Players likely to be gone before this team picks again get a small urgency bump.
    const goneSoon = p.adp !== undefined ? p.adp < overall + nextTurn : index < nextTurn;
    const score = (Math.max(p.vor, 0) + 5) * need * (goneSoon ? 1.08 : 1);
    return { player: p, score, reason: reasonFor(p, need, roster, overall, nextTurn) };
  });
  scored.sort((a, b) => b.score - a.score);
  return scored.slice(0, count);
}

function reasonFor(p: RankedPlayer, need: number, roster: RankedPlayer[], overall: number, nextTurn: number): string {
  const base = baseReason(p, need, roster);
  if (p.adp === undefined || need < 0.5) return base;
  if (p.adp < overall - 8) return `${base} Falling: usually goes around pick ${Math.round(p.adp)}.`;
  if (nextTurn > 0 && p.adp < overall + nextTurn) return `${base} Likely gone before your next pick.`;
  return base;
}

function baseReason(p: RankedPlayer, need: number, roster: RankedPlayer[]): string {
  const have = roster.filter((r) => r.pos === p.pos).length;
  const value = `${p.vor >= 0 ? '+' : ''}${p.vor} pts over a replacement ${p.pos}`;
  if (need >= 2) return `Time to fill your ${p.pos} slot. Best one left.`;
  if (need >= 1.2) return `Fills an empty ${p.pos} starting spot; ${value}.`;
  if (need >= 1) return `Strong flex option; ${value}.`;
  if (have > 0 && need < 0.5) return `Best value on the board, but you already have ${have} ${p.pos}.`;
  return `Depth with upside; ${value}.`;
}

export function picksUntilNextTurn(d: DraftState, team: number): number {
  const total = totalPicks(d);
  for (let i = d.picks.length + 1; i < total; i++) {
    if (teamForPick(i, d.settings.teams) === team) return i - d.picks.length;
  }
  return 0;
}

/** Small seedable RNG so simulated drafts can be replayed in tests. */
export function makeRng(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function gaussian(rng: () => number): number {
  const u = Math.max(rng(), 1e-9);
  return Math.sqrt(-2 * Math.log(u)) * Math.cos(2 * Math.PI * rng());
}

/**
 * A computer team's pick. With real-draft ADP it drafts like people do: roughly in ADP
 * order with natural variation, nudged by roster needs. Without ADP it picks among its
 * top three by value.
 */
export function cpuPick(
  d: DraftState,
  available: RankedPlayer[],
  byId: Map<string, RankedPlayer>,
  rng: () => number,
): RankedPlayer {
  const team = onTheClock(d);
  if (available.some((p) => p.adp !== undefined)) {
    const roster = teamRoster(d, team, byId);
    const picksLeft = d.rounds - roster.length;
    const overall = d.picks.length + 1;
    let best: RankedPlayer | null = null;
    let bestKey = Infinity;
    available.slice(0, 250).forEach((p, index) => {
      const need = needWeight(roster, p.pos, d.settings, picksLeft);
      if (need <= 0) return;
      const adp = p.adp ?? overall + 25 + index;
      const noisy = adp + gaussian(rng) * Math.min(p.adpStdev ?? 8, 15);
      const key = noisy - (need >= 1.2 ? 6 : need >= 1 ? 3 : 0) + (1 - Math.min(need, 1)) * 20 - (need >= 2 ? 100 : 0);
      if (key < bestKey) {
        bestKey = key;
        best = p;
      }
    });
    if (best) return best;
  }
  const options = suggest(d, team, available, byId, 3);
  if (options.length === 0) return available[0];
  const weights = [0.62, 0.26, 0.12].slice(0, options.length);
  let r = rng() * weights.reduce((a, b) => a + b, 0);
  for (let i = 0; i < options.length; i++) {
    r -= weights[i];
    if (r <= 0) return options[i].player;
  }
  return options[0].player;
}

export function applyPick(d: DraftState, playerId: string): DraftState {
  const overall = d.picks.length;
  return {
    ...d,
    picks: [
      ...d.picks,
      { overall, round: Math.floor(overall / d.settings.teams) + 1, team: teamForPick(overall, d.settings.teams), playerId },
    ],
  };
}

export function availablePlayers(d: DraftState, ranked: RankedPlayer[]): RankedPlayer[] {
  const taken = new Set(d.picks.map((p) => p.playerId));
  return ranked.filter((p) => !taken.has(p.id));
}

/** Runs computer picks until it is the user's turn or the draft ends. */
export function advanceToUser(
  d: DraftState,
  ranked: RankedPlayer[],
  byId: Map<string, RankedPlayer>,
  rng: () => number,
): DraftState {
  let state = d;
  while (!isComplete(state) && onTheClock(state) !== state.userTeam) {
    const pick = cpuPick(state, availablePlayers(state, ranked), byId, rng);
    if (!pick) break;
    state = applyPick(state, pick.id);
  }
  return state;
}

export interface TeamResult {
  team: number;
  points: number;
  rank: number;
}

/** Ranks every team by its best projected starting lineup. */
export function gradeDraft(d: DraftState, byId: Map<string, RankedPlayer>): TeamResult[] {
  const results = Array.from({ length: d.settings.teams }, (_, team) => ({
    team,
    points: bestLineup(teamRoster(d, team, byId), d.settings).points,
    rank: 0,
  }));
  [...results].sort((a, b) => b.points - a.points).forEach((r, i) => (r.rank = i + 1));
  return results;
}

export function letterGrade(rank: number, teams: number): string {
  const pct = (rank - 1) / Math.max(1, teams - 1);
  if (pct <= 0.1) return 'A+';
  if (pct <= 0.25) return 'A';
  if (pct <= 0.45) return 'B';
  if (pct <= 0.65) return 'C';
  if (pct <= 0.85) return 'D';
  return 'F';
}
