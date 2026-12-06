/**
 * Report Card: grades a fantasy team (and its draft) against the rest of its league,
 * or against a typical team when only the user's roster is known. No app
 * dependencies, so it runs in tests.
 */
import { letterGrade } from './draftEngine.ts';
import type { TradeValue } from './tradeEngine.ts';
import type { LeagueSettings, Player, Position } from './types.ts';

export type Letter = 'A+' | 'A' | 'B' | 'C' | 'D' | 'F';
const GROUPS: Position[] = ['QB', 'RB', 'WR', 'TE'];

export interface LeagueTeam {
  id: string;
  name: string;
  playerIds: string[];
}

export interface DraftPick {
  playerId: string;
  teamId: string;
  round: number;
  pickNo: number;
  /** Set when the player went to a different team than the one on the draft board (a traded pick). */
  boardTeamId?: string;
  /** The draft board column (slot) the pick was made from. */
  slot?: number;
}

export interface GroupGrade {
  pos: Position | 'Bench';
  grade: Letter;
  /** Rest-of-season points (or trade value for the bench) of the players counted. */
  score: number;
  /** League average for the same group (or a typical team's). */
  average: number;
  rank: number | null;
  of: number | null;
  players: Player[];
}

export interface PickReview {
  player: Player;
  round: number;
  pickNo: number;
  /** Where the player ranks now by rest-of-season value. */
  valueRank: number;
  /** Positive: he's worth more now than where he was picked. */
  delta: number;
}

export interface ReportCard {
  overall: { grade: Letter; points: number; average: number; rank: number | null; of: number | null };
  groups: GroupGrade[];
  strengths: string[];
  weaknesses: string[];
  alerts: string[];
  tradeIdeas: string[];
  /** Best unrostered players at weak positions (league sync only). */
  waiverTargets: Player[];
  weakPositions: Position[];
  draft: {
    grade: Letter;
    rank: number | null;
    of: number | null;
    steals: PickReview[];
    misses: PickReview[];
    picks: PickReview[];
  } | null;
}

/** How many players at each position a lineup counts, including a share of the flex spots. */
export function groupSizes(s: LeagueSettings): Record<Position, number> {
  const slot = (k: string) => (s.slots as Record<string, number | undefined>)[k] ?? 0;
  const flex = slot('FLEX') + slot('WRRB_FLEX') + slot('REC_FLEX');
  return {
    QB: slot('QB') + slot('SUPER_FLEX'),
    RB: slot('RB') + Math.ceil(flex / 2),
    WR: slot('WR') + Math.ceil(flex / 2),
    TE: slot('TE'),
    K: slot('K'),
    DEF: slot('DEF'),
  };
}

function ratioLetter(ratio: number): Letter {
  if (ratio >= 1.12) return 'A+';
  if (ratio >= 1.05) return 'A';
  if (ratio >= 0.97) return 'B';
  if (ratio >= 0.9) return 'C';
  if (ratio >= 0.82) return 'D';
  return 'F';
}

function rankLetter(rank: number, of: number): Letter {
  return letterGrade(rank, of) as Letter;
}

const r0 = (n: number) => Math.round(n);

interface TeamGroups {
  groups: Record<Position, { score: number; players: Player[] }>;
  bench: { score: number; players: Player[] };
  lineup: number;
}

function analyzeTeam(ids: string[], players: Record<string, Player>, values: Map<string, TradeValue>, s: LeagueSettings): TeamGroups {
  const sizes = groupSizes(s);
  const roster = ids.map((id) => players[id]).filter((p): p is Player => !!p);
  const ros = (p: Player) => values.get(p.id)?.ros ?? 0;
  const used = new Set<string>();
  const groups = {} as TeamGroups['groups'];
  for (const pos of [...GROUPS, 'K', 'DEF'] as Position[]) {
    const top = roster.filter((p) => p.pos === pos).sort((a, b) => ros(b) - ros(a)).slice(0, sizes[pos]);
    top.forEach((p) => used.add(p.id));
    groups[pos] = { score: top.reduce((t, p) => t + ros(p), 0), players: top };
  }
  const benchPlayers = roster
    .filter((p) => !used.has(p.id))
    .sort((a, b) => (values.get(b.id)?.value ?? 0) - (values.get(a.id)?.value ?? 0))
    .slice(0, 5);
  const bench = { score: benchPlayers.reduce((t, p) => t + (values.get(p.id)?.value ?? 0), 0), players: benchPlayers };
  const lineup = Object.values(groups).reduce((t, g) => t + g.score, 0);
  return { groups, bench, lineup };
}

