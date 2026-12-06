import type { PlayerProjection } from './projectionEngine';
import { pointsFor } from './scoring';
import type { LeagueSettings, Player } from './types';

export interface NextManUp {
  player: Player;
  /** Projected points this week. */
  pts: number;
  /** Extra projected points this week because teammates are hurt. */
  gain: number;
  /** Injured teammates whose absence creates the opening. */
  causes: Player[];
  /** The model's notes on the extra carries, targets or starting job. */
  notes: string[];
}

/**
 * Players projected to score meaningfully more this week because a teammate is hurt.
 * The gain is measured against the same projection with everyone healthy, so it reflects
 * real fantasy points, not raw volume (a QB's scramble carries never count).
 */
export function findNextManUp(
  players: Record<string, Player>,
  model: Map<string, PlayerProjection>,
  healthyModel: Map<string, PlayerProjection>,
  settings: LeagueSettings,
  limit = 40,
  minGain = 1.5,
): NextManUp[] {
  const out: NextManUp[] = [];
  for (const [id, proj] of model) {
    const player = players[id];
    if (!player || player.pos === 'K' || player.pos === 'DEF' || proj.availability < 0.5) continue;
    const pts = pointsFor(proj.week, settings);
    const base = pointsFor(healthyModel.get(id)?.week, settings);
    const gain = Math.round((pts - base) * 10) / 10;
    if (gain < minGain) continue;
    const causes = Object.values(players)
      .filter((t) => t.team === player.team && t.id !== id && t.injury && (model.get(t.id)?.availability ?? 1) < 0.5)
      .filter((t) => pointsFor(healthyModel.get(t.id)?.week, settings) >= 4)
      .sort((a, b) => pointsFor(healthyModel.get(b.id)?.week, settings) - pointsFor(healthyModel.get(a.id)?.week, settings))
      .slice(0, 2);
    if (causes.length === 0) continue;
    const notes = proj.notes.filter((n) => n.includes(' per game with ') || n.startsWith('Starts at QB'));
    out.push({ player, pts, gain, causes, notes });
  }
  return out.sort((a, b) => b.gain - a.gain).slice(0, limit);
}
