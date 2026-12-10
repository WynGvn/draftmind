/**
 * Fantasy Scout projections for every sport except the NFL. Same idea as the NFL
 * model, kept simple enough to run on any league's data:
 *  - points per game, pulled toward the position average when the sample is small;
 *  - recent form (last two weeks) blended in;
 *  - how often the player actually plays for his team (rotation, benchings);
 *  - this week's schedule (games, matches) and injury status.
 */
import { fantasyPoints, type SportConfig } from '../sports.ts';
import type { SPlayer } from './types.ts';

export interface RawSPlayer {
  id: string;
  name: string;
  team: string | null;
  pos: string;
  positions?: string[];
  status?: string | null;
  injury?: string | null;
  photo?: string | null;
  focus?: readonly number[] | null;
  age?: number | null;
  gp: number;
  /** Season totals in the sport's scoring keys. */
  totals: Record<string, number>;
  /** Extra per-game stats for display (percentages, averages). */
  display?: Record<string, number>;
  /** Fantasy points per game over the last two weeks, if known. */
  recent?: number | null;
  /** Games played in that same recent window, if known. */
  recentGp?: number | null;
  /** Explicit chance to play this week (FPL gives one), 0–1. */
  chance?: number | null;
  /** An outside per-week projection to blend with ours (Sleeper's for the NBA). */
  outsideWeek?: number | null;
  adds?: number;
  drops?: number;
  owned?: number;
}

export interface ProjectOptions {
  sport: SportConfig;
  offseason: boolean;
  /** Full season length in games or matches. */
  seasonGames: number;
  /** Games each team has played so far. */
  teamGames: Record<string, number>;
  /** This week's schedule: team → opponents. */
  week: Record<string, string[]>;
  /** Most games a player at this position can play in a full season (starting pitchers: 32). */
  maxGames?: (pos: string) => number;
  /** Games each team has left, when the schedule is known (college bowls). */
  gamesLeftByTeam?: Record<string, number>;
  /**
   * Positions where a healthy regular plays every game (basketball, hockey skaters):
   * games he missed earlier were injuries, not benchings, so they don't lower his rate.
   */
  regulars?: (pos: string) => boolean;
}

const PLURAL: Record<string, string> = { match: 'matches', game: 'games' };
export const plural = (word: string) => PLURAL[word] ?? `${word}s`;

/** How likely an injury designation lets the player play this week. */
export function availabilityFor(status: string | null | undefined): number {
  if (!status) return 1;
  const s = status.toLowerCase();
  if (/^(o|out|ir|il|inj|sus|na|ofs)$/.test(s) || /\b(out|injured|suspended|suspension|unavailable)\b/.test(s)) return 0;
  if (s.includes('doubtful')) return 0.25;
  if (s.includes('day-to-day') || s.includes('dtd') || s.includes('day to day')) return 0.7;
  if (s.includes('questionable') || s.includes('gtd') || s.includes('game time')) return 0.55;
  if (s.includes('probable')) return 0.9;
  return 0.85;
}

/** Share of the remaining season a player with this status should miss. */
function longTermFactor(status: string | null | undefined): number {
  if (!status) return 1;
  const s = status.toLowerCase();
  if (s.includes('season') || s.includes('60-day') || s.includes('injured list') || /\b(ir|il)\b/.test(s)) return 0.45;
  if (/\bout\b|\bo\b|suspen/.test(s)) return 0.8;
  if (s.includes('doubtful')) return 0.9;
  return 0.97;
}

const SHRINK: Record<string, number> = { Basketball: 4, Hockey: 8, Baseball: 20, Soccer: 4, Football: 3 };

