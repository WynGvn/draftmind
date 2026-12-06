import { useCallback, useEffect, useState } from 'react';
import { Platform } from 'react-native';
import type { SportId } from '../sports';
import { staticJson } from '../staticData';
import type { SportData } from './types';

const memory = new Map<SportId, { data: SportData; at: number }>();
const listeners = new Set<() => void>();
const FRESH_MS = 5 * 60_000;

async function load(sport: SportId, force = false): Promise<SportData> {
  const hit = memory.get(sport);
  if (hit && !force && Date.now() - hit.at < FRESH_MS) return hit.data;
  const data = await staticJson<SportData>(`sports/${sport}.json`);
  memory.set(sport, { data, at: Date.now() });
  listeners.forEach((l) => l());
  return data;
}

/** One sport's published data (players, projections, news), refreshed every five minutes. */
export function useSportData(sport: SportId | null | undefined) {
  const [data, setData] = useState<SportData | null>(sport ? (memory.get(sport)?.data ?? null) : null);
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);

  const refresh = useCallback(
    async (force = false) => {
      if (!sport || sport === 'nfl') return;
      setLoading(true);
      setError(null);
      try {
        setData(await load(sport, force));
      } catch (e) {
        setError(e instanceof Error ? e.message : "Couldn't load this sport's data.");
      } finally {
        setLoading(false);
      }
    },
    [sport],
  );

  useEffect(() => {
    setData(sport ? (memory.get(sport)?.data ?? null) : null);
    refresh();
    const sync = () => sport && setData(memory.get(sport)?.data ?? null);
    listeners.add(sync);
    let timer: ReturnType<typeof setInterval> | undefined;
    let onVisible: (() => void) | undefined;
    if (Platform.OS === 'web' && typeof document !== 'undefined') {
      timer = setInterval(() => refresh(), FRESH_MS);
      onVisible = () => {
        if (document.visibilityState === 'visible') refresh();
      };
      document.addEventListener('visibilitychange', onVisible);
    }
    return () => {
      listeners.delete(sync);
      if (timer) clearInterval(timer);
      if (onVisible) document.removeEventListener('visibilitychange', onVisible);
    };
  }, [sport, refresh]);

  return { data, error, loading, refresh };
}
