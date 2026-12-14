/**
 * Weekly matchup analysis for Start/Sit. Pure functions, shared by the data pipeline
 * (which computes matchups once an hour) and tests.
 *
 * Three things move a player's projection up or down:
 *   1. Defense vs position: fantasy points the opponent allows to his position.
 *   2. Cornerback matchup (wide receivers): the defender he most likely lines up
 *      across from, by depth-chart alignment (left/right/slot), and how many yards,
 *      catches and touchdowns that defender has allowed in coverage.
 *   3. Game environment: his team's implied points from the Vegas spread and total.
 *
 * Alignment is an estimate: depth charts say where a receiver usually lines up, not
 * who covers him on every snap, and some teams move a top corner to shadow the best
 * receiver. The app says "likely matchup" for that reason.
 */
import { withPoints, type GameLog } from './projectionEngine.ts';
import type { Player, Position } from './types.ts';

export interface Game {
  season: number;
  week: number;
  home: string;
  away: string;
  /** Points the home team is favored by (negative: home is the underdog). */
  spread: number | null;
  total: number | null;
  /**
   * Kickoff, as an ISO instant, or null when the schedule has not fixed one.
   *
   * Needed to tell "has not played yet" from "played and scored nothing", which look
   * identical in a stats feed: both are zero. Without it a player on a Monday night
   * game would show this week's nothing instead of last week's actual total.
   */
  kickoff: string | null;
}

export interface Defender {
  id: string;
  name: string;
  team: string;
  pos: string;
  /** Sleeper depth chart spot: LCB, RCB, NB, SS, FS ... */
  spot: string | null;
  depth: number | null;
  injury: string | null;
}

export interface Coverage {
  name: string;
  team: string;
  targets: number;
  completions: number;
  yards: number;
  tds: number;
  games: number;
}

export interface CbMatchup {
  id: string | null;
  name: string;
  spot: string;
  targets: number;
  yardsPerTarget: number;
  catchPct: number;
  tds: number;
  /** 1 = most yards per target allowed among qualified corners. */
  rank: number;
  of: number;
  factor: number;
}

export interface PlayerMatchup {
  opp: string;
  home: boolean;
  implied: number | null;
  dvp: { ratio: number; rank: number; of: number } | null;
  cb: CbMatchup | null;
  /** Multiplier on the weekly projection (1 = neutral). */
  mult: number;
  grade: 'A' | 'B' | 'C' | 'D' | 'F';
  reasons: string[];
}

// ---------- Small helpers ----------

/** nflverse/PFR team codes → Sleeper's. */
export function sleeperTeam(code: string): string {
  const c = code.trim().toUpperCase();
  return ({ LA: 'LAR', STL: 'LAR', SD: 'LAC', OAK: 'LV', JAC: 'JAX', WSH: 'WAS', LVR: 'LV', GNB: 'GB', KAN: 'KC', NWE: 'NE', NOR: 'NO', SFO: 'SF', TAM: 'TB' } as Record<string, string>)[c] ?? c;
}

export function normName(name: string): string {
  return name
    .toLowerCase()
    .normalize('NFD')
    .replace(/[̀-ͯ]/g, '')
    .replace(/\b(jr|sr|ii|iii|iv|v)\b\.?/g, '')
    .replace(/[^a-z]/g, '');
}

export function ordinal(n: number): string {
  const s = ['th', 'st', 'nd', 'rd'];
  const v = n % 100;
  return `${n}${s[(v - 20) % 10] ?? s[v] ?? s[0]}`;
}

const clamp = (v: number, lo: number, hi: number) => Math.max(lo, Math.min(hi, v));
const r1 = (n: number) => Math.round(n * 10) / 10;

/** Minimal CSV parser (quoted fields, commas, newlines in quotes). */
export function parseCsv(text: string): Record<string, string>[] {
  const rows: string[][] = [];
  let row: string[] = [];
  let field = '';
  let quoted = false;
  for (let i = 0; i < text.length; i++) {
    const ch = text[i];
    if (quoted) {
      if (ch === '"' && text[i + 1] === '"') {
        field += '"';
        i++;
      } else if (ch === '"') quoted = false;
      else field += ch;
    } else if (ch === '"') quoted = true;
    else if (ch === ',') {
      row.push(field);
      field = '';
    } else if (ch === '\n' || ch === '\r') {
      if (ch === '\r' && text[i + 1] === '\n') i++;
      row.push(field);
      rows.push(row);
      row = [];
      field = '';
    } else field += ch;
  }
  if (field || row.length) {
    row.push(field);
    rows.push(row);
  }
  const [header, ...body] = rows;
  if (!header) return [];
  return body.filter((r) => r.length > 1).map((r) => Object.fromEntries(header.map((h, i) => [h.trim(), (r[i] ?? '').trim()])));
}

