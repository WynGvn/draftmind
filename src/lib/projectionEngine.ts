/**
 * Fantasy Scout projection model.
 *
 * For every player it learns two things from recent games:
 *   1. Role: his share of his team's pass attempts, carries and targets.
 *   2. Efficiency: what he does per attempt, carry and target, pulled toward
 *      league averages when the sample is small.
 * It then projects forward using his current team's volume, his injury status,
 * and who else is healthy on that team. Volume left behind by injured or departed
 * players is handed to healthy teammates, mostly at the same position and mostly
 * to whoever is next on the depth chart. That is how a backup who is "the only
 * option" gets a starter's workload.
 *
 * This file has no app or network dependencies so it can run in the app, on a
 * server, or in tests.
 */
import type { Player, Position, StatLine } from './types.ts';

export interface GameLog {
  playerId: string;
  season: number;
  week: number;
  /** Team the player played for in that game, when known. */
  team: string | null;
  stats: StatLine;
}

export interface ProjectionContext {
  /** Number of games in a full-season projection. */
  seasonGames: number;
}

export interface PlayerProjection {
  id: string;
  /** Per game when he plays, in his current role. */
  perGame: StatLine;
  /** Next game, with the chance he plays factored in. */
  week: StatLine;
  /** Full season, with expected missed games factored in. */
  season: StatLine;
  /** Chance he plays the next game (0–1). */
  availability: number;
  expectedGames: number;
  /** Plain-language reasons behind the projection. */
  notes: string[];
}

// ---------- Model constants ----------

/** Weight of each older game relative to the one after it. */
const GAME_DECAY = 0.88;
/** Extra discount for games from earlier seasons. */
const PRIOR_SEASON = 0.7;

const LEAGUE_TEAM = { pass_att: 34, rush_att: 26, rec_tgt: 32 };

interface Efficiency {
  catchRate: number;
  ydPerTgt: number;
  tdPerTgt: number;
  ypc: number;
  tdPerRush: number;
  cmp: number;
  ypa: number;
  tdPerAtt: number;
  intPerAtt: number;
  fumPerTouch: number;
}

const LEAGUE_EFF: Record<'QB' | 'RB' | 'WR' | 'TE', Efficiency> = {
  QB: { catchRate: 0.6, ydPerTgt: 7, tdPerTgt: 0.04, ypc: 5.2, tdPerRush: 0.045, cmp: 0.645, ypa: 7.0, tdPerAtt: 0.045, intPerAtt: 0.023, fumPerTouch: 0.006 },
  RB: { catchRate: 0.77, ydPerTgt: 6.0, tdPerTgt: 0.03, ypc: 4.3, tdPerRush: 0.03, cmp: 0.6, ypa: 6, tdPerAtt: 0.03, intPerAtt: 0.03, fumPerTouch: 0.006 },
  WR: { catchRate: 0.64, ydPerTgt: 8.2, tdPerTgt: 0.045, ypc: 6.5, tdPerRush: 0.02, cmp: 0.6, ypa: 6, tdPerAtt: 0.03, intPerAtt: 0.03, fumPerTouch: 0.006 },
  TE: { catchRate: 0.7, ydPerTgt: 7.2, tdPerTgt: 0.045, ypc: 4.5, tdPerRush: 0.02, cmp: 0.6, ypa: 6, tdPerAtt: 0.03, intPerAtt: 0.03, fumPerTouch: 0.006 },
};
/** Backup quarterbacks are pulled toward a lower bar than starters. */
const BACKUP_QB_EFF: Partial<Efficiency> = { cmp: 0.615, ypa: 6.3, tdPerAtt: 0.034, intPerAtt: 0.028 };

/** Sample size (attempts, carries, targets) at which a player's own rate gets half the weight. */
const REGRESS = { pass: 200, rush: 80, rec: 50, touch: 150 };

