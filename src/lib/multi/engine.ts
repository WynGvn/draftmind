/**
 * Lineups, player values, mock drafts, trades and report cards for every sport
 * except the NFL. All pure functions over published SportData.
 */
import { starterSlots, type LineupSlot, type SportConfig } from '../sports.ts';
import type { SPlayer } from './types.ts';

export type Letter = 'A+' | 'A' | 'B' | 'C' | 'D' | 'F';

export interface LineupResult {
  starters: { slot: string; player: SPlayer }[];
  bench: SPlayer[];
  total: number;
}

/**
 * Best lineup by a value: each player, best first, takes the open slot with the
 * fewest eligible positions, so UTIL and FLEX spots stay open for later players.
 */
export function bestLineup(players: SPlayer[], slots: LineupSlot[], value: (p: SPlayer) => number): LineupResult {
  const open = slots.map((s) => ({ ...s, left: s.count }));
  const starters: LineupResult['starters'] = [];
  const bench: SPlayer[] = [];
  let total = 0;
  for (const p of [...players].sort((a, b) => value(b) - value(a))) {
    const fits = open.filter((s) => s.left > 0 && p.positions.some((pos) => s.eligible.includes(pos))).sort((a, b) => a.eligible.length - b.eligible.length);
    const slot = fits[0];
    if (slot && value(p) > 0) {
      slot.left--;
      starters.push({ slot: slot.slot, player: p });
      total += value(p);
    } else bench.push(p);
  }
  const order = slots.map((s) => s.slot);
  starters.sort((a, b) => order.indexOf(a.slot) - order.indexOf(b.slot));
  return { starters, bench, total };
}

/**
 * Replacement level per position: the best player left at that position once every
 * team in the league has filled its starting lineup.
 */
export function replacementLevels(players: SPlayer[], sport: SportConfig, teams: number, value: (p: SPlayer) => number): Map<string, number> {
  const league = sport.slots.map((s) => ({ ...s, count: s.count * teams }));
  const { bench } = bestLineup(players, league, value);
  const out = new Map<string, number>();
  for (const pos of sport.positions) {
    const best = bench.filter((p) => p.positions.includes(pos)).map(value).sort((a, b) => b - a)[0];
    out.set(pos, best ?? 0);
  }
  return out;
}

export interface Valued {
  player: SPlayer;
  /** Points over a replacement player at his best position. */
  vor: number;
}

/** Rest-of-season value over replacement, best first. */
export function valuePlayers(players: SPlayer[], sport: SportConfig, teams: number): Valued[] {
  const repl = replacementLevels(players, sport, teams, (p) => p.ros);
  return players
    .map((p) => ({ player: p, vor: p.ros - Math.min(...p.positions.map((pos) => repl.get(pos) ?? 0)) }))
    .sort((a, b) => b.vor - a.vor);
}

// ---------- Mock draft ----------

export interface DraftState {
  teams: number;
  rounds: number;
  /** Your draft slot, 1-based. */
  mySlot: number;
  picks: { pickNo: number; team: number; playerId: string }[];
}

/** Which team picks at a 1-based overall pick in a snake draft. */
export function teamForPick(pickNo: number, teams: number): number {
  const round = Math.ceil(pickNo / teams);
  const i = (pickNo - 1) % teams;
  return round % 2 === 1 ? i + 1 : teams - i;
}

export function rosterOf(state: DraftState, team: number, byId: Map<string, SPlayer>): SPlayer[] {
  return state.picks.filter((p) => p.team === team).map((p) => byId.get(p.playerId)!).filter(Boolean);
}

/**
 * How much a player helps this roster now: his value if he would start, much less if
 * the lineup is already full at every spot he can play.
 */
export function needFactor(roster: SPlayer[], p: SPlayer, sport: SportConfig): number {
  const lineup = bestLineup(roster, sport.slots, (x) => x.ros);
  const filled = starterSlots(sport) - lineup.starters.length;
  const canStart = sport.slots.some((s) => s.eligible.some((e) => p.positions.includes(e)) && lineup.starters.filter((x) => x.slot === s.slot).length < s.count);
  if (canStart) return 1;
  return filled > 0 ? 0.55 : 0.75;
}

