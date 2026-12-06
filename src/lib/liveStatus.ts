import { SLEEPER_V1 } from './sleeperData.ts';
import type { PlayerProjection } from './projectionEngine.ts';
import { weekAvailability } from './projectionEngine.ts';
import type { Player } from './types.ts';

/**
 * Website backup for game day: reads current injury designations straight from Sleeper,
 * so a status change shows up even if the hourly data build hasn't run yet. Fails
 * quietly (for example if the browser can't reach Sleeper); the built data stays.
 */
export async function fetchLiveStatuses(): Promise<Map<string, string | null>> {
  const res = await fetch(`${SLEEPER_V1}/players/nfl`);
  if (!res.ok) throw new Error(`Sleeper ${res.status}`);
  const raw = (await res.json()) as Record<string, { position?: string; injury_status?: string | null }>;
  const out = new Map<string, string | null>();
  for (const [id, p] of Object.entries(raw)) {
    if (p.position && ['QB', 'RB', 'WR', 'TE', 'K'].includes(p.position)) out.set(id, p.injury_status ?? null);
  }
  return out;
}

/**
 * Applies live statuses: a player whose designation changed gets the new one, and his
 * weekly projection is rescaled to his new chance of playing. A news-based update from
 * the data build is kept unless Sleeper has changed his designation since.
 */
export function applyLiveStatuses(
  players: Record<string, Player>,
  model: Map<string, PlayerProjection>,
  live: Map<string, string | null>,
): { players: Record<string, Player>; model: Map<string, PlayerProjection>; changed: number } {
  let changed = 0;
  const nextPlayers = { ...players };
  const nextModel = new Map(model);
  for (const [id, p] of Object.entries(players)) {
    if (!live.has(id)) continue;
    const now = live.get(id) ?? null;
    const was = p.update ? p.update.listed : p.injury;
    if ((now ?? '') === (was ?? '')) continue;
    changed++;
    const updated: Player = { ...p, injury: now, update: undefined };
    nextPlayers[id] = updated;
    const m = model.get(id);
    if (m) {
      const availability = weekAvailability(updated);
      const week: Record<string, number> = {};
      for (const [k, v] of Object.entries(m.perGame)) week[k] = Math.round(v * availability * 100) / 100;
      nextModel.set(id, { ...m, availability, week });
    }
  }
  return { players: nextPlayers, model: nextModel, changed };
}
