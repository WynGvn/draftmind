import { useEffect, useRef, useState } from 'react';
import { POSITION_QUERY, SLEEPER_UNDOCUMENTED } from '@/lib/sleeperData';

/**
 * Live fantasy points, straight from Sleeper, while someone is watching.
 *
 * The hourly build cannot do this — it would be an hour stale on a Sunday afternoon,
 * which is the one time it matters — so the week's scores are fetched by the app itself
 * and refreshed while a player's screen is open. Measured during a live Sunday slate,
 * the feed moves within a couple of minutes of a play, so a one-minute poll keeps up
 * without hammering it.
 *
 * Polling stops when nothing is in progress. There is no sense asking every minute at
 * four in the morning on a Wednesday, and the courtesy matters: this is a free endpoint
 * and the whole app depends on continued access to it.
 */

const POLL_LIVE_MS = 60_000;

interface RawRow {
  player_id?: string;
  stats?: { pts_ppr?: number };
  pts_ppr?: number;
}

export type WeekPoints = Map<string, number>;

async function fetchWeek(season: number, week: number): Promise<WeekPoints> {
  const url = `${SLEEPER_UNDOCUMENTED}/stats/nfl/${season}/${week}?season_type=regular&${POSITION_QUERY}`;
  const res = await fetch(url, { cache: 'no-store' });
  if (!res.ok) throw new Error(`stats HTTP ${res.status}`);
  const body = (await res.json()) as RawRow[] | Record<string, RawRow>;
  const rows = Array.isArray(body) ? body : Object.values(body);
  const out: WeekPoints = new Map();
  for (const row of rows) {
    const id = row.player_id;
    const pts = row.stats?.pts_ppr ?? row.pts_ppr;
    if (id && typeof pts === 'number') out.set(id, pts);
  }
  return out;
}

/**
 * The week's points, refreshed while a game is in progress.
 *
 * `live` says whether anything is actually being played; when it is false the figures
 * are fetched once and left alone.
 */
export function useLiveWeek(season: number | null, week: number | null, live: boolean): {
  points: WeekPoints | null;
  updatedAt: number | null;
} {
  const [points, setPoints] = useState<WeekPoints | null>(null);
  const [updatedAt, setUpdatedAt] = useState<number | null>(null);
  const cancelled = useRef(false);

  useEffect(() => {
    cancelled.current = false;
    if (season == null || week == null) return;

    const load = async () => {
      try {
        const next = await fetchWeek(season, week);
        if (cancelled.current) return;
        setPoints(next);
        setUpdatedAt(Date.now());
      } catch {
        // A missed refresh is not worth a message: the figure already on screen stays,
        // and the next tick tries again.
      }
    };

    load();
    if (!live) return () => { cancelled.current = true; };

    const timer = setInterval(load, POLL_LIVE_MS);
    return () => {
      cancelled.current = true;
      clearInterval(timer);
    };
  }, [season, week, live]);

  return { points, updatedAt };
}
