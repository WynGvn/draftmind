/**
 * Projections for every league outside the NFL.
 *
 * The NFL model in projectionEngine.ts works from weekly game logs, team volume and
 * depth charts, which only the NFL publishes in that detail. For the other leagues this
 * builds the same shape of projection from what every provider does give: this season's
 * totals and the games a player has played.
 *
 * A player's rate per game is carried forward across the rest of the season and
 * discounted by the chance he plays, so a suspended striker and a fit one are not
 * projected alike.
 *
 * No app or network dependencies.
 */
import type { PlayerProjection } from './projectionEngine.ts';
import { gamesPlayed, readStat, scoreWith, statKey, type LeagueDef, type ScoringProfile } from './sports.ts';
import type { Player, StatLine } from './types.ts';

/** Stats that are already a rate, so dividing them by games played would be wrong. */
function isRate(key: string): boolean {
  return /^(avg|pct|per|rating|percentage)/.test(key) || /(pct|percentage|average|rating|pergame)$/.test(key);
}

const GAMES_KEY = statKey('gamesPlayed');

/** Chance a player features in the next game, from his injury or availability status. */
export function availabilityFor(status: string | null): number {
  if (!status) return 1;
  const s = status.toLowerCase();
  if (/out|injured reserve|\bir\b|suspend|ban|season|pup|unavailable|inactive/.test(s)) return 0;
  if (/doubtful/.test(s)) return 0.25;
  if (/question|game time|day.to.day/.test(s)) return 0.6;
  if (/probable|available/.test(s)) return 0.9;
  return 1;
}

function scale(line: StatLine, factor: number): StatLine {
  const out: StatLine = {};
  for (const [k, v] of Object.entries(line)) out[k] = isRate(k) ? v : Math.round(v * factor * 1000) / 1000;
  return out;
}

export interface LeagueProjectionOptions {
  /** Games in a full season for this league. */
  seasonGames: number;
  /** Games already played in the league's season, so the rest of the season is known. */
  gamesSoFar?: number;
}

/**
 * Per-game, next-game and season projections for every player with a stat line.
 *
 * `perGame` is the player's own rate when he plays. `week` applies the chance he plays.
 * `season` projects the games left in the season (or a full season out of season) and
 * discounts them the same way.
 */
export function projectLeague(
  players: Record<string, Player>,
  lines: Record<string, StatLine>,
  league: LeagueDef,
  profile: ScoringProfile,
  options: LeagueProjectionOptions,
): Map<string, PlayerProjection> {
  const out = new Map<string, PlayerProjection>();
  const seasonGames = Math.max(1, options.seasonGames);
  const played = Math.min(Math.max(0, options.gamesSoFar ?? 0), seasonGames);
  const gamesLeft = played > 0 ? Math.max(1, seasonGames - played) : seasonGames;

  for (const [id, line] of Object.entries(lines)) {
    const player = players[id];
    if (!player) continue;
    const games = gamesPlayed(line);
    if (games <= 0) continue;
    const perGame = scale(line, 1 / games);
    perGame[GAMES_KEY] = 1;

    const availability = availabilityFor(player.injury);
    const expectedGames = Math.round(gamesLeft * availability);
    const week = scale(perGame, availability);
    week[GAMES_KEY] = Math.round(availability * 100) / 100;
    const season = scale(perGame, expectedGames);
    season[GAMES_KEY] = expectedGames;

    out.set(id, {
      id,
      perGame,
      week,
      season,
      availability,
      expectedGames,
      notes: notesFor(player, line, perGame, games, profile, availability, league),
    });
  }
  return out;
}

function notesFor(
  player: Player,
  season: StatLine,
  perGame: StatLine,
  games: number,
  profile: ScoringProfile,
  availability: number,
  league: LeagueDef,
): string[] {
  const notes: string[] = [];
  const ppg = scoreWith(profile, perGame, player.pos);
  notes.push(`${ppg.toFixed(1)} fantasy pts per game over ${games} game${games === 1 ? '' : 's'} of data.`);

  // The two or three biggest contributors to those points, in the user's own scoring.
  const drivers = profile.rules
    .filter((rule) => !rule.pos || rule.pos.includes(player.pos))
    .map((rule) => {
      const points = (rule.byPos?.[player.pos] ?? rule.points) || 0;
      const raw = readStat(season, rule.from);
      return { label: rule.label.toLowerCase(), raw, value: (rule.per ? raw / rule.per : raw) * points };
    })
    .filter((d) => d.raw > 0 && d.value > 0)
    .sort((a, b) => b.value - a.value)
    .slice(0, 3);
  if (drivers.length) {
    notes.push(`Points come mostly from ${drivers.map((d) => `${Math.round(d.raw * 10) / 10} ${d.label}`).join(', ')} this season.`);
  }

  if (availability === 0) notes.push(`Projected out: ${player.injury}.`);
  else if (availability < 1) notes.push(`${Math.round(availability * 100)}% chance of featuring (${player.injury}).`);
  if (games < Math.min(5, league.seasonGames / 4)) notes.push('Small sample, so the projection leans on a short run of games.');
  return notes;
}

/** Players with the most fantasy points per game, for the leaders shown on Home. */
export function topPerGame(
  model: Map<string, PlayerProjection>,
  players: Record<string, Player>,
  profile: ScoringProfile,
  limit = 10,
): { player: Player; ppg: number }[] {
  const out: { player: Player; ppg: number }[] = [];
  for (const [id, proj] of model) {
    const player = players[id];
    if (player) out.push({ player, ppg: scoreWith(profile, proj.perGame, player.pos) });
  }
  return out.sort((a, b) => b.ppg - a.ppg).slice(0, limit);
}