const num = (v: string | undefined) => {
  const n = Number(v);
  return Number.isFinite(n) ? n : 0;
};
const pick = (row: Record<string, string>, keys: string[]) => {
  for (const k of keys) if (row[k] !== undefined && row[k] !== '' && row[k] !== 'NA') return row[k];
  return undefined;
};

// ---------- Schedule ----------

/** nflverse games.csv rows → regular-season games for the given seasons. */
export function parseGames(rows: Record<string, string>[], seasons: number[]): Game[] {
  return rows
    .filter((r) => seasons.includes(num(r.season)) && (r.game_type ?? 'REG') === 'REG')
    .map((r) => ({
      season: num(r.season),
      week: num(r.week),
      home: sleeperTeam(r.home_team),
      away: sleeperTeam(r.away_team),
      spread: r.spread_line && r.spread_line !== 'NA' ? num(r.spread_line) : null,
      total: r.total_line && r.total_line !== 'NA' ? num(r.total_line) : null,
      kickoff: kickoffOf(r),
    }));
}

/**
 * Kickoff as an instant, from nflverse's local date and time.
 *
 * The file gives "2026-12-14" and "20:20" in US Eastern, with no zone on either. Eastern
 * is UTC-5 in December and UTC-4 under daylight saving, and the NFL season spans the
 * changeover in early November, so the offset is chosen by date rather than fixed.
 */
export function kickoffOf(r: Record<string, string>): string | null {
  const day = r.gameday;
  if (!day || day === 'NA' || !/^\d{4}-\d{2}-\d{2}$/.test(day)) return null;
  const time = r.gametime && r.gametime !== 'NA' && /^\d{1,2}:\d{2}/.test(r.gametime) ? r.gametime : '13:00';
  const [h, m] = time.split(':');
  const offset = easternOffset(day);
  return `${day}T${h.padStart(2, '0')}:${m}:00${offset}`;
}

/** US Eastern is UTC-4 from the second Sunday in March to the first Sunday in November. */
function easternOffset(day: string): string {
  const [y, mo, d] = day.split('-').map(Number);
  const nth = (year: number, month: number, weekday: number, n: number): number => {
    const first = new Date(Date.UTC(year, month - 1, 1)).getUTCDay();
    return 1 + ((weekday - first + 7) % 7) + (n - 1) * 7;
  };
  const dstStart = nth(y, 3, 0, 2);
  const dstEnd = nth(y, 11, 0, 1);
  if (mo > 3 && mo < 11) return '-04:00';
  if (mo === 3) return d >= dstStart ? '-04:00' : '-05:00';
  if (mo === 11) return d < dstEnd ? '-04:00' : '-05:00';
  return '-05:00';
}

/**
 * The weeks each team does not play, from the schedule itself.
 *
 * A bye used to be inferred from a projection of zero, which is a guess about what a
 * number means rather than a fact: a benched player and a team on bye both project
 * zero. The schedule says plainly who is playing, so the answer is a lookup, and the
 * same file already supplies the week's matchups.
 *
 * Only weeks the schedule actually covers are considered, so a season whose later
 * weeks are not yet published does not report every team as permanently on bye.
 */
export function byeWeeks(games: Game[], season: number): Record<string, number[]> {
  const played = new Map<string, Set<number>>();
  const weeks = new Set<number>();
  for (const g of games) {
    if (g.season !== season) continue;
    weeks.add(g.week);
    for (const team of [g.home, g.away]) {
      if (!played.has(team)) played.set(team, new Set());
      played.get(team)!.add(g.week);
    }
  }
  const all = [...weeks].sort((a, b) => a - b);
  const out: Record<string, number[]> = {};
  for (const [team, hasGame] of played) {
    const off = all.filter((w) => !hasGame.has(w));
    if (off.length) out[team] = off;
  }
  return out;
}