/** A typical team's group scores, built from the league-wide player pool, for leagues we can't see. */
function typicalTeam(players: Record<string, Player>, values: Map<string, TradeValue>, s: LeagueSettings): TeamGroups {
  const sizes = groupSizes(s);
  const groups = {} as TeamGroups['groups'];
  for (const pos of [...GROUPS, 'K', 'DEF'] as Position[]) {
    const pool = Object.values(players)
      .filter((p) => p.pos === pos && values.has(p.id))
      .sort((a, b) => (values.get(b.id)!.ros) - (values.get(a.id)!.ros));
    let score = 0;
    for (let k = 0; k < sizes[pos]; k++) score += values.get(pool[Math.floor(k * s.teams + s.teams / 2)]?.id ?? '')?.ros ?? 0;
    groups[pos] = { score, players: [] };
  }
  const all = [...values.values()].sort((a, b) => b.value - a.value);
  const startersPerTeam = Object.values(sizes).reduce((t, n) => t + n, 0);
  const benchStart = startersPerTeam * s.teams;
  let bench = 0;
  for (let k = 0; k < 5; k++) bench += all[benchStart + Math.floor(k * s.teams + s.teams / 2)]?.value ?? 0;
  return { groups, bench: { score: bench, players: [] }, lineup: Object.values(groups).reduce((t, g) => t + g.score, 0) };
}

const nameList = (ps: Player[]) => ps.slice(0, 3).map((p) => p.name).join(', ');

