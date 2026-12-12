/**
 * Publish recent NFL games play by play.
 *
 * nflverse republishes the season's play-by-play file after each game — 33,000 plays and
 * 66 MB of CSV by December, under CC BY 4.0. The app wants the last couple of weeks, one
 * small file per game, so a phone downloads a few hundred plays rather than a season.
 *
 * This is deliberately not live. The file lands hours after a game rather than during
 * it; live in-game feeds are the thing leagues license to the companies that pay for
 * them, and the honest version of this feature is a game you can look back through.
 */
import { mkdir, readFile, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { gunzipSync, gzipSync } from 'node:zlib';
import { parseCsv } from '../src/lib/matchups.ts';
import type { GameMeta, Play } from '../src/lib/playByPlay.ts';

const PBP_URL = 'https://github.com/nflverse/nflverse-data/releases/download/pbp/play_by_play_{season}.csv.gz';
const UA = { 'user-agent': 'Fantasy Scout data builder (https://github.com/WynGvn/draftmind)' };
/** How many of the most recent weeks to publish. Two covers "last week" and "this week". */
const WEEKS = 2;

const num = (v: string | undefined): number | null => {
  if (v == null || v === '' || v === 'NA') return null;
  const n = Number(v);
  return Number.isFinite(n) ? n : null;
};
const str = (v: string | undefined): string | null => (v == null || v === '' || v === 'NA' ? null : v);

/** The clock as the gamebook writes it, from seconds remaining in the quarter. */
function clockOf(row: Record<string, string>): string {
  const t = str(row.time);
  if (t) return t;
  const secs = num(row.quarter_seconds_remaining);
  if (secs == null) return '';
  return `${Math.floor(secs / 60)}:${String(Math.floor(secs % 60)).padStart(2, '0')}`;
}

function toPlay(row: Record<string, string>): Play | null {
  const id = num(row.play_id);
  if (id == null) return null;
  const kind = str(row.play_type) ?? '';
  // "GAME", end-of-quarter markers and the like carry no football.
  if (!kind && !str(row.desc)) return null;
  const touchdown = num(row.touchdown) === 1;
  const fieldGoal = kind === 'field_goal' && /is GOOD/i.test(row.desc ?? '');
  const intercepted = num(row.interception) === 1;
  const fumbleLost = num(row.fumble_lost) === 1;
  return {
    id,
    qtr: num(row.qtr) ?? 0,
    clock: clockOf(row),
    team: str(row.posteam),
    down: num(row.down),
    toGo: num(row.ydstogo),
    yardsToGoal: num(row.yardline_100),
    yards: num(row.yards_gained) ?? 0,
    kind,
    text: (str(row.desc) ?? '').replace(/\s+/g, ' ').trim(),
    scoring: touchdown ? 'touchdown' : fieldGoal ? 'field-goal' : null,
    turnover: intercepted ? 'interception' : fumbleLost ? 'fumble' : null,
    passer: str(row.passer_player_name),
    receiver: str(row.receiver_player_name),
    rusher: str(row.rusher_player_name),
    intercepter: str(row.interception_player_name),
    kickYards: num(row.kick_distance),
    returnYards: num(row.return_yards),
    returner: str(row.punt_returner_player_name) ?? str(row.kickoff_returner_player_name),
    endsAt: null,
    complete: kind === 'pass' ? num(row.complete_pass) === 1 : null,
    sacked: num(row.sack) === 1,
  };
}

/** Where a spot is in yards from `frame`'s own goal line. yardline_100 flips with possession. */
const absolute = (yardsToGoal: number, posteam: string, frame: string): number =>
  posteam === frame ? 100 - yardsToGoal : yardsToGoal;

/**
 * Fill in `endsAt` from the following snap, for the plays whose finish cannot be
 * calculated. Skipped when a penalty sits between the two, since the ball was then
 * moved for a reason that has nothing to do with the play itself.
 */
function markFinishes(plays: Play[]): void {
  for (let i = 0; i < plays.length; i++) {
    const p = plays[i];
    const needs = p.kind === 'punt' || p.kind === 'kickoff' || p.turnover !== null;
    if (!needs || !p.team) continue;
    const next = plays[i + 1];
    if (!next || next.yardsToGoal == null || !next.team) continue;
    if (next.kind === 'no_play' || /PENALTY/i.test(next.text) || /PENALTY/i.test(p.text)) continue;
    p.endsAt = absolute(next.yardsToGoal, next.team, p.team);
  }
}

/** What the last successful build published, kept so a 304 has something to republish. */
interface Bundle {
  index: { generatedAt: string; season: number; games: GameMeta[] };
  games: Record<string, string>;
}

async function publish(outDir: string, bundle: Bundle): Promise<number> {
  await mkdir(join(outDir, 'pbp'), { recursive: true });
  for (const [id, json] of Object.entries(bundle.games)) {
    await writeFile(join(outDir, 'pbp', `${id}.json`), json);
  }
  await writeFile(join(outDir, 'pbp-index.json'), JSON.stringify(bundle.index));
  return bundle.index.games.length;
}

export async function buildPbp(season: number, outDir: string, cacheDir: string): Promise<number> {
  const url = PBP_URL.replace('{season}', String(season));
  const etagFile = join(cacheDir, `pbp-${season}.etag`);
  const bundleFile = join(cacheDir, `pbp-${season}.bundle.json.gz`);
  let etag: string | null = null;
  try { etag = (await readFile(etagFile, 'utf8')).trim(); } catch { /* first run */ }

  const res = await fetch(url, {
    headers: { ...UA, ...(etag ? { 'if-none-match': etag } : {}) },
    signal: AbortSignal.timeout(180_000),
  });

  if (res.status === 304) {
    // The site is rebuilt from an empty folder every run, so "nothing changed upstream"
    // is not the same as "nothing to do": without republishing, the replays would simply
    // disappear from the site until nflverse next touched the file.
    try {
      const kept = JSON.parse(gunzipSync(await readFile(bundleFile)).toString('utf8')) as Bundle;
      const n = await publish(outDir, kept);
      console.log(`  pbp: unchanged upstream, republished ${n} games`);
      return n;
    } catch {
      console.log('  pbp: unchanged upstream but nothing kept — fetching in full');
      const full = await fetch(url, { headers: UA, signal: AbortSignal.timeout(180_000) });
      if (!full.ok) throw new Error(`pbp HTTP ${full.status}`);
      return await fromCsv(full, season, outDir, cacheDir, bundleFile, etagFile);
    }
  }
  if (!res.ok) throw new Error(`pbp HTTP ${res.status}`);
  return await fromCsv(res, season, outDir, cacheDir, bundleFile, etagFile);
}

async function fromCsv(
  res: Response,
  season: number,
  outDir: string,
  cacheDir: string,
  bundleFile: string,
  etagFile: string,
): Promise<number> {

  const csv = gunzipSync(Buffer.from(await res.arrayBuffer())).toString('utf8');
  const rows = parseCsv(csv);

  const weeks = [...new Set(rows.map((r) => num(r.week)).filter((w): w is number => w != null))].sort((a, b) => b - a);
  const keep = new Set(weeks.slice(0, WEEKS));

  const byGame = new Map<string, Record<string, string>[]>();
  for (const row of rows) {
    const w = num(row.week);
    if (w == null || !keep.has(w)) continue;
    const g = str(row.game_id);
    if (!g) continue;
    const list = byGame.get(g) ?? [];
    list.push(row);
    byGame.set(g, list);
  }

  const index: GameMeta[] = [];
  const bodies: Record<string, string> = {};
  for (const [gameId, gameRows] of byGame) {
    const plays = gameRows.map(toPlay).filter((p): p is Play => p !== null);
    if (plays.length < 10) continue; // a game that has not really started
    markFinishes(plays);
    const first = gameRows[0];
    const last = gameRows[gameRows.length - 1];
    const meta: GameMeta = {
      id: gameId,
      week: num(first.week) ?? 0,
      home: str(first.home_team) ?? '',
      away: str(first.away_team) ?? '',
      homeScore: num(last.total_home_score),
      awayScore: num(last.total_away_score),
      date: str(first.game_date),
    };
    index.push(meta);
    bodies[gameId] = JSON.stringify({ ...meta, plays });
  }

  index.sort((a, b) => b.week - a.week || (b.date ?? '').localeCompare(a.date ?? '') || a.id.localeCompare(b.id));

  const bundle: Bundle = {
    index: { generatedAt: new Date().toISOString(), season, games: index },
    games: bodies,
  };
  await publish(outDir, bundle);

  await mkdir(cacheDir, { recursive: true });
  await writeFile(bundleFile, gzipSync(Buffer.from(JSON.stringify(bundle))));
  const newEtag = res.headers.get('etag');
  if (newEtag) await writeFile(etagFile, newEtag);

  console.log(`  pbp: ${index.length} games across weeks ${[...keep].sort((a, b) => a - b).join(', ')}`);
  return index.length;
}