export function projectPlayers(raw: RawSPlayer[], o: ProjectOptions): SPlayer[] {
  const { sport } = o;
  const k = SHRINK[sport.group] ?? 5;
  const rows = raw.map((r) => {
    const gp = Math.max(0, r.gp);
    const perGame: Record<string, number> = {};
    for (const [key, v] of Object.entries(r.totals)) perGame[key] = gp ? v / gp : 0;
    const fppg = gp ? fantasyPoints(r.totals, r.pos, sport) / gp : 0;
    return { r, gp, perGame: { ...perGame, ...(r.display ?? {}) }, fppg };
  });

  // Position baselines from regulars, used to steady small samples.
  const base = new Map<string, number>();
  for (const pos of sport.positions) {
    const pool = rows.filter((x) => x.r.pos === pos && x.gp >= 3).map((x) => x.fppg).sort((a, b) => b - a);
    const top = pool.slice(0, Math.max(5, Math.round(pool.length * 0.6)));
    base.set(pos, top.length ? top.reduce((a, b) => a + b, 0) / top.length : 0);
  }

  // Games each team played in the recent window: the most any of its players played.
  const recentTeamGames = new Map<string, number>();
  for (const { r } of rows) if (r.team && r.recentGp != null) recentTeamGames.set(r.team, Math.max(recentTeamGames.get(r.team) ?? 0, r.recentGp));

  const out: SPlayer[] = rows.map(({ r, gp, perGame, fppg }) => {
    const baseline = base.get(r.pos) ?? 0;
    // Regress toward a bit below the regular average: unknown players are usually not stars.
    let per = (fppg * gp + baseline * 0.7 * k) / (gp + k);
    // Recent form: hockey is noisy over two weeks, basketball less so.
    const formWeight = sport.group === 'Hockey' ? 0.15 : sport.group === 'Soccer' ? 0.2 : 0.3;
    if (r.recent != null && gp >= 3) per = per * (1 - formWeight) + r.recent * formWeight;
    const full = o.maxGames?.(r.pos) ?? o.seasonGames;
    // In the offseason the last season is complete: every team played all its games.
    const teamGp = o.offseason ? o.seasonGames : (r.team && o.teamGames[r.team]) || gp;
    // How often he plays when his team plays: rotation players, platoons, benchings,
    // starting pitchers every fifth day. Recent weeks count most, so games missed to an
    // injury that's healed don't drag a regular down.
    const seasonRate = o.offseason ? Math.min(1, gp / Math.max(1, full)) : teamGp ? Math.min(1, (gp + 1) / (teamGp + 1)) : 1;
    const teamRecent = r.team ? (recentTeamGames.get(r.team) ?? 0) : 0;
    const recentRate = r.recentGp != null && teamRecent >= 3 ? Math.min(1, r.recentGp / teamRecent) : null;
    let playRate = recentRate != null ? 0.35 * seasonRate + 0.65 * recentRate : seasonRate;
    // Regulars (not goalies, pitchers or soccer rotations) play whenever healthy; games
    // they missed were injuries, which the injury status already covers.
    if (!o.offseason && o.regulars?.(r.pos) && gp >= 3) playRate = 0.96;
    // Next season: last year's missed games were mostly injuries that won't repeat.
    const steadyRate = o.offseason ? Math.min(1, 0.5 * playRate + 0.5 * 0.92) : playRate;
    const status = r.status ?? null;
    const availability = r.chance ?? availabilityFor(status);
    const opp = (r.team && o.week[r.team]) || [];
    const ownWeek = per * steadyRate * opp.length * availability;
    const weekProj = r.outsideWeek != null && opp.length ? ownWeek * 0.5 + r.outsideWeek * 0.5 : ownWeek;
    // Offseason: a full season of his own games. In season: his team's games left,
    // times the share of them he plays.
    const left = o.offseason
      ? full
      : r.team && o.gamesLeftByTeam
        ? (o.gamesLeftByTeam[r.team] ?? 0)
        : Math.max(0, o.seasonGames - teamGp);
    const ros = per * steadyRate * left * longTermFactor(status);
    const totals: Record<string, number> = {};
    for (const [key, v] of Object.entries(r.totals)) totals[key] = Math.round(v * 10) / 10;
    const note = !gp
      ? 'No games this season yet: projected from the position average.'
      : `${fppg.toFixed(1)} pts per ${sport.periodLabel} this season` +
        (r.recent != null && gp >= 3 ? `, ${r.recent.toFixed(1)} lately` : '') +
        (playRate < 0.85 && !o.offseason ? `, plays in ${Math.round(playRate * 100)}% of team ${plural(sport.periodLabel)}` : '');
    return {
      id: r.id,
      name: r.name,
      team: r.team,
      pos: r.pos,
      positions: r.positions?.length ? r.positions : [r.pos],
      status,
      injury: r.injury ?? null,
      photo: r.photo ?? null,
      ...(r.focus ? { focus: r.focus } : {}),
      age: r.age ?? null,
      gp,
      perGame: roundAll(perGame, 2),
      totals,
      fppg: round1(fppg),
      recent: r.recent != null ? round1(r.recent) : null,
      // Per appearance: what he scores when he plays.
      projPerGame: round1(per),
      week: { games: opp.length, opp, proj: round1(weekProj) },
      ros: Math.round(ros),
      availability: Math.round(availability * 100) / 100,
      rank: 0,
      posRank: 0,
      ...(r.adds != null ? { adds: r.adds } : {}),
      ...(r.drops != null ? { drops: r.drops } : {}),
      ...(r.owned != null ? { owned: r.owned } : {}),
      note,
    };
  });

  out.sort((a, b) => b.ros - a.ros || b.fppg - a.fppg);
  const byPos = new Map<string, number>();
  out.forEach((p, i) => {
    p.rank = i + 1;
    const n = (byPos.get(p.pos) ?? 0) + 1;
    byPos.set(p.pos, n);
    p.posRank = n;
  });
  return out;
}

const round1 = (n: number) => Math.round(n * 10) / 10;
function roundAll(o: Record<string, number>, digits: number) {
  const f = 10 ** digits;
  const out: Record<string, number> = {};
  for (const [k, v] of Object.entries(o)) if (Number.isFinite(v)) out[k] = Math.round(v * f) / f;
  return out;
}