/** Typical share of team volume by position and depth-chart spot, for players with little history. */
const ROLE_PRIOR: Record<'rush' | 'tgt' | 'pass', Partial<Record<Position, number[]>>> = {
  rush: { RB: [0.45, 0.22, 0.08, 0.03], QB: [0.08, 0.01], WR: [0.02, 0.01, 0.005] },
  tgt: { WR: [0.22, 0.17, 0.12, 0.05, 0.02], TE: [0.15, 0.06, 0.02], RB: [0.1, 0.05, 0.02] },
  pass: { QB: [1, 0, 0] },
};
/** How much history (in decay-weighted games) the role prior is worth. */
const PRIOR_GAMES = 1.5;

/** Chance of playing the next game, by Sleeper injury status. */
const WEEK_AVAILABILITY: Record<string, number> = {
  questionable: 0.75, doubtful: 0.15, out: 0, ir: 0, pup: 0, sus: 0, na: 0, cov: 0, dnr: 0,
};
/** Expected games missed over a season, by injury status. */
const SEASON_MISSED: Record<string, number> = {
  questionable: 0.4, doubtful: 1, out: 1.5, ir: 6, pup: 6, sus: 3, na: 4, cov: 1, dnr: 2,
};
/** Background chance of missing any given game. */
const BASE_MISS_RATE: Record<Position, number> = { QB: 0.07, RB: 0.12, WR: 0.09, TE: 0.09, K: 0.01, DEF: 0 };

/** When a player is out, how readily teammates at other positions absorb his volume. */
const AFFINITY = {
  rush: (from: Position, to: Position) =>
    // Quarterbacks never absorb running back carries; a QB's own runs stay with QBs.
    from === to ? 1 : from === 'QB' ? 0 : ({ QB: 0, RB: 1, WR: 0.03, TE: 0, K: 0, DEF: 0 } as Record<Position, number>)[to],
  tgt: (from: Position, to: Position) =>
    from === to ? 1 : (from === 'WR' && to === 'TE') || (from === 'TE' && to === 'WR') ? 0.5 : 0.3,
  pass: (from: Position, to: Position) => (from === to ? 1 : 0),
};

const SKILL: Position[] = ['QB', 'RB', 'WR', 'TE'];
type Usage = 'rush' | 'tgt' | 'pass';
const USAGE_KEY: Record<Usage, 'rush_att' | 'rec_tgt' | 'pass_att'> = { rush: 'rush_att', tgt: 'rec_tgt', pass: 'pass_att' };

// ---------- Helpers ----------

const n = (line: StatLine, key: string) => line[key] ?? 0;
const statusKey = (s: string | null) => (s ?? '').toLowerCase();
const clamp = (v: number, lo: number, hi: number) => Math.max(lo, Math.min(hi, v));
const round = (v: number, d = 2) => Math.round(v * 10 ** d) / 10 ** d;

function played(stats: StatLine): boolean {
  return n(stats, 'gp') > 0 || n(stats, 'pass_att') + n(stats, 'rush_att') + n(stats, 'rec_tgt') > 0 || n(stats, 'off_snp') > 0;
}

/** Blends an observed rate with a prior; the prior counts as `k` units of sample. */
function shrink(made: number, attempts: number, prior: number, k: number): number {
  return (made + prior * k) / (attempts + k);
}

function priorShare(usage: Usage, p: Player): number {
  const byDepth = ROLE_PRIOR[usage][p.pos];
  if (!byDepth) return 0;
  const depth = p.depth && p.depth > 0 ? p.depth : byDepth.length + 1;
  return byDepth[depth - 1] ?? byDepth[byDepth.length - 1] * 0.5;
}

export function weekAvailability(p: Player): number {
  return WEEK_AVAILABILITY[statusKey(p.injury)] ?? 1;
}

export function expectedGames(p: Player, seasonGames: number): number {
  const missed = Math.min(seasonGames, SEASON_MISSED[statusKey(p.injury)] ?? 0);
  return round((seasonGames - missed) * (1 - BASE_MISS_RATE[p.pos]), 1);
}

