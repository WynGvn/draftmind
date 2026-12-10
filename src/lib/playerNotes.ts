/**
 * A short, plain-language read on every player, written from his own game logs.
 *
 * News feeds only ever cover the famous. Of 906 players on the board, 242 articles
 * mentioned any of them, which left most of the list with nothing underneath it at all.
 * But a game log says plenty on its own — who is getting more work than he was a month
 * ago, who leads his backfield, who is still quiet after a team-mate went down — and it
 * says it about the deep bench as readily as about the stars.
 *
 * These notes are not predictions and they are not the projection's reasoning. They are
 * observations about what has already happened, phrased the way you would say them out
 * loud, and every one of them is checkable against the stat line next to it.
 *
 * Pure module: no app imports, no network, explicit .ts extensions, so it runs under
 * `node --experimental-strip-types` in both the build and the tests.
 */
import type { GameLog } from './projectionEngine.ts';
import type { Player, StatLine } from './types.ts';

const n = (s: StatLine, k: string) => s[k] ?? 0;

/** PPR points, standard scoring: 1 per reception, 0.1 per yard, 6 per touchdown. */
export function ppr(s: StatLine): number {
  return (
    n(s, 'pass_yd') * 0.04 +
    n(s, 'pass_td') * 4 -
    n(s, 'pass_int') * 2 +
    n(s, 'rush_yd') * 0.1 +
    n(s, 'rush_td') * 6 +
    n(s, 'rec') * 1 +
    n(s, 'rec_yd') * 0.1 +
    n(s, 'rec_td') * 6 -
    n(s, 'fum_lost') * 2 +
    n(s, 'pass_2pt') * 2 +
    n(s, 'rush_2pt') * 2 +
    n(s, 'rec_2pt') * 2
  );
}

export interface PlayerWeek {
  week: number;
  pts: number;
  stats: StatLine;
  team: string | null;
}

export interface SeasonLog {
  weeks: PlayerWeek[];
  /** Weeks of the season in which his team played and he did not appear. */
  missed: number[];
  total: number;
  perGame: number;
}

/** Everything the note writers need about one player, assembled once. */
interface Context {
  player: Player;
  log: SeasonLog;
  /** His share of his team's volume, by stat key, over a set of weeks. */
  share: (key: string, weeks: PlayerWeek[]) => number;
  /** Team-mates at the same position group, for "leads the backfield" style notes. */
  teamRank: (key: string, weeks: PlayerWeek[]) => { rank: number; of: number };
  lastPlayedWeek: number;
  seasonWeeks: number;
  /**
   * Whether his most recent appearance is old enough that "lately" would be a lie.
   *
   * The windows these writers use are his last N *appearances*, not the last N weeks.
   * For a man playing every week those are the same thing; for one who has been out
   * since Week 9 they are not, and "leads the receivers over the last 4 games" reads as
   * a description of now when it describes October. Writers that claim a current state
   * are held back when this is true; the ones that say he is absent still run.
   */
  stale: boolean;
}

const PLURAL: Record<string, [string, string]> = {
  rec_tgt: ['target', 'targets'],
  rush_att: ['carry', 'carries'],
  rec: ['catch', 'catches'],
  pass_att: ['pass attempt', 'pass attempts'],
};
const say = (key: string, v: number) => `${round(v)} ${PLURAL[key]?.[v === 1 ? 0 : 1] ?? key}`;
const round = (v: number) => (Number.isInteger(v) ? String(v) : v.toFixed(1));
const pct = (v: number) => `${Math.round(v * 100)}%`;

/** The stat that defines a player's workload, which is what a role note is about. */
function workKey(pos: string): string {
  if (pos === 'QB') return 'pass_att';
  if (pos === 'RB') return 'rush_att';
  return 'rec_tgt';
}

/** The unit a position's team-mates compete with him for. */
const GROUP_NAME: Record<string, string> = { RB: 'backfield', WR: 'receivers', TE: 'tight ends', QB: 'quarterbacks' };

// ---------- The note writers ----------
// Each returns a sentence or null. They run in order and the best few are kept, so the
// most specific observations are written first.

type Writer = (c: Context) => string | null;