export function suggestPicks(available: Valued[], roster: SPlayer[], sport: SportConfig, n = 5): (Valued & { score: number; reason: string })[] {
  return available
    .slice(0, 40)
    .map((v) => {
      const need = needFactor(roster, v.player, sport);
      const reason = need === 1 ? `Fills a starting ${v.player.pos} spot` : 'Best value, for your bench';
      return { ...v, score: v.vor * need, reason };
    })
    .sort((a, b) => b.score - a.score)
    .slice(0, n);
}

/** Computer teams draft by value and need, with a little randomness like real drafters. */
export function cpuPick(available: Valued[], roster: SPlayer[], sport: SportConfig, rand: () => number = Math.random): Valued {
  const top = suggestPicks(available, roster, sport, 6);
  if (!top.length) return available[0];
  const weights = top.map((t, i) => Math.max(0.05, t.score) * (1 / (1 + i * 0.6)) * (0.75 + rand() * 0.5));
  const best = weights.indexOf(Math.max(...weights));
  return top[best];
}

// ---------- Grades ----------

export function letterFor(ratio: number): Letter {
  if (ratio >= 1.12) return 'A+';
  if (ratio >= 1.05) return 'A';
  if (ratio >= 0.98) return 'B';
  if (ratio >= 0.9) return 'C';
  if (ratio >= 0.8) return 'D';
  return 'F';
}

export function letterForRank(rank: number, of: number): Letter {
  if (of <= 1) return 'B';
  const pct = (rank - 1) / (of - 1);
  if (rank === 1) return 'A+';
  if (pct <= 0.2) return 'A';
  if (pct <= 0.45) return 'B';
  if (pct <= 0.7) return 'C';
  if (pct <= 0.88) return 'D';
  return 'F';
}

export interface STeam {
  id: string;
  name: string;
  playerIds: string[];
}

export interface SReport {
  grade: Letter;
  rank: number | null;
  of: number | null;
  points: number;
  average: number;
  groups: { pos: string; grade: Letter; points: number; average: number }[];
  strengths: string[];
  weaknesses: string[];
  alerts: string[];
  lineup: LineupResult;
  pickups: SPlayer[];
}

/** A typical team: what an even draft of this league size gives each team. */
export function typicalTeam(valued: Valued[], sport: SportConfig, teams: number): SPlayer[] {
  const perTeam = starterSlots(sport) + sport.bench;
  const share = valued.slice(0, teams * perTeam).filter((_, i) => i % teams === Math.floor(teams / 2));
  return share.map((v) => v.player);
}

function groupPoints(lineup: LineupResult, pos: string) {
  return lineup.starters.filter((s) => s.player.pos === pos).reduce((n, s) => n + s.player.ros, 0);
}

