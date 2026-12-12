import { strict as assert } from 'node:assert';
import { mkdtemp, readdir, readFile, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { test } from 'node:test';
import { gzipSync } from 'node:zlib';
import { buildPbp } from '../scripts/build-pbp.mts';

/** A two-play game, enough rows to clear the "has it started" floor. */
function csv(): string {
  const head = [
    'play_id', 'game_id', 'week', 'home_team', 'away_team', 'posteam', 'qtr', 'time', 'down', 'ydstogo',
    'yardline_100', 'yards_gained', 'play_type', 'desc', 'touchdown', 'interception', 'fumble_lost',
    'passer_player_name', 'receiver_player_name', 'rusher_player_name', 'interception_player_name',
    'kick_distance', 'return_yards', 'punt_returner_player_name', 'kickoff_returner_player_name',
    'complete_pass', 'sack', 'total_home_score', 'total_away_score', 'game_date', 'quarter_seconds_remaining',
  ];
  const row = (id: number) =>
    [id, '2026_01_AA_BB', 1, 'BB', 'AA', 'AA', 1, '12:00', 1, 10, 75, 5, 'run', `Run ${id}`, 0, 0, 0,
     '', '', 'R.Back', '', '', '', '', '', '', 0, 7, 3, '2026-09-07', 720].join(',');
  return [head.join(','), ...Array.from({ length: 12 }, (_, i) => row(i + 1))].join('\n');
}

async function withFetch<T>(impl: typeof fetch, fn: () => Promise<T>): Promise<T> {
  const real = globalThis.fetch;
  globalThis.fetch = impl;
  try { return await fn(); } finally { globalThis.fetch = real; }
}

test('a 304 republishes the games instead of leaving the site empty', async () => {
  const out = await mkdtemp(join(tmpdir(), 'pbp-out-'));
  const cache = await mkdtemp(join(tmpdir(), 'pbp-cache-'));
  try {
    const ok = (async () =>
      new Response(gzipSync(Buffer.from(csv())), { status: 200, headers: { etag: '"v1"' } })) as unknown as typeof fetch;
    const first = await withFetch(ok, () => buildPbp(2026, out, cache));
    assert.equal(first, 1, 'the first build publishes the game');

    // CI rebuilds the site from an empty folder every run; only the cache survives.
    await rm(join(out, 'pbp'), { recursive: true });
    await rm(join(out, 'pbp-index.json'));

    const notModified = (async () => new Response(null, { status: 304 })) as unknown as typeof fetch;
    const second = await withFetch(notModified, () => buildPbp(2026, out, cache));

    assert.equal(second, 1, 'an unchanged upstream file still publishes a game');
    assert.deepEqual(await readdir(join(out, 'pbp')), ['2026_01_AA_BB.json']);
    const index = JSON.parse(await readFile(join(out, 'pbp-index.json'), 'utf8'));
    assert.equal(index.games.length, 1);
    const game = JSON.parse(await readFile(join(out, 'pbp', '2026_01_AA_BB.json'), 'utf8'));
    assert.equal(game.plays.length, 12, 'the plays survive the round trip through the cache');
  } finally {
    await rm(out, { recursive: true, force: true });
    await rm(cache, { recursive: true, force: true });
  }
});

test('a 304 with nothing kept falls back to a full fetch', async () => {
  const out = await mkdtemp(join(tmpdir(), 'pbp-out-'));
  const cache = await mkdtemp(join(tmpdir(), 'pbp-cache-'));
  try {
    let calls = 0;
    const impl = (async () => {
      calls++;
      // First call answers 304 though no bundle was ever written; the retry must be unconditional.
      return calls === 1
        ? new Response(null, { status: 304 })
        : new Response(gzipSync(Buffer.from(csv())), { status: 200, headers: { etag: '"v2"' } });
    }) as unknown as typeof fetch;

    const n = await withFetch(impl, () => buildPbp(2026, out, cache));
    assert.equal(n, 1);
    assert.equal(calls, 2, 'it fetched again rather than publishing nothing');
  } finally {
    await rm(out, { recursive: true, force: true });
    await rm(cache, { recursive: true, force: true });
  }
});