export function gradeTeam(input: {
  myTeamId: string;
  teams: LeagueTeam[];
  players: Record<string, Player>;
  values: Map<string, TradeValue>;
  settings: LeagueSettings;
  picks?: DraftPick[];
  /** League sync: we know every roster, so we can compare and find free agents. */
  leagueKnown: boolean;
}): ReportCard {
  const { players, values, settings: s } = input;
  const me = input.teams.find((t) => t.id === input.myTeamId);
  if (!me) throw new Error('Team not found in the league.');
  const mine = analyzeTeam(me.playerIds, players, values, s);
  const others = input.leagueKnown ? input.teams.filter((t) => t.id !== me.id).map((t) => analyzeTeam(t.playerIds, players, values, s)) : [];
  const all = input.leagueKnown ? [mine, ...others] : [];
  const typical = input.leagueKnown ? null : typicalTeam(players, values, s);

  const rankAmong = (pick: (t: TeamGroups) => number) => {
    if (!all.length) return { rank: null, of: null, average: pick(typical!) };
    const sorted = [...all].sort((a, b) => pick(b) - pick(a));
    return { rank: sorted.indexOf(mine) + 1, of: all.length, average: all.reduce((t, x) => t + pick(x), 0) / all.length };
  };
  const letter = (score: number, r: { rank: number | null; of: number | null; average: number }) =>
    r.rank && r.of ? rankLetter(r.rank, r.of) : ratioLetter(r.average > 0 ? score / r.average : 1);

  const groups: GroupGrade[] = GROUPS.filter((pos) => groupSizes(s)[pos] > 0).map((pos) => {
    const r = rankAmong((t) => t.groups[pos].score);
    const score = mine.groups[pos].score;
    return { pos, grade: letter(score, r), score: r0(score), average: r0(r.average), rank: r.rank, of: r.of, players: mine.groups[pos].players };
  });
  const benchR = rankAmong((t) => t.bench.score);
  groups.push({ pos: 'Bench', grade: letter(mine.bench.score, benchR), score: r0(mine.bench.score), average: r0(benchR.average), rank: benchR.rank, of: benchR.of, players: mine.bench.players });

  const overallR = rankAmong((t) => t.lineup);
  const overall = { grade: letter(mine.lineup, overallR), points: r0(mine.lineup), average: r0(overallR.average), rank: overallR.rank, of: overallR.of };

  const describe = (g: GroupGrade) => {
    const who = g.players.length ? ` (${nameList(g.players)})` : '';
    const where = g.rank && g.of ? `${g.rank} of ${g.of} teams` : `${g.score >= g.average ? 'above' : 'below'} a typical team`;
    const unit = g.pos === 'Bench' ? 'value' : 'rest-of-season points';
    return `${g.pos === 'Bench' ? 'Bench depth' : `${g.pos}s`}${who}: ${g.score} ${unit}, ${where}.`;
  };
  const strengths = groups.filter((g) => g.grade === 'A+' || g.grade === 'A').map(describe);
  const weakGroups = groups.filter((g) => g.grade === 'D' || g.grade === 'F');
  const weaknesses = weakGroups.map(describe);
  if (!strengths.length) {
    const best = [...groups].sort((a, b) => b.score / Math.max(b.average, 1) - a.score / Math.max(a.average, 1))[0];
    if (best) strengths.push(describe(best));
  }
  if (!weaknesses.length) {
    const worst = [...groups].sort((a, b) => a.score / Math.max(a.average, 1) - b.score / Math.max(b.average, 1))[0];
    if (worst && worst.grade !== 'A+' && worst.grade !== 'A' && worst.score < worst.average) weaknesses.push(describe(worst));
  }
  const weakPositions = weakGroups.map((g) => g.pos).filter((p): p is Position => p !== 'Bench');

  // Injured starters and thin spots.
  const alerts: string[] = [];
  const starters = GROUPS.flatMap((pos) => mine.groups[pos].players);
  const hurt = starters.filter((p) => p.injury && /out|ir|pup|sus|doubtful/i.test(p.injury));
  if (hurt.length) alerts.push(`Injured starters: ${hurt.map((p) => `${p.name} (${p.injury})`).join(', ')}. Your grade counts the games they're expected to miss.`);
  for (const pos of ['RB', 'WR'] as Position[]) {
    const count = me.playerIds.filter((id) => players[id]?.pos === pos).length;
    if (count <= groupSizes(s)[pos]) alerts.push(`No ${pos} depth: one injury leaves a hole in your lineup.`);
  }

  // Trade ideas: surplus at a strong spot for help at a weak one.
  const tradeIdeas: string[] = [];
  const strongPositions = groups.filter((g) => g.grade === 'A+' || g.grade === 'A' || g.grade === 'B').map((g) => g.pos).filter((p): p is Position => p !== 'Bench');
  for (const weak of weakPositions) {
    for (const strong of strongPositions) {
      if (strong === weak) continue;
      const surplus = me.playerIds
        .map((id) => players[id])
        .filter((p) => p && p.pos === strong && !mine.groups[strong].players.includes(p))
        .sort((a, b) => (values.get(b.id)?.value ?? 0) - (values.get(a.id)?.value ?? 0))[0];
      if (!surplus || (values.get(surplus.id)?.value ?? 0) < 8) continue;
      let idea = `Trade ${strong} depth (${surplus.name}) for ${weak} help.`;
      if (input.leagueKnown) {
        const v = values.get(surplus.id)!.value;
        const targets = input.teams
          .filter((t) => t.id !== me.id)
          .flatMap((t) => t.playerIds.map((id) => players[id]).filter((p) => p && p.pos === weak))
          .filter((p) => Math.abs((values.get(p.id)?.value ?? 0) - v) <= v * 0.25)
          .sort((a, b) => (values.get(b.id)?.ros ?? 0) - (values.get(a.id)?.ros ?? 0))
          .slice(0, 3);
        if (targets.length) idea += ` Similar value in your league: ${targets.map((p) => p.name).join(', ')}.`;
      }
      tradeIdeas.push(idea);
      break;
    }
  }

  // Free agents at weak positions (league sync only).
  let waiverTargets: Player[] = [];
  if (input.leagueKnown && weakPositions.length) {
    const rostered = new Set(input.teams.flatMap((t) => t.playerIds));
    waiverTargets = Object.values(players)
      .filter((p) => weakPositions.includes(p.pos) && !rostered.has(p.id) && values.has(p.id) && !/out|ir/i.test(p.injury ?? ''))
      .sort((a, b) => (values.get(b.id)?.ros ?? 0) - (values.get(a.id)?.ros ?? 0))
      .slice(0, 5);
  }

  // Draft review.
  let draft: ReportCard['draft'] = null;
  if (input.picks?.length) {
    const byValue = [...values.entries()].sort((a, b) => b[1].value - a[1].value);
    const valueRank = new Map(byValue.map(([id], i) => [id, i + 1]));
    const reviews = (teamId: string) =>
      input.picks!
        .filter((p) => p.teamId === teamId && players[p.playerId])
        .map((p) => {
          const vr = valueRank.get(p.playerId) ?? byValue.length + 1;
          return { player: players[p.playerId], round: p.round, pickNo: p.pickNo, valueRank: vr, delta: p.pickNo - vr };
        });
    const mineReviews = reviews(me.id).sort((a, b) => a.pickNo - b.pickNo);
    if (mineReviews.length) {
      const teamValue = (teamId: string) =>
        input.picks!.filter((p) => p.teamId === teamId).reduce((t, p) => t + (values.get(p.playerId)?.value ?? 0), 0);
      const draftTeams = [...new Set(input.picks.map((p) => p.teamId))];
      const sorted = draftTeams.map((id) => ({ id, v: teamValue(id) })).sort((a, b) => b.v - a.v);
      const rank = sorted.findIndex((x) => x.id === me.id) + 1;
      draft = {
        grade: rankLetter(rank, sorted.length),
        rank,
        of: sorted.length,
        steals: [...mineReviews].filter((r) => r.delta > 10).sort((a, b) => b.delta - a.delta).slice(0, 3),
        misses: [...mineReviews].filter((r) => r.delta < -20 && r.round <= 8).sort((a, b) => a.delta - b.delta).slice(0, 3),
        picks: mineReviews,
      };
    }
  }

  return { overall, groups, strengths, weaknesses, alerts, tradeIdeas, waiverTargets, weakPositions, draft };
}