export function gradeTeam(opts: { sport: SportConfig; players: SPlayer[]; myTeam: STeam; league?: STeam[]; teams: number }): SReport {
  const { sport, players } = opts;
  const byId = new Map(players.map((p) => [p.id, p]));
  const rosterOf = (t: STeam) => t.playerIds.map((id) => byId.get(id)).filter((p): p is SPlayer => !!p);
  const value = (p: SPlayer) => p.ros;
  const mine = rosterOf(opts.myTeam);
  const lineup = bestLineup(mine, sport.slots, value);
  const valued = valuePlayers(players, sport, opts.teams);

  let others: LineupResult[];
  if (opts.league && opts.league.length > 1) others = opts.league.map((t) => bestLineup(rosterOf(t), sport.slots, value));
  else others = [bestLineup(typicalTeam(valued, sport, opts.teams), sport.slots, value)];
  const totals = others.map((l) => l.total);
  const average = totals.reduce((a, b) => a + b, 0) / Math.max(1, totals.length);
  const leagueKnown = !!opts.league && opts.league.length > 1;
  const rank = leagueKnown ? totals.filter((t) => t > lineup.total).length + 1 : null;
  const grade = leagueKnown ? letterForRank(rank!, totals.length) : letterFor(average ? lineup.total / average : 1);

  const groups = sport.positions.map((pos) => {
    const pts = groupPoints(lineup, pos);
    const avg = others.reduce((n, l) => n + groupPoints(l, pos), 0) / Math.max(1, others.length);
    let g: Letter;
    if (leagueKnown) {
      const r = others.map((l) => groupPoints(l, pos)).filter((x) => x > pts).length + 1;
      g = letterForRank(r, others.length);
    } else g = letterFor(avg ? pts / avg : pts > 0 ? 1.1 : 0.5);
    return { pos, grade: g, points: Math.round(pts), average: Math.round(avg) };
  });

  const strengths: string[] = [];
  const weaknesses: string[] = [];
  for (const g of groups) {
    if (!g.average && !g.points) continue;
    const diff = g.average ? Math.round(((g.points - g.average) / g.average) * 100) : 100;
    if (['A+', 'A'].includes(g.grade)) strengths.push(`${g.pos} is a strength: ${g.points.toLocaleString()} projected points, ${diff}% above ${leagueKnown ? 'the league average' : 'a typical team'}.`);
    if (['D', 'F'].includes(g.grade)) weaknesses.push(`${g.pos} is thin: ${g.points.toLocaleString()} projected points, ${Math.abs(diff)}% below ${leagueKnown ? 'the league average' : 'a typical team'}.`);
  }
  const star = lineup.starters.slice().sort((a, b) => b.player.ros - a.player.ros)[0];
  if (star) strengths.push(`${star.player.name} leads your team with ${star.player.ros.toLocaleString()} projected points.`);
  if (!weaknesses.length && grade !== 'A+') {
    const worst = groups.filter((g) => g.average).sort((a, b) => a.points / a.average - b.points / b.average)[0];
    if (worst && worst.points < worst.average) weaknesses.push(`${worst.pos} is your softest spot, a little below ${leagueKnown ? 'the league average' : 'a typical team'}.`);
  }
  const alerts = mine
    .filter((p) => p.status && p.availability < 0.8)
    .map((p) => `${p.name} is listed ${p.status}${p.injury ? ` (${p.injury})` : ''}.`);
  const emptySlots = starterSlots(sport) - lineup.starters.length;
  if (emptySlots > 0) alerts.push(`${emptySlots} starting spot${emptySlots === 1 ? '' : 's'} can't be filled with your roster.`);

  // Free agents at weak spots: not on any roster in the league.
  const rostered = new Set((opts.league ?? [opts.myTeam]).flatMap((t) => t.playerIds));
  const weakPos = groups.filter((g) => ['C', 'D', 'F'].includes(g.grade)).map((g) => g.pos);
  const pickups = leagueKnown
    ? valued
        .filter((v) => !rostered.has(v.player.id) && weakPos.includes(v.player.pos) && v.player.availability > 0.5)
        .slice(0, 4)
        .map((v) => v.player)
    : [];

  return { grade, rank, of: leagueKnown ? totals.length : null, points: Math.round(lineup.total), average: Math.round(average), groups, strengths, weaknesses, alerts, lineup, pickups };
}

// ---------- Trades ----------

export interface TradeResult {
  give: number;
  get: number;
  verdict: 'Accept' | 'Fair' | 'Decline';
  summary: string;
}

/** Package value: the best player counts fully, extra pieces count less (roster spots are scarce). */
export function packageValue(vals: number[]): number {
  return vals
    .slice()
    .sort((a, b) => b - a)
    .reduce((n, v, i) => n + Math.max(0, v) * [1, 0.8, 0.6, 0.45][Math.min(i, 3)], 0);
}

export function analyzeTrade(give: SPlayer[], get: SPlayer[], valued: Valued[]): TradeResult {
  const vor = new Map(valued.map((v) => [v.player.id, v.vor]));
  const g = packageValue(give.map((p) => vor.get(p.id) ?? 0));
  const r = packageValue(get.map((p) => vor.get(p.id) ?? 0));
  const diff = r - g;
  const scale = Math.max(g, r, 1);
  const verdict = diff / scale > 0.08 ? 'Accept' : diff / scale < -0.08 ? 'Decline' : 'Fair';
  const summary =
    verdict === 'Accept'
      ? `You gain about ${Math.round(diff)} points of value over replacement for the rest of the season.`
      : verdict === 'Decline'
        ? `You give up about ${Math.round(-diff)} points of value over replacement for the rest of the season.`
        : 'Close to even: decide on team needs and how much you trust each player.';
  return { give: Math.round(g), get: Math.round(r), verdict, summary };
}

// ---------- Start / Sit ----------

/** This week's projection, or per-game projection when nobody plays this week (offseason). */
export function weekValue(p: SPlayer): number {
  return p.week.games ? p.week.proj : p.projPerGame * p.availability;
}