/** Season-long change for age and experience. */
function ageFactor(p: Player): number {
  const age = p.age ?? 26;
  const exp = p.exp ?? 3;
  switch (p.pos) {
    case 'RB':
      return age >= 27 ? 1 - 0.05 * (age - 26) : exp <= 1 ? 1.04 : 1;
    case 'WR':
      return age >= 30 ? 1 - 0.04 * (age - 29) : exp >= 1 && exp <= 2 ? 1.05 : 1;
    case 'TE':
      return age >= 31 ? 1 - 0.04 * (age - 30) : exp >= 1 && exp <= 3 ? 1.05 : 1;
    case 'QB':
      return age >= 36 ? 1 - 0.03 * (age - 35) : exp >= 1 && exp <= 2 ? 1.03 : 1;
    default:
      return 1;
  }
}

// ---------- Step 1: history ----------

interface History {
  /** Decay weight of each game played, newest first. */
  games: { log: GameLog; weight: number }[];
  weightSum: number;
}

function buildHistories(logs: GameLog[]): Map<string, History> {
  const byPlayer = new Map<string, GameLog[]>();
  for (const log of logs) {
    if (!played(log.stats)) continue;
    const list = byPlayer.get(log.playerId) ?? [];
    list.push(log);
    byPlayer.set(log.playerId, list);
  }
  const latestSeason = logs.reduce((m, l) => Math.max(m, l.season), 0);
  const out = new Map<string, History>();
  for (const [id, list] of byPlayer) {
    list.sort((a, b) => b.season - a.season || b.week - a.week);
    const games = list.map((log, i) => ({
      log,
      weight: GAME_DECAY ** i * PRIOR_SEASON ** (latestSeason - log.season),
    }));
    out.set(id, { games, weightSum: games.reduce((t, g) => t + g.weight, 0) });
  }
  return out;
}

type TeamGameKey = string;
const teamGameKey = (team: string, season: number, week: number): TeamGameKey => `${team}|${season}|${week}`;

/** Team totals for every team-game, and a recency-weighted per-game average for each team. */
function buildTeamVolume(logs: GameLog[], players: Record<string, Player>) {
  const totals = new Map<TeamGameKey, { pass_att: number; rush_att: number; rec_tgt: number }>();
  for (const log of logs) {
    const team = log.team ?? players[log.playerId]?.team;
    if (!team) continue;
    const key = teamGameKey(team, log.season, log.week);
    const t = totals.get(key) ?? { pass_att: 0, rush_att: 0, rec_tgt: 0 };
    t.pass_att += n(log.stats, 'pass_att');
    t.rush_att += n(log.stats, 'rush_att');
    t.rec_tgt += n(log.stats, 'rec_tgt');
    totals.set(key, t);
  }

  const byTeam = new Map<string, { season: number; week: number; t: { pass_att: number; rush_att: number; rec_tgt: number } }[]>();
  for (const [key, t] of totals) {
    if (t.pass_att + t.rush_att < 20) continue; // partial data for that game
    const [team, season, week] = key.split('|');
    const list = byTeam.get(team) ?? [];
    list.push({ season: Number(season), week: Number(week), t });
    byTeam.set(team, list);
  }

  const latestSeason = logs.reduce((m, l) => Math.max(m, l.season), 0);
  const perGame = new Map<string, typeof LEAGUE_TEAM>();
  for (const [team, list] of byTeam) {
    list.sort((a, b) => b.season - a.season || b.week - a.week);
    const acc = { pass_att: 0, rush_att: 0, rec_tgt: 0 };
    let wSum = 0;
    list.forEach((g, i) => {
      const w = 0.9 ** i * PRIOR_SEASON ** (latestSeason - g.season);
      acc.pass_att += g.t.pass_att * w;
      acc.rush_att += g.t.rush_att * w;
      acc.rec_tgt += g.t.rec_tgt * w;
      wSum += w;
    });
    const k = 2; // pull small samples toward league average
    perGame.set(team, {
      pass_att: (acc.pass_att + LEAGUE_TEAM.pass_att * k) / (wSum + k),
      rush_att: (acc.rush_att + LEAGUE_TEAM.rush_att * k) / (wSum + k),
      rec_tgt: (acc.rec_tgt + LEAGUE_TEAM.rec_tgt * k) / (wSum + k),
    });
  }
  return { totals, perGame };
}

