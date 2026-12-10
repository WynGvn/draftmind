/**
 * Keep a feed of what moved, build to build.
 *
 * The comparison lives in src/lib/changes.ts; this holds the previous build's numbers
 * and the running feed. Both live in the build cache and the feed is published for the
 * app, newest first.
 *
 * When the week turns over, every player's projection changes at once because it is a
 * projection of a different game. That is not news, so the baseline is reset silently.
 */
import { mkdir, readFile, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { findChanges, type Change, type PlayerState } from '../src/lib/changes.ts';

interface Store {
  season: number;
  week: number;
  state: Record<string, PlayerState>;
  feed: Change[];
}

const FEED_MAX = 60;
/** Drop anything older than this; a four-day-old nudge is not news. */
const FEED_AGE_MS = 4 * 86_400_000;

export async function updateChanges(opts: {
  season: number;
  week: number;
  current: Record<string, PlayerState>;
  cacheDir: string;
  outDir: string;
}): Promise<void> {
  const { season, week, current, cacheDir, outDir } = opts;
  const file = join(cacheDir, 'changes-store.json');

  let store: Store | null = null;
  try { store = JSON.parse(await readFile(file, 'utf8')) as Store; } catch { /* first run */ }

  let feed = store?.feed ?? [];
  const sameWeek = store && store.season === season && store.week === week;

  if (sameWeek) {
    const found = findChanges(store!.state, current);
    if (found.length) {
      // One entry per player: the latest word replaces an earlier one rather than
      // stacking three lines about the same man drifting.
      const byPlayer = new Map(feed.map((c) => [c.id, c]));
      for (const c of found) byPlayer.set(c.id, c);
      feed = [...byPlayer.values()];
    }
  } else {
    feed = []; // new week: everything moved, none of it is news
  }

  const cutoff = Date.now() - FEED_AGE_MS;
  feed = feed
    .filter((c) => Date.parse(c.at) >= cutoff)
    .sort((a, b) => Date.parse(b.at) - Date.parse(a.at))
    .slice(0, FEED_MAX);

  await mkdir(cacheDir, { recursive: true });
  await writeFile(file, JSON.stringify({ season, week, state: current, feed } satisfies Store));
  await writeFile(join(outDir, 'changes.json'), JSON.stringify({ generatedAt: new Date().toISOString(), season, week, changes: feed }));
  console.log(`  changes: ${feed.length} in the feed for week ${week}`);
}
