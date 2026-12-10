/**
 * Keep a record of what was projected, and grade it once the games are played.
 *
 * The scoring itself is in src/lib/accuracy.ts. This is the bookkeeping: take a
 * snapshot of every source's numbers before a week kicks off, hold it until the results
 * are in, score it, and throw the raw snapshot away. Nobody has to press anything.
 *
 * History lives in the build cache, which survives between runs, and is seeded from the
 * published file if the cache is ever lost — so a cleared cache costs the pending week,
 * not the season.
 */
import { mkdir, readFile, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { combine, scoreWeek, type Source, type WeekScore, type WeekSnapshot } from '../src/lib/accuracy.ts';
import type { GameLog, PlayerProjection } from '../src/lib/projectionEngine.ts';

interface History {
  snapshots: WeekSnapshot[];
  scores: WeekScore[];
}

const points = (line: { [k: string]: number | undefined } | undefined): number | null => {
  const v = line?.pts_ppr;
  return typeof v === 'number' && Number.isFinite(v) ? Math.round(v * 100) / 100 : null;
};

export interface AccuracyInput {
  season: number;
  week: number;
  seasonType: string;
  model: Map<string, PlayerProjection>;
  espnLines: Record<string, { byWeek: Record<number, number> }> | null;
  sleeperByWeek: Record<string, Record<number, number>> | null;
  positions: Record<string, string>;
  logs: GameLog[];
  cacheDir: string;
  outDir: string;
  liveSite?: string;
}

export async function updateAccuracy(input: AccuracyInput): Promise<void> {
  const { season, week, seasonType, cacheDir, outDir } = input;
  const file = join(cacheDir, 'accuracy-history.json');

  let history: History = { snapshots: [], scores: [] };
  try {
    history = JSON.parse(await readFile(file, 'utf8')) as History;
  } catch {
    // No cache. The published file holds the scores already earned, so a lost cache
    // costs the week in flight rather than the season behind it.
    if (input.liveSite) {
      try {
        const res = await fetch(`${input.liveSite}/data/accuracy.json`, { signal: AbortSignal.timeout(15_000) });
        if (res.ok) {
          const live = (await res.json()) as { weeks?: WeekScore[] };
          if (Array.isArray(live.weeks)) history.scores = live.weeks;
        }
      } catch { /* start fresh */ }
    }
  }

  // What everyone actually scored, by week.
  const actualByWeek = new Map<number, Record<string, number>>();
  for (const log of input.logs) {
    if (log.season !== season) continue;
    const pts = points(log.stats as unknown as Record<string, number | undefined>);
    if (pts == null) continue;
    const row = actualByWeek.get(log.week) ?? {};
    row[log.playerId] = (row[log.playerId] ?? 0) + pts;
    actualByWeek.set(log.week, row);
  }

  // A week with results is a week that has started: its projections are now history and
  // must not be overwritten with numbers that have seen the games.
  const started = (w: number) => Object.keys(actualByWeek.get(w) ?? {}).length > 0;

  if (seasonType === 'regular' && !started(week)) {
    const players: WeekSnapshot['players'] = {};
    for (const [id, proj] of input.model) {
      const line: Partial<Record<Source, number>> = {};
      const mine = points(proj.week as unknown as Record<string, number | undefined>);
      if (mine != null) line.model = mine;
      const espn = input.espnLines?.[id]?.byWeek?.[week];
      if (typeof espn === 'number') line.espn = Math.round(espn * 100) / 100;
      const sleeper = input.sleeperByWeek?.[id]?.[week];
      if (typeof sleeper === 'number') line.sleeper = Math.round(sleeper * 100) / 100;
      if (Object.keys(line).length) players[id] = line;
    }
    const existing = history.snapshots.find((s) => s.season === season && s.week === week);
    if (existing?.frozen) {
      // already closed
    } else if (existing) {
      existing.players = players;
      existing.takenAt = new Date().toISOString();
    } else {
      history.snapshots.push({ season, week, takenAt: new Date().toISOString(), players });
    }
  }

  // Score any snapshot whose week is now played out, and drop the raw numbers.
  const keep: WeekSnapshot[] = [];
  for (const snap of history.snapshots) {
    const actual = actualByWeek.get(snap.week);
    const over = snap.season === season && (snap.week < week || seasonType === 'post');
    if (!over || !actual || Object.keys(actual).length === 0) { keep.push(snap); continue; }
    const already = history.scores.findIndex((s) => s.season === snap.season && s.week === snap.week);
    const score = scoreWeek(snap, actual, input.positions);
    if (score.n === 0) continue; // nothing worth claiming; drop it
    if (already >= 0) history.scores[already] = score;
    else history.scores.push(score);
    console.log(`  accuracy: scored week ${snap.week} — ${score.n} starters, model off by ${score.overall.model?.mae ?? '?'} pts on average`);
  }
  history.snapshots = keep;
  history.scores.sort((a, b) => b.season - a.season || b.week - a.week);

  await mkdir(cacheDir, { recursive: true });
  await writeFile(file, JSON.stringify(history));

  const weeks = history.scores.slice(0, 20);
  await writeFile(
    join(outDir, 'accuracy.json'),
    JSON.stringify({
      generatedAt: new Date().toISOString(),
      season,
      /** The week being measured right now, if one is in flight. */
      pending: history.snapshots.find((s) => s.season === season)?.week ?? null,
      overall: combine(weeks),
      weeks,
    }),
  );
  const n = weeks.length;
  console.log(`  accuracy: ${n} week${n === 1 ? '' : 's'} scored${history.snapshots.length ? `, week ${history.snapshots[0].week} in flight` : ''}`);
}