// ---------- Step 2: each player's role and efficiency ----------

interface Profile {
  player: Player;
  share: Record<Usage, number>;
  eff: Efficiency;
  /** Decay-weighted games of history. */
  sample: number;
  /** Recency-weighted pass attempts per game played. */
  passPerGame: number;
}

function buildProfile(
  p: Player,
  hist: History | undefined,
  teamTotals: Map<TeamGameKey, { pass_att: number; rush_att: number; rec_tgt: number }>,
  players: Record<string, Player>,
): Profile {
  const pos = p.pos as 'QB' | 'RB' | 'WR' | 'TE';
  const league = LEAGUE_EFF[pos];
  const sums: Record<string, number> = {};
  const share: Record<Usage, number> = { rush: 0, tgt: 0, pass: 0 };
  let shareWeight = 0;

  for (const { log, weight } of hist?.games ?? []) {
    for (const key of ['pass_att', 'pass_cmp', 'pass_yd', 'pass_td', 'pass_int', 'rush_att', 'rush_yd', 'rush_td', 'rec_tgt', 'rec', 'rec_yd', 'rec_td', 'fum_lost']) {
      sums[key] = (sums[key] ?? 0) + n(log.stats, key) * weight;
    }
    const team = log.team ?? players[log.playerId]?.team;
    const totals = team ? teamTotals.get(teamGameKey(team, log.season, log.week)) : undefined;
    if (totals && totals.pass_att + totals.rush_att >= 20) {
      for (const u of ['rush', 'tgt', 'pass'] as Usage[]) {
        const teamVol = totals[USAGE_KEY[u]];
        if (teamVol > 0) share[u] += (n(log.stats, USAGE_KEY[u]) / teamVol) * weight;
      }
      shareWeight += weight;
    }
  }

  for (const u of ['rush', 'tgt', 'pass'] as Usage[]) {
    share[u] = (share[u] + priorShare(u, p) * PRIOR_GAMES) / (shareWeight + PRIOR_GAMES);
  }

  // Quarterbacks: the depth chart decides who throws; history decides how well.
  if (pos === 'QB') share.pass = p.depth === 1 ? 1 : 0;

  const s = (k: string) => sums[k] ?? 0;
  const isBackupQb = pos === 'QB' && p.depth !== 1;
  const passPrior = isBackupQb ? { ...league, ...BACKUP_QB_EFF } : league;
  const touches = s('rush_att') + s('rec');
  const eff: Efficiency = {
    catchRate: shrink(s('rec'), s('rec_tgt'), league.catchRate, REGRESS.rec),
    ydPerTgt: shrink(s('rec_yd'), s('rec_tgt'), league.ydPerTgt, REGRESS.rec),
    tdPerTgt: shrink(s('rec_td'), s('rec_tgt'), league.tdPerTgt, REGRESS.rec * 2),
    ypc: shrink(s('rush_yd'), s('rush_att'), league.ypc, REGRESS.rush),
    tdPerRush: shrink(s('rush_td'), s('rush_att'), league.tdPerRush, REGRESS.rush * 2),
    cmp: shrink(s('pass_cmp'), s('pass_att'), passPrior.cmp, REGRESS.pass),
    ypa: shrink(s('pass_yd'), s('pass_att'), passPrior.ypa, REGRESS.pass),
    tdPerAtt: shrink(s('pass_td'), s('pass_att'), passPrior.tdPerAtt, REGRESS.pass * 1.5),
    intPerAtt: shrink(s('pass_int'), s('pass_att'), passPrior.intPerAtt, REGRESS.pass * 1.5),
    fumPerTouch: shrink(s('fum_lost'), touches, league.fumPerTouch, REGRESS.touch),
  };
  const sample = hist?.weightSum ?? 0;
  return { player: p, share, eff, sample, passPerGame: sample > 0 ? s('pass_att') / sample : 0 };
}

