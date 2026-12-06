import { useMemo } from 'react';
import { expectedGames } from './projectionEngine';
import { pointsFor } from './scoring';
import { useData } from './store';
import { computeTradeValues, type TradeValue } from './tradeEngine';
import type { LeagueSettings, Player } from './types';

const SEASON_GAMES = 17;

/**
 * Rest-of-season value of every player: the Fantasy Scout per-game projection times the
 * games left, minus expected missed games, compared with a replacement player at each
 * position. Pass a league's own settings to value players in that league's format.
 */
export function useTradeValues(override?: LeagueSettings): { values: Map<string, TradeValue>; gamesLeft: number } {
  const { ranked, model, healthyModel, stats, settings: appSettings, nfl } = useData();
  const settings = override ?? appSettings;
  const inSeason = nfl?.season_type === 'regular' || nfl?.season_type === 'post';
  const gamesLeft = nfl?.season_type === 'post' ? 1 : inSeason ? Math.max(1, 18 - (nfl?.week ?? 1)) : SEASON_GAMES;

  const values = useMemo(() => {
    const projById = new Map(ranked.map((r) => [r.id, r.proj]));
    const ros = (p: Player) => {
      const m = model.get(p.id);
      if (m) {
        // An injured player has no "this role" line while he's out; value him on his
        // healthy per-game line, for the games he's expected to play once back.
        const out = !Object.keys(m.perGame).length;
        let perPts = pointsFor(out ? (healthyModel.get(p.id)?.week ?? {}) : m.perGame, settings);
        if (out) {
          // While he's out his depth chart spot drops, so the model can undersell him:
          // don't value him below most of what he scored per game this season.
          const line = stats?.lines[p.id];
          const gp = typeof line?.gp === 'number' ? line.gp : 0;
          if (gp >= 3) perPts = Math.max(perPts, (pointsFor(line, settings) / gp) * 0.9);
        }
        return perPts * expectedGames(p, gamesLeft);
      }
      return ((projById.get(p.id) ?? 0) * gamesLeft) / SEASON_GAMES;
    };
    return computeTradeValues(ranked, ros, settings);
  }, [ranked, model, healthyModel, stats, settings, gamesLeft]);

  return { values, gamesLeft };
}