/** Where he actually sits in this season's scoring, which is the first thing anyone asks. */
const scoringSoFar: Writer = (c) => {
  if (c.log.weeks.length < 2) return null;
  return `${round(c.log.total)} PPR points in ${c.log.weeks.length} games, ${round(c.log.perGame)} a game.`;
};

/** More work than he was getting, which is the note that moves a player up a board. */
const trendingUp: Writer = (c) => {
  const w = c.log.weeks;
  if (w.length < 6 || c.stale) return null;
  const key = workKey(c.player.pos);
  const recent = w.slice(-3);
  const earlier = w.slice(0, -3);
  const a = avg(recent, key);
  const b = avg(earlier, key);
  if (b < 1 || a < b * 1.3 || a - b < 1.5) return null;
  const unit = PLURAL[key]?.[1] ?? key;
  return `More work lately: ${round(a)} ${unit} a game over his last three, up from ${round(b)}.`;
};

const trendingDown: Writer = (c) => {
  const w = c.log.weeks;
  if (w.length < 6 || c.stale) return null;
  const key = workKey(c.player.pos);
  const a = avg(w.slice(-3), key);
  const b = avg(w.slice(0, -3), key);
  if (b < 2 || a > b * 0.7 || b - a < 1.5) return null;
  const unit = PLURAL[key]?.[1] ?? key;
  return `Losing work: ${round(a)} ${unit} a game over his last three, down from ${round(b)}.`;
};

/** Who is first in line on his own team — the note that settles a committee question. */
const leadsTheGroup: Writer = (c) => {
  if (c.player.pos === 'QB' || c.stale) return null;
  const key = workKey(c.player.pos);
  const recent = c.log.weeks.slice(-4);
  if (recent.length < 2) return null;
  const { rank, of } = c.teamRank(key, recent);
  if (of < 2) return null;
  const group = GROUP_NAME[c.player.pos] ?? 'his position group';
  // The share is the finding; the raw count is the arithmetic behind it. Both would not
  // fit on a list row, and the one that gets cut should be the one you can work out.
  const unit = PLURAL[key]?.[1] ?? key;
  if (rank === 1) {
    return `Leads the ${group}: ${pct(c.share(key, recent))} of ${unit} over ${recent.length} games.`;
  }
  if (rank === 2 && of >= 3) {
    return `Second in the ${group}: ${pct(c.share(key, recent))} of ${unit} over ${recent.length} games.`;
  }
  return null;
};

/** Still not involved, which is what you want to know before you waste a roster spot. */
const stillQuiet: Writer = (c) => {
  const w = c.log.weeks;
  if (w.length < 3 || c.stale) return null;
  const key = workKey(c.player.pos);
  const recent = w.slice(-3);
  const a = avg(recent, key);
  if (a > 3) return null;
  const snaps = avg(recent, 'off_snp');
  if (snaps >= 15) {
    return `On the field but not used: ${round(snaps)} snaps a game, ${round(a)} ${PLURAL[key]?.[1] ?? key}.`;
  }
  if (a <= 1.5) return `Barely involved: ${round(a)} ${PLURAL[key]?.[1] ?? key} a game over his last three.`;
  return null;
};

/** On the field, which is the precondition for everything else. */
const snapShare: Writer = (c) => {
  const recent = c.log.weeks.slice(-3);
  if (recent.length < 2 || c.stale) return null;
  // His own row carries his team's snap count for that game. Dividing his snaps by the
  // sum of his team-mates' would count eleven men on every play, which is how a receiver
  // on the field for 83% of the offence came out at 13%.
  const mine = recent.reduce((t, g) => t + n(g.stats, 'off_snp'), 0);
  const team = recent.reduce((t, g) => t + n(g.stats, 'tm_off_snp'), 0);
  if (team <= 0 || mine <= 0) return null;
  const share = mine / team;
  if (share <= 0 || share > 1.05) return null;
  if (share >= 0.8) return `On the field for ${pct(share)} of his team's offensive snaps.`;
  if (share <= 0.35) return `A part-time role: ${pct(share)} of his team's offensive snaps.`;
  return null;
};

