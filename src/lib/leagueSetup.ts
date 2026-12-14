import type { LeagueSettings } from '@/lib/types';

/**
 * Whether the app knows what league it is scoring for.
 *
 * Until it does, every ranking, projection and start/sit call on screen is answering a
 * question about a 12-team PPR league that may be nobody's. The defaults are a guess
 * made so the app has something to show on first open, not a choice anyone made, so
 * anything moved away from them counts as an answer and the prompt stops.
 *
 * Someone whose league genuinely is 12-team PPR is asked once and confirms; the cost of
 * that is two taps, against the cost of silently scoring a half-PPR superflex league
 * wrong for a season.
 */
export function isLeagueSet(settings: LeagueSettings, connectedTeam: boolean): boolean {
  if (connectedTeam || settings.leagueId !== null) return true;
  const untouched =
    settings.teams === 12 &&
    settings.scoringPreset === 'ppr' &&
    !settings.customScoring &&
    (settings.slots.SUPER_FLEX ?? 0) === 0;
  return !untouched;
}