// ---------- Step 3: hand out a team's volume ----------

interface Allocation {
  /** Expected share of team volume per team game, availability included. */
  expected: Map<string, number>;
  /** Share when the player does play (expected / availability). */
  whenPlaying: Map<string, number>;
  /** Volume share each player gains from each absent teammate. */
  gains: Map<string, { from: string; share: number }[]>;
}

/**
 * Splits one kind of volume (carries, targets or pass attempts) among a team's players.
 * Shares belonging to players who will miss time, plus volume from players no longer
 * on the team, go to available teammates by position fit, current role and depth chart.
 */
function allocate(usage: Usage, team: Profile[], availability: Map<string, number>): Allocation {
  const expected = new Map<string, number>();
  const whenPlaying = new Map<string, number>();
  const gains = new Map<string, { from: string; share: number }[]>();

  let base = team.map((pr) => ({ pr, s: pr.share[usage] }));
  const total = base.reduce((t, x) => t + x.s, 0);
  // Too many mouths (a new arrival brought his old role): scale everyone down.
  if (total > 1) base = base.map((x) => ({ ...x, s: x.s / total }));
  const departed = usage === 'pass' ? 0 : Math.max(0, 1 - Math.min(total, 1));

  const avail = (id: string) => availability.get(id) ?? 1;
  for (const { pr, s } of base) expected.set(pr.player.id, s * avail(pr.player.id));

  const depthPriority = (p: Player) => {
    const d = p.depth && p.depth > 0 ? p.depth : 4;
    return usage === 'pass' ? 1 / d ** 3 : 1 / d;
  };
  const floor = usage === 'pass' ? 0.05 : 0.03;

  const give = (amount: number, fromId: string | null, fromPos: Position | null) => {
    if (amount <= 1e-6) return;
    const weights = base
      .filter(({ pr }) => pr.player.id !== fromId && avail(pr.player.id) > 0)
      .filter(({ pr }) => (usage === 'pass' ? pr.player.pos === 'QB' : true))
      .map(({ pr, s }) => {
        const fit = fromPos ? AFFINITY[usage](fromPos, pr.player.pos) : 1;
        return { pr, w: avail(pr.player.id) * (s + floor) * fit * depthPriority(pr.player) };
      })
      .filter((x) => x.w > 0);
    const wSum = weights.reduce((t, x) => t + x.w, 0);
    if (wSum <= 0) return;
    for (const { pr, w } of weights) {
      const add = (amount * w) / wSum;
      expected.set(pr.player.id, (expected.get(pr.player.id) ?? 0) + add);
      if (fromId) {
        const list = gains.get(pr.player.id) ?? [];
        list.push({ from: fromId, share: add / Math.max(avail(pr.player.id), 0.01) });
        gains.set(pr.player.id, list);
      }
    }
  };

  for (const { pr, s } of base) {
    const missing = s * (1 - avail(pr.player.id));
    give(missing, pr.player.id, pr.player.pos);
  }
  // Volume from players no longer on the team: carries go to backs, targets to receivers first.
  give(departed, null, usage === 'rush' ? 'RB' : usage === 'tgt' ? 'WR' : null);

  for (const { pr } of base) {
    const a = avail(pr.player.id);
    whenPlaying.set(pr.player.id, a > 0 ? (expected.get(pr.player.id) ?? 0) / a : 0);
  }
  return { expected, whenPlaying, gains };
}

// ---------- Step 4: stat lines and points ----------

