/**
 * Trade analyzer. Values each player by rest-of-season points over a replacement player
 * at his position in this league's format, then compares the two sides. No app
 * dependencies, so it is testable in Node.
 */
import { leagueStarterDemand } from './draftEngine.ts';
import type { LeagueSettings, Player, Position } from './types.ts';

export interface TradeValue {
  /** Projected fantasy points for the rest of the season. */
  ros: number;
  /** Points over a replacement-level player at his position. */
  vor: number;
  /** 0–100 trade value; the most valuable player in the league is 100. */
  value: number;
}

/** Extra players on one side count for less: two quarters don't make a dollar. */
const DEPTH_WEIGHTS = [1, 0.8, 0.65, 0.5, 0.4, 0.3];

export function computeTradeValues(
  players: Player[],
  rosOf: (p: Player) => number,
  s: LeagueSettings,
): Map<string, TradeValue> {
  const demand = leagueStarterDemand(s);
  const ros = new Map(players.map((p) => [p.id, rosOf(p)]));
  const replacement = new Map<Position, number>();
  for (const pos of Object.keys(demand) as Position[]) {
    const list = players.filter((p) => p.pos === pos).map((p) => ros.get(p.id) ?? 0).sort((a, b) => b - a);
    const idx = Math.min(list.length - 1, Math.max(0, Math.round(demand[pos])));
    replacement.set(pos, list[idx] ?? 0);
  }
  const vors = players.map((p) => (ros.get(p.id) ?? 0) - (replacement.get(p.pos) ?? 0));
  const maxVor = Math.max(1, ...vors);
  // Bench players still have some value (injury cover, upside).
  const floor = maxVor * 0.08;
  const scale = (maxVor + floor) ** 1.25;
  const out = new Map<string, TradeValue>();
  players.forEach((p, i) => {
    const vor = vors[i];
    // Below replacement, value fades quickly toward zero.
    const effective = vor >= 0 ? vor + floor : floor * Math.exp(vor / (maxVor * 0.25));
    // Kickers and defenses are easy to replace from waivers, so they trade for less.
    const streamable = p.pos === 'K' || p.pos === 'DEF' ? 0.5 : 1;
    const value = ((100 * effective ** 1.25) / scale) * streamable;
    out.set(p.id, { ros: round1(ros.get(p.id) ?? 0), vor: round1(vor), value: round1(value) });
  });
  return out;
}

export interface TradeSide {
  total: number;
  players: { player: Player; value: TradeValue }[];
}

export interface TradeResult {
  give: TradeSide;
  get: TradeSide;
  /** (get − give) as a share of the larger side, −1 to 1. */
  edge: number;
  verdict: 'win' | 'fair' | 'lose';
  headline: string;
  reasons: string[];
}

function side(list: Player[], values: Map<string, TradeValue>): TradeSide {
  const players = list
    .map((player) => ({ player, value: values.get(player.id) ?? { ros: 0, vor: 0, value: 0 } }))
    .sort((a, b) => b.value.value - a.value.value);
  const total = players.reduce((t, x, i) => t + x.value.value * (DEPTH_WEIGHTS[i] ?? 0.25), 0);
  return { total: round1(total), players };
}

export function analyzeTrade(give: Player[], get: Player[], values: Map<string, TradeValue>): TradeResult {
  const g = side(give, values);
  const r = side(get, values);
  const bigger = Math.max(g.total, r.total, 1);
  const edge = (r.total - g.total) / bigger;
  const verdict: TradeResult['verdict'] = Math.abs(edge) <= 0.08 ? 'fair' : edge > 0 ? 'win' : 'lose';
  const pct = Math.round(Math.abs(edge) * 100);
  const headline =
    verdict === 'fair' ? 'Fair trade' : verdict === 'win' ? `You win this trade by ${pct}%` : `You lose this trade by ${pct}%`;

  const reasons: string[] = [];
  const best = [...g.players, ...r.players].sort((a, b) => b.value.value - a.value.value)[0];
  if (best) {
    const yours = r.players.includes(best);
    reasons.push(`${best.player.name} is the best player in the deal, and you ${yours ? 'get' : 'give up'} him.`);
  }
  if (give.length !== get.length && give.length && get.length) {
    reasons.push(
      get.length < give.length
        ? `You consolidate ${give.length} players into ${get.length}, which opens ${give.length - get.length} roster spot${give.length - get.length > 1 ? 's' : ''} for a waiver pickup.`
        : `You take on ${get.length - give.length} extra player${get.length - give.length > 1 ? 's' : ''}, so you'll need to drop someone. Extra players count for less in the totals.`,
    );
  }

  // Rest-of-season points gained or lost at each position.
  const byPos = new Map<Position, number>();
  for (const x of r.players) byPos.set(x.player.pos, (byPos.get(x.player.pos) ?? 0) + x.value.ros);
  for (const x of g.players) byPos.set(x.player.pos, (byPos.get(x.player.pos) ?? 0) - x.value.ros);
  const moves = [...byPos].filter(([, v]) => Math.abs(v) >= 5).sort((a, b) => b[1] - a[1]);
  if (moves.length) {
    reasons.push(
      `Rest of season: ${moves.map(([pos, v]) => `${v > 0 ? '+' : ''}${Math.round(v)} ${pos} points`).join(', ')}.`,
    );
  }

  for (const x of r.players) {
    if (x.player.injury) reasons.push(`${x.player.name} is listed ${x.player.injury}; his value already counts expected missed games.`);
  }
  for (const x of r.players) {
    if (x.value.vor <= 0) reasons.push(`${x.player.name} projects below a typical starter at ${x.player.pos} in your league.`);
  }
  return { give: g, get: r, edge, verdict, headline, reasons };
}

function round1(n: number): number {
  return Math.round(n * 10) / 10;
}