export function opponentMap(games: Game[]): Map<string, string> {
  const m = new Map<string, string>();
  for (const g of games) {
    m.set(`${g.home}|${g.season}|${g.week}`, g.away);
    m.set(`${g.away}|${g.season}|${g.week}`, g.home);
  }
  return m;
}

/** Points a team is expected to score, from the spread and total. */
export function impliedPoints(g: Game, team: string): number | null {
  if (g.total === null || g.spread === null) return null;
  const home = g.total / 2 + g.spread / 2;
  return r1(team === g.home ? home : g.total - home);
}

// ---------- Coverage (PFR advanced defense via nflverse) ----------

/**
 * Sums PFR coverage rows (week or season level) per defender. Rows from earlier seasons
 * count half, so this season's play matters most.
 */
export function aggregateCoverage(rows: Record<string, string>[], currentSeason: number): Map<string, Coverage> {
  const out = new Map<string, Coverage>();
  for (const r of rows) {
    const name = pick(r, ['pfr_player_name', 'player']);
    if (!name) continue;
    const season = num(pick(r, ['season']));
    const w = season >= currentSeason ? 1 : 0.5;
    const targets = num(pick(r, ['def_targets', 'tgt']));
    if (!targets) continue;
    const key = normName(name);
    const c = out.get(key) ?? { name, team: '', targets: 0, completions: 0, yards: 0, tds: 0, games: 0 };
    c.targets += targets * w;
    c.completions += num(pick(r, ['def_completions_allowed', 'cmp'])) * w;
    c.yards += num(pick(r, ['def_yards_allowed', 'yds'])) * w;
    c.tds += num(pick(r, ['def_receiving_td_allowed', 'td'])) * w;
    c.games += (pick(r, ['week']) ? 1 : num(pick(r, ['g']))) * w;
    const team = pick(r, ['team', 'tm']);
    if (team && season >= currentSeason) c.team = sleeperTeam(team);
    else if (team && !c.team) c.team = sleeperTeam(team);
    out.set(key, c);
  }
  return out;
}

// ---------- Alignment ----------

const CB_FOR_WR_SPOT: Record<string, string> = { LWR: 'RCB', RWR: 'LCB', SWR: 'NB' };
const OUT_STATUSES = /^(out|ir|pup|sus|na|cov|dnr)$/i;

/** A defense's corners by spot (LCB, RCB, NB), skipping injured ones. */
export function cornerSpots(defenders: Defender[], team: string): Map<string, Defender> {
  const healthy = defenders.filter((d) => d.team === team && !OUT_STATUSES.test(d.injury ?? '') && (d.pos === 'CB' || d.pos === 'DB' || d.pos === 'S'));
  const spots = new Map<string, Defender>();
  const bySpot = (spot: string) =>
    healthy.filter((d) => d.spot === spot).sort((a, b) => (a.depth ?? 9) - (b.depth ?? 9))[0];
  for (const spot of ['LCB', 'RCB', 'NB']) {
    const d = bySpot(spot) ?? (spot === 'NB' ? bySpot('SCB') ?? bySpot('NCB') : undefined);
    if (d) spots.set(spot, d);
  }
  // Fill gaps from the remaining corners by depth: first two outside, third in the slot.
  const rest = healthy
    .filter((d) => d.pos === 'CB' && ![...spots.values()].includes(d))
    .sort((a, b) => (a.depth ?? 9) - (b.depth ?? 9));
  for (const spot of ['LCB', 'RCB', 'NB']) if (!spots.has(spot) && rest.length) spots.set(spot, rest.shift()!);
  return spots;
}

/** Where each of a team's receivers lines up: LWR, RWR or SWR. */
export function receiverSpots(receivers: { id: string; spot: string | null; depth: number | null }[]): Map<string, string> {
  const out = new Map<string, string>();
  const used = new Set<string>();
  for (const r of receivers) {
    if (r.spot && CB_FOR_WR_SPOT[r.spot] && !used.has(`${r.spot}${r.depth ?? 1}`)) {
      out.set(r.id, r.spot);
      used.add(`${r.spot}${r.depth ?? 1}`);
    }
  }
  const order = ['LWR', 'RWR', 'SWR'];
  receivers
    .filter((r) => !out.has(r.id))
    .sort((a, b) => (a.depth ?? 9) - (b.depth ?? 9))
    .forEach((r, i) => order[i] && out.set(r.id, order[i]));
  return out;
}

// ---------- Defense vs position ----------