function skillLine(pr: Profile, vol: { pass: number; rush: number; tgt: number }, passFactor: number): StatLine {
  const e = pr.eff;
  const recEff = pr.player.pos === 'QB' ? 1 : passFactor;
  const line: StatLine = {
    pass_att: vol.pass,
    pass_cmp: vol.pass * e.cmp,
    pass_yd: vol.pass * e.ypa,
    pass_td: vol.pass * e.tdPerAtt,
    pass_int: vol.pass * e.intPerAtt,
    rush_att: vol.rush,
    rush_yd: vol.rush * e.ypc,
    rush_td: vol.rush * e.tdPerRush,
    rec_tgt: vol.tgt,
    rec: vol.tgt * e.catchRate,
    rec_yd: vol.tgt * e.ydPerTgt * recEff,
    rec_td: vol.tgt * e.tdPerTgt * recEff,
  };
  line.fum_lost = (line.rush_att + line.rec) * e.fumPerTouch;
  return withPoints(line);
}

/** Adds Sleeper-style points fields so presets work everywhere. */
export function withPoints(line: StatLine): StatLine {
  const std =
    n(line, 'pass_yd') * 0.04 + n(line, 'pass_td') * 4 - n(line, 'pass_int') +
    n(line, 'rush_yd') * 0.1 + n(line, 'rush_td') * 6 +
    n(line, 'rec_yd') * 0.1 + n(line, 'rec_td') * 6 - n(line, 'fum_lost') * 2;
  return { ...line, pts_std: std, pts_half_ppr: std + n(line, 'rec') * 0.5, pts_ppr: std + n(line, 'rec') };
}

function scale(line: StatLine, factor: number): StatLine {
  const out: StatLine = {};
  for (const [k, v] of Object.entries(line)) out[k] = round(v * factor);
  return out;
}

const quickPpr = (l: StatLine) =>
  (l.pass_yd ?? 0) * 0.04 + (l.pass_td ?? 0) * 4 - (l.pass_int ?? 0) * 2 + (l.rush_yd ?? 0) * 0.1 + (l.rush_td ?? 0) * 6 +
  (l.rec ?? 0) + (l.rec_yd ?? 0) * 0.1 + (l.rec_td ?? 0) * 6 - (l.fum_lost ?? 0) * 2;

/**
 * How far to raise a role-based projection toward what the player has actually scored
 * this season (recent games count more). 1 = no change; at most +35%.
 */
export function realityLift(hist: History | undefined, line: StatLine): number {
  if (!hist?.games.length) return 1;
  const season = hist.games[0].log.season;
  const current = hist.games.filter((g) => g.log.season === season);
  if (current.length < 3) return 1;
  const sumW = current.reduce((t, g) => t + g.weight, 0);
  const actual = current.reduce((t, g) => t + quickPpr(g.log.stats) * g.weight, 0) / sumW;
  const model = quickPpr(line);
  if (model <= 1 || actual <= model) return 1;
  return clamp((0.55 * model + 0.45 * actual) / model, 1, 1.35);
}

/** Kickers and defenses: recency-weighted per-game averages of every stat. */
function averageLine(hist: History | undefined): StatLine {
  if (!hist || hist.weightSum === 0) return {};
  const sums: StatLine = {};
  for (const { log, weight } of hist.games) {
    for (const [k, v] of Object.entries(log.stats)) sums[k] = (sums[k] ?? 0) + v * weight;
  }
  const out: StatLine = {};
  for (const [k, v] of Object.entries(sums)) out[k] = v / hist.weightSum;
  return out;
}

// ---------- Public API ----------

