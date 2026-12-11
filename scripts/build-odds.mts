/**
 * Builds a betting board for every league that has one, and publishes nothing for the
 * ones that do not.
 *
 * The board used to be NFL and only NFL, published to a single odds.json that every
 * sport's Betting tab then read — so picking the NBA and tapping Betting showed you
 * football. A board belongs to a league the way a schedule does.
 *
 * Each league gets its own file. A league with no games, or games nobody has priced yet,
 * gets no file at all, and the app hides the tab rather than showing an empty screen:
 * baseball in December returns a spring-training fixture list with no odds on it, and
 * the WNBA returns a finished season. That is not a board, and pretending otherwise
 * would be worse than leaving it out.
 *
 * Both sources are free and keyless. ESPN's scoreboard carries the spread and the total;
 * the moneylines and the juice on each side come from its core endpoint, one call per
 * game. Kalshi, where it runs a series for the league.
 */
import { mkdir, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { ODDS_LEAGUES, parseKalshi, parseScoreboard, type GameOdds } from '../src/lib/odds.ts';
import { SPORTS, type SportId } from '../src/lib/sports.ts';

const OUT = process.argv[2] ?? 'public/data';
const UA = { 'user-agent': 'Fantasy Scout data builder (https://github.com/WynGvn/draftmind)', accept: '*/*' };
/** How many days of fixtures to put on the board. */
const DAYS = 3;

async function json<T>(url: string, timeoutMs = 20_000): Promise<T> {
  const res = await fetch(url, { headers: UA, signal: AbortSignal.timeout(timeoutMs) });
  if (!res.ok) throw new Error(`${res.status} ${url}`);
  return (await res.json()) as T;
}

async function soft<T>(label: string, fallback: T, fn: () => Promise<T>): Promise<T> {
  try {
    return await fn();
  } catch (err) {
    console.warn(`  ! ${label}: ${err instanceof Error ? err.message : err}`);
    return fallback;
  }
}

const ymd = (d: Date) => d.toISOString().slice(0, 10).replace(/-/g, '');

interface RawEvent {
  id?: string;
  competitions?: { id?: string }[];
}

/**
 * A few days of fixtures.
 *
 * ESPN's scoreboard takes one date at a time. It also accepts a range, in the sense that
 * it returns HTTP 200 and an empty list for one, which is a tidier way of answering
 * nothing at all — so the days are fetched one by one and merged.
 */
async function slate(path: string, weekly: boolean): Promise<{ events: RawEvent[]; raw: { events: RawEvent[] }; week?: number }> {
  if (weekly) {
    const page = await json<{ events: RawEvent[]; week?: { number?: number } }>(
      `https://site.api.espn.com/apis/site/v2/sports/${path}/scoreboard`,
    );
    const events = page.events ?? [];
    return { events, raw: { events }, week: page.week?.number };
  }
  const days = Array.from({ length: DAYS }, (_, i) => ymd(new Date(Date.now() + i * 86_400_000)));
  const pages = await Promise.all(
    days.map((date) =>
      soft(`${path} ${date}`, { events: [] as RawEvent[] }, () =>
        json<{ events: RawEvent[] }>(`https://site.api.espn.com/apis/site/v2/sports/${path}/scoreboard?dates=${date}&limit=100`),
      ),
    ),
  );
  const seen = new Set<string>();
  const events: RawEvent[] = [];
  for (const page of pages) {
    for (const event of page.events ?? []) {
      if (!event.id || seen.has(event.id)) continue;
      seen.add(event.id);
      events.push(event);
    }
  }
  return { events, raw: { events } };
}

async function buildLeague(
  id: SportId,
): Promise<{ games: GameOdds[]; kalshi: ReturnType<typeof parseKalshi>; week?: number; sources: string[] } | null> {
  const league = ODDS_LEAGUES[id];
  if (!league) return null;
  const [sport, code] = league.path.split('/');

  const { events, raw, week } = await soft(`${id} scoreboard`, { events: [], raw: { events: [] }, week: undefined }, () =>
    slate(league.path, league.weekly === true),
  );
  if (!events.length) return null;

  // Moneylines and the juice live on the core endpoint, not the scoreboard. For hockey
  // the scoreboard carries no prices at all, so without this the league looks unpriced.
  const detail: Record<string, unknown> = {};
  await Promise.all(
    events.map(async (event) => {
      const comp = event.competitions?.[0];
      if (!event.id || !comp?.id) return;
      try {
        const odds = await json<{ items?: unknown[] }>(
          `https://sports.core.api.espn.com/v2/sports/${sport}/leagues/${code}/events/${event.id}/competitions/${comp.id}/odds`,
        );
        if (odds.items?.length) detail[comp.id] = odds.items[0];
      } catch {
        // One unpriced game is not worth losing the league over.
      }
    }),
  );

  const games = parseScoreboard(raw, detail as never).filter((g) => g.hold !== null || g.total !== null || g.spread !== null);
  if (!games.length) return null;

  const kalshi = league.kalshi
    ? await soft(`${id} kalshi`, [], async () =>
        parseKalshi(
          await json<unknown>(
            `https://api.elections.kalshi.com/trade-api/v2/markets?limit=200&status=open&series_ticker=${league.kalshi}`,
          ),
        ),
      )
    : [];

  const book = games.find((g) => g.provider)?.provider ?? 'the books';
  return { games, kalshi, week, sources: [book, ...(kalshi.length ? ['Kalshi'] : [])] };
}

/**
 * Whether there is a source whose terms allow us to republish its prices.
 *
 * There is not, at present, which is why this is off. The two sources this was built
 * on are both read-only to us: ESPN grants personal, non-commercial use and bans
 * automated access outright, and Kalshi's developer agreement bars storing its market
 * data for anything but your own trading on the exchange, or sharing it with third
 * parties without written authorisation. Publishing a file of their prices to every
 * user is the thing both of those describe.
 *
 * Everything below still works. Set ODDS_SOURCE to a licensed feed — The Odds API's
 * free tier permits redistribution with attribution, and Kalshi may grant written
 * authorisation if asked — and the boards come back exactly as they were.
 */
const LICENSED_SOURCE = process.env.ODDS_SOURCE ?? '';

async function main() {
  await mkdir(OUT, { recursive: true });
  const index: Record<string, { games: number; name: string }> = {};

  if (!LICENSED_SOURCE) {
    // An empty index, not a missing one: the app reads this to decide whether the
    // Betting tab exists, so writing it empty takes the tab away cleanly rather than
    // leaving yesterday's prices on the site forever.
    await writeFile(
      join(OUT, 'odds-index.json'),
      JSON.stringify({ generatedAt: new Date().toISOString(), sports: {}, disabled: 'no licensed odds source' }),
    );
    console.log('  odds: boards are off — no source whose terms permit republishing prices');
    return;
  }

  for (const id of Object.keys(ODDS_LEAGUES) as SportId[]) {
    const name = SPORTS[id]?.name ?? id;
    const built = await soft(`${id} odds`, null, () => buildLeague(id));
    if (!built) {
      console.log(`  ${id}: no board (no games or nothing priced)`);
      continue;
    }
    await writeFile(
      join(OUT, `odds-${id}.json`),
      JSON.stringify({
        generatedAt: new Date().toISOString(),
        sport: id,
        sportName: name,
        ...(built.week ? { week: built.week } : {}),
        sources: built.sources,
        games: built.games,
        kalshi: built.kalshi.slice(0, 40),
      }),
    );
    index[id] = { games: built.games.length, name };
    console.log(`  ${id}: ${built.games.length} games${built.week ? ` (week ${built.week})` : ''}, ${built.kalshi.length} Kalshi markets`);
  }

  // Which leagues have a board right now. The app reads this to decide whether the
  // Betting tab exists for the sport you are on, so the tab is never there to open
  // onto nothing.
  await writeFile(join(OUT, 'odds-index.json'), JSON.stringify({ generatedAt: new Date().toISOString(), sports: index }));
  console.log(`  boards: ${Object.keys(index).join(', ') || 'none'}`);
}

await main();
