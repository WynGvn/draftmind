import type { PlayerProjection } from './projectionEngine.ts';
import { pointsFor } from './scoring.ts';
import type { LeagueSettings, Player } from './types.ts';

export interface NextManUp {
  player: Player;
  /** Handcuff (QB/RB backup) or next-up receiver (WR/TE). */
  role: 'Handcuff' | 'Next up';
  /** Projected points this week. */
  pts: number;
  /** Projected points this week if everyone were healthy. */
  usual: number;
  /** Extra projected points this week because teammates are hurt. */
  gain: number;
  /** Injured teammates at the same position whose absence creates the opening. */
  causes: Player[];
  /** The model's notes on the extra carries, targets or starting job. */
  notes: string[];
}

/** A projection of a "usual starter" at his position, in points per week. */
const STARTER_LINE = 10;

/**
 * Backups and handcuffs who become worth picking up because a teammate at their
 * position is hurt. Established starters getting a little more work (a star RB whose
 * backfield mate is out) are left out: only players whose usual role is small, and who
 * now project as a usable fantasy play, are listed. Ranked by this week's projection.
 */
export function findNextManUp(
  players: Record<string, Player>,
  model: Map<string, PlayerProjection>,
  healthyModel: Map<string, PlayerProjection>,
  settings: LeagueSettings,
  limit = 40,
): NextManUp[] {
  const out: NextManUp[] = [];
  for (const [id, proj] of model) {
    const player = players[id];
    if (!player || player.pos === 'K' || player.pos === 'DEF' || proj.availability < 0.5) continue;
    const pts = pointsFor(proj.week, settings);
    const usual = pointsFor(healthyModel.get(id)?.week, settings);
    const gain = Math.round((pts - usual) * 10) / 10;

    // A backup: behind someone on the depth chart with a small usual role, or barely used.
    const isBackup = ((player.depth ?? 1) >= 2 && usual < STARTER_LINE + 1) || usual < STARTER_LINE - 3;
    if (!isBackup || gain < 3 || pts < 6) continue;

    const causes = Object.values(players)
      .filter((t) => t.team === player.team && t.pos === player.pos && t.id !== id && t.injury)
      .filter((t) => (model.get(t.id)?.availability ?? 1) < 0.5)
      .filter((t) => pointsFor(healthyModel.get(t.id)?.week, settings) >= 6)
      .sort((a, b) => pointsFor(healthyModel.get(b.id)?.week, settings) - pointsFor(healthyModel.get(a.id)?.week, settings))
      .slice(0, 2);
    if (causes.length === 0) continue;

    const notes = proj.notes.filter((n) => n.includes(' per game with ') || n.startsWith('Starts at QB'));
    const role = player.pos === 'RB' || player.pos === 'QB' ? 'Handcuff' : 'Next up';
    out.push({ player, role, pts, usual, gain, causes, notes });
  }
  return out.sort((a, b) => b.pts - a.pts).slice(0, limit);
}