/** Finding the end zone, or not, which is where most weekly scoring actually comes from. */
const touchdowns: Writer = (c) => {
  const w = c.log.weeks;
  if (w.length < 4 || c.stale) return null;
  const tds = sum(w, 'rec_td') + sum(w, 'rush_td');
  const opps = sum(w, 'rec_tgt') + sum(w, 'rush_att');
  if (opps < 20) return null;
  const recent = w.slice(-4);
  const recentTds = sum(recent, 'rec_td') + sum(recent, 'rush_td');
  if (recentTds >= 3) return `Finding the end zone: ${round(recentTds)} touchdowns in ${recent.length} games.`;
  if (tds === 0) return `No touchdowns yet this season on ${round(opps)} touches and targets.`;
  const rate = tds / opps;
  if (w.length >= 8 && rate < 0.025) {
    return `Volume without scores: ${round(opps)} touches and targets, ${round(tds)} touchdowns.`;
  }
  return null;
};

/** The thing a start-sit decision actually turns on. */
const consistency: Writer = (c) => {
  const w = c.log.weeks;
  if (w.length < 6) return null;
  const pts = w.map((g) => g.pts);
  const big = pts.filter((p) => p >= 18).length;
  const dud = pts.filter((p) => p < 7).length;
  if (big >= 2 && dud >= 3) return `Boom or bust: ${big} games over 18 points and ${dud} under 7.`;
  if (dud === 0 && w.length >= 8) return `Dependable: never under 7 points this season.`;
  return null;
};

/** Back in the lineup, which is usually the most important thing on the page. */
const returning: Writer = (c) => {
  const missed = c.log.missed;
  // He came back and then went out again: "back after missing 3 games" above "last
  // played five weeks ago" is two true sentences that contradict each other.
  if (missed.length < 2 || c.stale) return null;
  const last = c.log.weeks[c.log.weeks.length - 1];
  if (!last) return null;
  const gap = missed.filter((m) => m < last.week).length;
  const sinceReturn = c.log.weeks.filter((g) => g.week > Math.max(...missed.filter((m) => m < last.week), 0));
  if (gap < 2 || sinceReturn.length === 0 || sinceReturn.length > 3) return null;
  const key = workKey(c.player.pos);
  return `Back after missing ${gap} games: ${say(key, avg(sinceReturn, key))} a game in ${sinceReturn.length} since.`;
};

/** Hasn't played, which still deserves a line rather than an empty space. */
const notPlaying: Writer = (c) => {
  if (c.log.weeks.length > 0) return null;
  if (c.player.injury) return `Has not played this season (${c.player.injury}${c.player.injuryNotes ? `, ${c.player.injuryNotes}` : ''}).`;
  return `No recorded snaps this season.`;
};

/** Played a little and then disappeared, or only just arrived. */
const thinRecord: Writer = (c) => {
  const w = c.log.weeks;
  if (w.length === 0 || w.length > 2) return null;
  const key = workKey(c.player.pos);
  const weeks = w.map((g) => `Week ${g.week}`).join(' and ');
  return `Only ${w.length === 1 ? 'one game' : 'two games'} on record this season (${weeks}): ${say(key, sum(w, key))}, ${round(sum(w, 'pts'))} PPR points.`;
};

/** How long since he was on the field, when it has been a while. */
const dormant: Writer = (c) => {
  if (c.log.weeks.length === 0) return null;
  const since = c.seasonWeeks - c.lastPlayedWeek;
  if (since < 2) return null;
  return `Last played in Week ${c.lastPlayedWeek}, ${since} weeks ago.`;
};

const WRITERS: Writer[] = [
  notPlaying,
  thinRecord,
  dormant,
  returning,
  trendingUp,
  trendingDown,
  leadsTheGroup,
  stillQuiet,
  touchdowns,
  snapShare,
  consistency,
  scoringSoFar,
];

const sum = (w: PlayerWeek[], key: string) => w.reduce((t, g) => t + (key === 'pts' ? g.pts : n(g.stats, key)), 0);
const avg = (w: PlayerWeek[], key: string) => (w.length ? sum(w, key) / w.length : 0);

/**
 * Builds the season log for every player, plus a handful of notes each.
 *
 * `maxNotes` keeps the card readable; the writers are ordered so the most specific
 * observation a player has available is the one that survives the cut.
 */