/**
 * Fantasy points (PPR) each defense allows per game to each position, as a ratio to the
 * league average, pulled toward average when a defense has played few games.
 */
export function defenseVsPosition(
  logs: GameLog[],
  players: Record<string, Player>,
  opponents: Map<string, string>,
  season: number,
): Map<string, { ratio: number; rank: number; of: number }> {
  const totals = new Map<string, number>(); // def|pos -> points
  const games = new Map<string, Set<number>>(); // def -> weeks
  for (const log of logs) {
    if (log.season !== season) continue;
    const p = players[log.playerId];
    if (!p || p.pos === 'K' || p.pos === 'DEF') continue;
    const team = log.team ?? p.team;
    const opp = team ? opponents.get(`${team}|${log.season}|${log.week}`) : undefined;
    if (!opp) continue;
    const key = `${opp}|${p.pos}`;
    const pts = log.stats.pts_ppr ?? withPoints(log.stats).pts_ppr;
    totals.set(key, (totals.get(key) ?? 0) + pts);
    const set = games.get(opp) ?? new Set<number>();
    set.add(log.week);
    games.set(opp, set);
  }
  const out = new Map<string, { ratio: number; rank: number; of: number }>();
  for (const pos of ['QB', 'RB', 'WR', 'TE'] as Position[]) {
    const perGame: { def: string; v: number; n: number }[] = [];
    for (const [def, weeks] of games) perGame.push({ def, v: (totals.get(`${def}|${pos}`) ?? 0) / weeks.size, n: weeks.size });
    if (!perGame.length) continue;
    const avg = perGame.reduce((t, x) => t + x.v, 0) / perGame.length;
    if (avg <= 0) continue;
    const k = 3;
    const ratios = perGame.map((x) => ({ def: x.def, ratio: (x.v * x.n + avg * k) / (x.n + k) / avg }));
    ratios.sort((a, b) => b.ratio - a.ratio).forEach((x, i) => out.set(`${x.def}|${pos}`, { ratio: r1(x.ratio * 100) / 100, rank: i + 1, of: ratios.length }));
  }
  return out;
}

// ---------- Putting it together ----------

export interface MatchupInputs {
  players: Record<string, Player>;
  /** Sleeper depth-chart spot for offensive players (LWR, RWR, SWR ...). */
  spots: Record<string, string | null>;
  defenders: Defender[];
  coverage: Map<string, Coverage>;
  dvp: Map<string, { ratio: number; rank: number; of: number }>;
  games: Game[];
  week: number;
  season: number;
}

const MIN_TARGETS = 20;

export function gradeFor(mult: number): PlayerMatchup['grade'] {
  if (mult >= 1.1) return 'A';
  if (mult >= 1.03) return 'B';
  if (mult >= 0.97) return 'C';
  if (mult >= 0.9) return 'D';
  return 'F';
}

