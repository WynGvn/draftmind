import { useMemo } from 'react';
import { pointsFor } from './scoring';
import { useData } from './store';
import { computeTradeValues, type TradeValue } from './tradeEngine';
import type { LeagueSettings, Player } from './types';

/**
 * Rest-of-season value of every player: the Fantasy Scout per-game projection times the
 * games left in this league's season, discounted by the chance the player features, and
 * compared with a replacement player at each position. Pass a league's own settings to
 * value players in that league's format.
 */
export function useTradeValues(override?: LeagueSettings): { values: Map<string, TradeValue>; gamesLeft: number } {
  const { ranked, model, settings: appSettings, inSeason, gamesSoFar, seasonGames } = useData();
  const settings = override ?? appSettings;
  const gamesLeft = inSeason ? Math.max(1, seasonGames - gamesSoFar) : seasonGames;

  const values = useMemo(() => {
    const projById = new Map(ranked.map((r) => [r.id, r.proj]));
    const ros = (p: Player) => {
      const m = model.get(p.id);
      if (m) {
        const share = m.expectedGames > 0 ? Math.min(1, m.availability) : 0;
        return pointsFor(m.perGame, settings, p.pos) * gamesLeft * share;
      }
      return ((projById.get(p.id) ?? 0) * gamesLeft) / seasonGames;
    };
    return computeTradeValues(ranked, ros, settings);
  }, [ranked, model, settings, gamesLeft, seasonGames]);

  return { values, gamesLeft };
}
