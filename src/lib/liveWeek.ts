import type { Game } from '@/lib/matchups';

/**
 * Which week's score to put at the top of a player's screen, and what to call it.
 *
 * The rule a fantasy manager already has in his head: until my man plays, show me what
 * he did last time; the moment he is on the field, show me what he is doing now. So the
 * heading names the week being shown — "Week 13" on Thursday, "Week 14" once he kicks
 * off — and the number underneath always belongs to that heading.
 *
 * The hard part is that "has not played yet" and "played and did nothing" are the same
 * number in a stats feed. Only the schedule can tell them apart, which is why kickoff
 * times are carried on the games.
 */

export type GameState = 'upcoming' | 'live' | 'final' | 'bye';

export interface WeekScore {
  /** The week the figure belongs to, which is what the heading says. */
  week: number;
  state: GameState;
  /** Null when nothing is known yet, which is different from zero. */
  points: number | null;
  /** The opponent, for the line under the heading. */
  opponent: string | null;
  kickoff: string | null;
}

/**
 * How long after kickoff a game is assumed to be over.
 *
 * Three and a half hours covers nearly every game; overtime and long weather delays run
 * past it. Being wrong here costs little — a finished game briefly labelled live, which
 * the next refresh corrects — whereas polling a feed forever for a game that ended
 * hours ago costs the battery and the publisher's patience.
 */
export const GAME_LENGTH_MS = 3.5 * 60 * 60 * 1000;

/** The game a team plays in a given week, if any. */
export function gameFor(games: Game[], team: string | null, season: number, week: number): Game | null {
  if (!team) return null;
  return games.find((g) => g.season === season && g.week === week && (g.home === team || g.away === team)) ?? null;
}

export function stateOf(game: Game | null, now: number): GameState {
  if (!game) return 'bye';
  if (!game.kickoff) return 'upcoming';
  const start = Date.parse(game.kickoff);
  if (Number.isNaN(start)) return 'upcoming';
  if (now < start) return 'upcoming';
  return now < start + GAME_LENGTH_MS ? 'live' : 'final';
}

/**
 * Pick the week to show for one player.
 *
 * `pointsFor(week)` supplies the score for a week, or null when there is none. It is
 * optional because the screen has to settle which week it wants before it can fetch
 * that week's figures — so it asks once with nothing, fetches, and renders. Given real
 * scores, a week he recorded nothing in is passed over in favour of one he played.
 */
export function weekToShow(
  games: Game[],
  team: string | null,
  season: number,
  currentWeek: number,
  pointsFor: (week: number) => number | null = () => null,
  now: number = Date.now(),
): WeekScore {
  const describe = (week: number, state: GameState, game: Game | null): WeekScore => ({
    week,
    state,
    points: pointsFor(week),
    opponent: game ? (game.home === team ? game.away : `@${game.home}`) : null,
    kickoff: game?.kickoff ?? null,
  });

  const hasScores = pointsFor !== undefined && [currentWeek - 1, currentWeek - 2].some((w) => pointsFor(w) !== null);
  const thisGame = gameFor(games, team, season, currentWeek);
  const thisState = stateOf(thisGame, now);

  // Playing now, or already finished this week: this week is the answer.
  if (thisState === 'live' || thisState === 'final') return describe(currentWeek, thisState, thisGame);

  // Not yet. Fall back to the most recent week he actually played, so the screen shows
  // a real number rather than a zero that only means "not started". Walking back rather
  // than subtracting one handles a bye, and a run of them.
  for (let week = currentWeek - 1; week >= Math.max(1, currentWeek - 4); week--) {
    const past = gameFor(games, team, season, week);
    if (!past) continue;
    if (stateOf(past, now) !== 'final') continue;
    // With no scores to hand, the most recent finished game is the answer; with them,
    // skip a week he recorded nothing in.
    if (hasScores && pointsFor(week) === null) continue;
    return describe(week, 'final', past);
  }

  // Nothing to look back on: show the fixture that is coming.
  return describe(currentWeek, thisState, thisGame);
}