export function buildMatchups(input: MatchupInputs): Record<string, PlayerMatchup> {
  const thisWeek = input.games.filter((g) => g.season === input.season && g.week === input.week);
  const gameOf = new Map<string, Game>();
  for (const g of thisWeek) {
    gameOf.set(g.home, g);
    gameOf.set(g.away, g);
  }

  // League coverage baselines among corners with enough targets.
  const qualified = [...input.coverage.values()].filter((c) => c.targets >= MIN_TARGETS);
  const lgYpt = qualified.reduce((t, c) => t + c.yards, 0) / Math.max(1, qualified.reduce((t, c) => t + c.targets, 0)) || 7.5;
  const lgCmp = qualified.reduce((t, c) => t + c.completions, 0) / Math.max(1, qualified.reduce((t, c) => t + c.targets, 0)) || 0.64;
  const yptRank = qualified.map((c) => ({ key: normName(c.name), ypt: c.yards / c.targets })).sort((a, b) => b.ypt - a.ypt);
  const rankOf = new Map(yptRank.map((x, i) => [x.key, i + 1]));

  // Receiver alignment per team.
  const wrSpot = new Map<string, string>();
  const byTeam = new Map<string, { id: string; spot: string | null; depth: number | null }[]>();
  for (const p of Object.values(input.players)) {
    if (p.pos !== 'WR' || !p.team) continue;
    const list = byTeam.get(p.team) ?? [];
    list.push({ id: p.id, spot: input.spots[p.id] ?? null, depth: p.depth });
    byTeam.set(p.team, list);
  }
  for (const list of byTeam.values()) for (const [id, spot] of receiverSpots(list)) wrSpot.set(id, spot);

  const cornersByTeam = new Map<string, Map<string, Defender>>();
  const out: Record<string, PlayerMatchup> = {};

  for (const p of Object.values(input.players)) {
    if (!p.team || !['QB', 'RB', 'WR', 'TE'].includes(p.pos)) continue;
    const g = gameOf.get(p.team);
    if (!g) continue;
    const home = g.home === p.team;
    const opp = home ? g.away : g.home;
    const implied = impliedPoints(g, p.team);
    const dvp = input.dvp.get(`${opp}|${p.pos}`) ?? null;
    const reasons: string[] = [];

    const dvpFactor = dvp ? clamp(dvp.ratio ** 0.7, 0.85, 1.18) : 1;
    const envFactor = implied !== null ? clamp((implied / 22.5) ** 0.5, 0.88, 1.12) : 1;

    let cb: CbMatchup | null = null;
    if (p.pos === 'WR') {
      const spot = wrSpot.get(p.id);
      if (!cornersByTeam.has(opp)) cornersByTeam.set(opp, cornerSpots(input.defenders, opp));
      const defender = spot ? cornersByTeam.get(opp)!.get(CB_FOR_WR_SPOT[spot]) : undefined;
      const cov = defender ? input.coverage.get(normName(defender.name)) : undefined;
      if (defender && cov && cov.targets >= 8) {
        // Pull small samples toward league average before comparing.
        const k = 30;
        const ypt = (cov.yards + lgYpt * k) / (cov.targets + k);
        const cmp = (cov.completions + lgCmp * k) / (cov.targets + k);
        const factor = clamp((ypt / lgYpt) ** 0.6 * (cmp / lgCmp) ** 0.4, 0.82, 1.22);
        cb = {
          id: defender.id,
          name: defender.name,
          spot: CB_FOR_WR_SPOT[spot!],
          targets: Math.round(cov.targets),
          yardsPerTarget: r1(cov.yards / cov.targets),
          catchPct: Math.round((cov.completions / cov.targets) * 100),
          tds: Math.round(cov.tds),
          rank: rankOf.get(normName(defender.name)) ?? 0,
          of: yptRank.length,
          factor: Math.round(factor * 100) / 100,
        };
        const where = spot === 'SWR' ? 'in the slot' : spot === 'LWR' ? 'on the left side' : 'on the right side';
        const rankText = cb.rank ? ` (${cb.rank === 1 ? 'the most' : `${ordinal(cb.rank)} most`} yards per target of ${cb.of} corners)` : '';
        reasons.push(
          `Likely matchup: ${defender.name} (${cb.spot}) while ${p.name.split(' ').slice(-1)[0]} lines up ${where}. He allows ${cb.yardsPerTarget} yards per target and a ${cb.catchPct}% catch rate, with ${cb.tds} TD${cb.tds === 1 ? '' : 's'} allowed${rankText}.`,
        );
      }
    }

    if (dvp) {
      const pct = Math.round((dvp.ratio - 1) * 100);
      const fromTop = dvp.rank;
      const fromBottom = dvp.of - dvp.rank + 1;
      const desc =
        fromTop <= dvp.of / 2
          ? fromTop === 1 ? 'most' : `${ordinal(fromTop)} most`
          : fromBottom === 1 ? 'fewest' : `${ordinal(fromBottom)} fewest`;
      reasons.push(`${opp} allows the ${desc} PPR points to ${p.pos}s (${pct >= 0 ? '+' : ''}${pct}% vs. average).`);
    }
    if (implied !== null) {
      const fav = g.spread === null ? null : (home ? g.spread : -g.spread);
      const line = fav === null ? '' : fav > 0 ? `, favored by ${Math.abs(fav)}` : fav < 0 ? `, ${Math.abs(fav)}-point underdog` : ', even game';
      reasons.push(`Vegas: ${p.team} projected for ${implied} points (total ${g.total}${line}).`);
    }

    const receiving = cb ? 0.6 * cb.factor + 0.4 * dvpFactor : dvpFactor;
    const mult = Math.round(receiving * envFactor * 100) / 100;
    out[p.id] = { opp, home, implied, dvp, cb, mult, grade: gradeFor(mult), reasons };
  }
  return out;
}