export function projectAll(
  players: Record<string, Player>,
  logs: GameLog[],
  ctx: ProjectionContext,
): Map<string, PlayerProjection> {
  const histories = buildHistories(logs);
  const { totals, perGame: teamPerGame } = buildTeamVolume(logs, players);
  const results = new Map<string, PlayerProjection>();

  // Group fantasy-relevant players by current team.
  const byTeam = new Map<string, Player[]>();
  for (const p of Object.values(players)) {
    if (!p.team || p.pos === 'DEF') continue;
    const list = byTeam.get(p.team) ?? [];
    list.push(p);
    byTeam.set(p.team, list);
  }

  for (const [teamId, roster] of byTeam) {
    const teamVol = teamPerGame.get(teamId) ?? LEAGUE_TEAM;
    const profiles = roster
      .filter((p) => SKILL.includes(p.pos))
      // Players with no history and no depth-chart spot rarely matter.
      .filter((p) => histories.has(p.id) || (p.depth !== null && p.depth <= 4))
      .map((p) => buildProfile(p, histories.get(p.id), totals, players));
    const byId = new Map(profiles.map((pr) => [pr.player.id, pr]));

    // No QB listed first on the depth chart: the one who has thrown the most lately starts.
    const qbs = profiles.filter((pr) => pr.player.pos === 'QB');
    if (qbs.length && !qbs.some((q) => q.share.pass > 0)) {
      qbs.sort((a, b) => b.passPerGame - a.passPerGame)[0].share.pass = 1;
    }

    const weekAvail = new Map(profiles.map((pr) => [pr.player.id, weekAvailability(pr.player)]));
    const seasonAvail = new Map(
      profiles.map((pr) => [pr.player.id, expectedGames(pr.player, ctx.seasonGames) / ctx.seasonGames]),
    );

    const plans = {
      week: {
        rush: allocate('rush', profiles, weekAvail),
        tgt: allocate('tgt', profiles, weekAvail),
        pass: allocate('pass', profiles, weekAvail),
      },
      season: {
        rush: allocate('rush', profiles, seasonAvail),
        tgt: allocate('tgt', profiles, seasonAvail),
        pass: allocate('pass', profiles, seasonAvail),
      },
    };

    /** How a change at quarterback shifts receivers' yards and TDs (1 = no change). */
    const passFactor = (plan: Allocation) => {
      const qbs = profiles.filter((pr) => pr.player.pos === 'QB');
      const starter = qbs.find((pr) => pr.share.pass > 0) ?? qbs[0];
      if (!starter) return 1;
      let ypa = 0;
      let share = 0;
      for (const qb of qbs) {
        const s = plan.expected.get(qb.player.id) ?? 0;
        ypa += s * qb.eff.ypa;
        share += s;
      }
      if (share <= 0) return 1;
      return clamp(ypa / share / starter.eff.ypa, 0.75, 1.1);
    };
    const weekPassFactor = passFactor(plans.week.pass);
    const seasonPassFactor = passFactor(plans.season.pass);

    for (const pr of profiles) {
      const id = pr.player.id;
      const vol = (plan: typeof plans.week) => ({
        pass: (plan.pass.whenPlaying.get(id) ?? 0) * teamVol.pass_att,
        rush: (plan.rush.whenPlaying.get(id) ?? 0) * teamVol.rush_att,
        tgt: (plan.tgt.whenPlaying.get(id) ?? 0) * teamVol.rec_tgt,
      });
      let healthyLine = skillLine(pr, vol(plans.week), weekPassFactor);
      let seasonPerGame = skillLine(pr, vol(plans.season), seasonPassFactor);
      // Reality check: when a player has been outscoring his projected role this season,
      // meet his actual production partway. Only upward: a player whose role just grew
      // (a backup now starting) would otherwise be dragged back to his old numbers.
      const lift = realityLift(histories.get(id), healthyLine);
      if (lift > 1.02) {
        healthyLine = scale(healthyLine, lift);
        seasonPerGame = scale(seasonPerGame, lift);
      }
      const availability = weekAvail.get(id) ?? 1;
      const games = expectedGames(pr.player, ctx.seasonGames);

      const notes = explain(pr, availability, games, ctx, plans.week, teamVol, byId, weekPassFactor, profiles);
      if (lift > 1.02) notes.push(`Producing above his usual role lately: raised ${Math.round((lift - 1) * 100)}% toward his actual scoring.`);
      const age = ageFactor(pr.player);
      if (age < 0.97) notes.push(`Age ${pr.player.age}: trimmed ${Math.round((1 - age) * 100)}% for decline risk.`);
      if (age > 1.03) notes.push(`Early-career growth: bumped ${Math.round((age - 1) * 100)}%.`);

      results.set(id, {
        id,
        perGame: scale(healthyLine, 1),
        week: scale(healthyLine, availability),
        season: scale(seasonPerGame, games * age),
        availability,
        expectedGames: games,
        notes,
      });
    }
  }

  // Kickers and defenses.
  for (const p of Object.values(players)) {
    if (p.pos !== 'K' && p.pos !== 'DEF') continue;
    if (p.pos === 'K' && !p.team) continue;
    const avg = averageLine(histories.get(p.id));
    if (Object.keys(avg).length === 0) continue;
    const availability = weekAvailability(p);
    const games = expectedGames(p, ctx.seasonGames);
    results.set(p.id, {
      id: p.id,
      perGame: scale(avg, 1),
      week: scale(avg, availability),
      season: scale(avg, games),
      availability,
      expectedGames: games,
      notes: [`Based on ${Math.round(histories.get(p.id)?.games.length ?? 0)} recent games.`],
    });
  }

  return results;
}