export function buildPlayerNotes(
  players: Record<string, Player>,
  logs: GameLog[],
  season: number,
  maxNotes = 4,
): { notes: Record<string, string[]>; season: Record<string, SeasonLog> } {
  const thisSeason = logs.filter((l) => l.season === season);
  const seasonWeeks = thisSeason.reduce((m, l) => Math.max(m, l.week), 0);

  const byPlayer = new Map<string, PlayerWeek[]>();
  for (const l of thisSeason) {
    const played = n(l.stats, 'gp') > 0 || n(l.stats, 'off_snp') > 0 || n(l.stats, 'rec_tgt') + n(l.stats, 'rush_att') + n(l.stats, 'pass_att') > 0;
    if (!played) continue;
    const list = byPlayer.get(l.playerId) ?? [];
    list.push({ week: l.week, pts: ppr(l.stats), stats: l.stats, team: l.team });
    byPlayer.set(l.playerId, list);
  }
  for (const list of byPlayer.values()) list.sort((a, b) => a.week - b.week);

  // Team totals per week, so a player's share can be read off his own log.
  const teamWeek = new Map<string, StatLine>();
  const teamRoster = new Map<string, Set<string>>();
  for (const l of thisSeason) {
    const team = l.team ?? players[l.playerId]?.team;
    if (!team) continue;
    const key = `${team}|${l.week}`;
    const totals = teamWeek.get(key) ?? {};
    for (const k of ['rec_tgt', 'rush_att', 'pass_att', 'off_snp', 'rec', 'rec_yd', 'rush_yd']) totals[k] = (totals[k] ?? 0) + n(l.stats, k);
    teamWeek.set(key, totals);
    const roster = teamRoster.get(team) ?? new Set();
    roster.add(l.playerId);
    teamRoster.set(team, roster);
  }

  const notes: Record<string, string[]> = {};
  const seasonLogs: Record<string, SeasonLog> = {};

  for (const player of Object.values(players)) {
    const weeks = byPlayer.get(player.id) ?? [];
    const played = new Set(weeks.map((g) => g.week));
    const team = player.team;
    const missed: number[] = [];
    if (team) {
      for (let w = 1; w <= seasonWeeks; w++) {
        if (!played.has(w) && teamWeek.has(`${team}|${w}`)) missed.push(w);
      }
    }
    const total = weeks.reduce((t, g) => t + g.pts, 0);
    const log: SeasonLog = { weeks, missed, total, perGame: weeks.length ? total / weeks.length : 0 };
    seasonLogs[player.id] = log;

    const share = (key: string, subset: PlayerWeek[]) => {
      let mine = 0;
      let all = 0;
      for (const g of subset) {
        const t = teamWeek.get(`${g.team ?? team}|${g.week}`);
        if (!t) continue;
        mine += n(g.stats, key);
        all += n(t, key);
      }
      return all > 0 ? mine / all : 0;
    };

    const teamRank = (key: string, subset: PlayerWeek[]) => {
      const mates = [...(teamRoster.get(team ?? '') ?? [])].filter((id) => players[id]?.pos === player.pos);
      const window = new Set(subset.map((g) => g.week));
      const totals = mates.map((id) => ({
        id,
        v: (byPlayer.get(id) ?? []).filter((g) => window.has(g.week)).reduce((t, g) => t + n(g.stats, key), 0),
      }));
      const active = totals.filter((t) => t.v > 0);
      active.sort((a, b) => b.v - a.v);
      const rank = active.findIndex((t) => t.id === player.id) + 1;
      return { rank: rank || active.length + 1, of: active.length };
    };

    const ctx: Context = {
      player,
      log,
      share,
      teamRank,
      lastPlayedWeek: weeks.length ? weeks[weeks.length - 1].week : 0,
      seasonWeeks,
      stale: weeks.length > 0 && seasonWeeks - weeks[weeks.length - 1].week >= 2,
    };

    const written: string[] = [];
    for (const write of WRITERS) {
      if (written.length >= maxNotes) break;
      let line: string | null = null;
      try {
        line = write(ctx);
      } catch {
        line = null;
      }
      if (!line || written.includes(line)) continue;
      // "Leads the backfield" and "a part-time role" are both true of a committee back
      // and together they say nothing. The more informative one is already written.
      if (/^A part-time role/.test(line) && written.some((w) => /^Leads the /.test(w))) continue;
      written.push(line);
    }
    notes[player.id] = written;
  }

  return { notes, season: seasonLogs };
}