function explain(
  pr: Profile,
  availability: number,
  games: number,
  ctx: ProjectionContext,
  plan: { rush: Allocation; tgt: Allocation; pass: Allocation },
  teamVol: typeof LEAGUE_TEAM,
  byId: Map<string, Profile>,
  passFactor: number,
  profiles: Profile[],
): string[] {
  const p = pr.player;
  const notes: string[] = [];
  if (availability === 0) notes.push(`${p.injury}: not expected to play next game.`);
  else if (availability < 1) notes.push(`${p.injury}: ${Math.round(availability * 100)}% chance to play next game.`);
  if (games < ctx.seasonGames * 0.85 && p.injury) notes.push(`Season total assumes about ${games} games.`);

  // Volume gained from absent teammates.
  const gained = new Map<string, { rush: number; tgt: number; pass: number }>();
  for (const u of ['rush', 'tgt', 'pass'] as Usage[]) {
    for (const g of plan[u].gains.get(p.id) ?? []) {
      const per = g.share * teamVol[USAGE_KEY[u]];
      const cur = gained.get(g.from) ?? { rush: 0, tgt: 0, pass: 0 };
      cur[u] += per;
      gained.set(g.from, cur);
    }
  }
  for (const [from, v] of gained) {
    const other = byId.get(from)?.player;
    if (!other) continue;
    const why = `with ${other.name} ${other.injury ?? 'out'}`;
    // Only volume that makes sense for the position: QBs take over the offense,
    // running backs gain carries and targets, receivers and tight ends gain targets.
    if (p.pos === 'QB') {
      if (v.pass >= 5) notes.push(`Starts at QB ${why}.`);
      continue;
    }
    const parts: string[] = [];
    if (p.pos === 'RB' && v.rush >= 2) parts.push(`+${v.rush.toFixed(1)} carries`);
    if (v.tgt >= 1.5) parts.push(`+${v.tgt.toFixed(1)} targets`);
    if (parts.length) notes.push(`${parts.join(', ')} per game ${why}.`);
  }

  if (passFactor < 0.97 && p.pos !== 'QB' && pr.share.tgt > 0.05) {
    const backup = profiles.find((x) => x.player.pos === 'QB' && x.share.pass === 0 && (plan.pass.expected.get(x.player.id) ?? 0) > 0.5);
    notes.push(`${backup ? `${backup.player.name} at QB` : 'Backup QB'}: receiving yards and TDs cut ${Math.round((1 - passFactor) * 100)}%.`);
  }
  if (pr.sample < 3) notes.push(p.exp === 0 ? 'Rookie: role estimated from his depth-chart spot.' : 'Little recent history: role estimated from his depth-chart spot.');
  return notes;
}
