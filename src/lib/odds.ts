/**
 * The betting board: what the market is charging for this week's games.
 *
 * This is a reference screen, not a tip sheet. It reports the lines and converts them to
 * probabilities, and it stops there. No pick is flagged as good, no edge is claimed, and
 * nothing here is compared against the app's own projections — a sportsbook prices these
 * markets with staff, live money and far better data than a fantasy app has, and a model
 * built on free public feeds that claims to beat them is selling confidence rather than
 * information.
 *
 * The one genuinely useful thing a screen like this can do is show the vig plainly. A
 * book's two prices always add up to more than certainty, and that margin is the cost of
 * betting. It is quoted on every game here next to the prices it is buried in.
 *
 * Sources, both free and keyless: ESPN's scoreboard and odds endpoints, and Kalshi, whose
 * prices are a regulated exchange's real money rather than a book's marked-up line.
 *
 * Pure module: parsing and arithmetic only, no network.
 */

/**
 * American odds to the probability they imply, before the book's margin is taken out.
 *
 * -110 means staking 110 to win 100, which only pays if the outcome happens about 52.4%
 * of the time. +670 means staking 100 to win 670, which needs about 13%.
 */
export function impliedProbability(american: number): number {
  if (!Number.isFinite(american) || american === 0) return 0;
  return american < 0 ? -american / (-american + 100) : 100 / (american + 100);
}

/**
 * Strips the book's margin from a set of prices on the same event.
 *
 * The two sides of a game imply more than 100% between them; the excess is the vig, and
 * it is the house's cut. Scaling the probabilities back to one gives a fairer read on
 * what the market actually thinks, which is the number worth looking at.
 */
export function removeVig(probs: number[]): number[] {
  const total = probs.reduce((t, p) => t + p, 0);
  if (total <= 0) return probs.map(() => 0);
  return probs.map((p) => p / total);
}

/** How much more than certainty a set of prices adds up to, as a percentage of the stake. */
export function holdPercent(probs: number[]): number {
  const total = probs.reduce((t, p) => t + p, 0);
  return total > 0 ? (total - 1) * 100 : 0;
}

/**
 * What a hundred-dollar bet returns in profit, which is what the odds actually mean.
 *
 * "+191" and "-230" are a trade convention, not a readable number, and a board that
 * prints them without translation is only legible to people who already know. +191
 * returns 191 on a hundred staked; -230 returns about 43.
 */
export function profitOnHundred(american: number | null | undefined): number | null {
  if (american === null || american === undefined || !Number.isFinite(american) || american === 0) return null;
  return american > 0 ? american : 10000 / -american;
}

/** American odds as people write them: +150, -110. */
export function formatAmerican(odds: number | null | undefined): string {
  if (odds === null || odds === undefined || !Number.isFinite(odds)) return '–';
  return odds > 0 ? `+${Math.round(odds)}` : String(Math.round(odds));
}

export interface TeamSide {
  abbr: string;
  home: boolean;
  record: string | null;
  moneyLine: number | null;
  /** Chance of winning implied by the moneyline, with the book's margin removed. */
  winChance: number | null;
}

/**
 * The leagues a board can be built for, and where to ask.
 *
 * ESPN's path doubles as the sport and the league for its two endpoints: "hockey/nhl"
 * splits into sports/hockey/leagues/nhl on the one that carries moneylines.
 *
 * A league being listed here is not a promise of a board. Baseball in December returns a
 * spring-training fixture list with no prices on it, and the WNBA returns last season.
 * The build asks every league and publishes only the ones that answer with games.
 */
export interface OddsLeague {
  path: string;
  /** Kalshi's series for its games, where it runs one. */
  kalshi?: string;
  /** Three-way markets: a draw is a real result, so it is priced and must be shown. */
  draws?: boolean;
  /**
   * Plays a weekly slate rather than a nightly one.
   *
   * Basketball and hockey play most nights, so a few days ahead is a board. Football
   * plays once a week across Thursday to Monday, and asking for the next three days on a
   * Wednesday returns Thursday night and nothing else — which is how the NFL board came
   * out with a single game on it. For these, ESPN's own scoreboard already returns the
   * current week in full, so it is asked plainly and answers with the slate.
   */
  weekly?: boolean;
}

export const ODDS_LEAGUES: Record<string, OddsLeague> = {
  nfl: { path: 'football/nfl', kalshi: 'KXNFLGAME', weekly: true },
  cfb: { path: 'football/college-football', weekly: true },
  nba: { path: 'basketball/nba', kalshi: 'KXNBAGAME' },
  wnba: { path: 'basketball/wnba' },
  nhl: { path: 'hockey/nhl', kalshi: 'KXNHLGAME' },
  mlb: { path: 'baseball/mlb', kalshi: 'KXMLBGAME' },
  epl: { path: 'soccer/eng.1', draws: true },
  laliga: { path: 'soccer/esp.1', draws: true },
  seriea: { path: 'soccer/ita.1', draws: true },
  bundesliga: { path: 'soccer/ger.1', draws: true },
  ligue1: { path: 'soccer/fra.1', draws: true },
  mls: { path: 'soccer/usa.1', draws: true },
};

export interface GameOdds {
  id: string;
  /** "SF @ LAC" */
  name: string;
  kickoff: string;
  status: string;
  week: number;
  provider: string | null;
  /** Points the favorite is giving, positive, with the team giving them. */
  spread: number | null;
  favorite: string | null;
  spreadOdds: { home: number | null; away: number | null };
  total: number | null;
  totalOdds: { over: number | null; under: number | null };
  /** The book's margin on the moneyline, in percentage points. */
  hold: number | null;
  teams: TeamSide[];
  /**
   * The draw, where the league has them.
   *
   * In soccer a tie is a result people bet on, so the market prices three outcomes rather
   * than two. Splitting such a game between two teams would hand the draw's share of the
   * probability to whichever side happened to be favored, and the numbers would be wrong
   * by roughly a quarter on a tight fixture.
   */
  draw: { moneyLine: number | null; chance: number | null } | null;
}

interface RawCompetitor {
  homeAway?: string;
  team?: { abbreviation?: string };
  records?: { summary?: string }[];
}
interface RawOdds {
  provider?: { name?: string };
  details?: string;
  overUnder?: number;
  spread?: number;
  overOdds?: number;
  underOdds?: number;
  homeTeamOdds?: { moneyLine?: number; spreadOdds?: number; favorite?: boolean };
  awayTeamOdds?: { moneyLine?: number; spreadOdds?: number; favorite?: boolean };
  drawOdds?: { moneyLine?: number };
}
interface RawEvent {
  id?: string;
  shortName?: string;
  date?: string;
  week?: { number?: number };
  status?: { type?: { description?: string } };
  competitions?: { id?: string; odds?: RawOdds[]; competitors?: RawCompetitor[] }[];
}

/**
 * Builds the board from ESPN's scoreboard, optionally enriched with the fuller odds its
 * core endpoint carries — the scoreboard gives the spread and the total, but moneylines
 * and the juice on each side only come from the core one.
 */
export function parseScoreboard(raw: unknown, detail: Record<string, RawOdds | undefined> = {}): GameOdds[] {
  const events = (raw as { events?: RawEvent[] })?.events ?? [];
  const out: GameOdds[] = [];
  for (const event of events) {
    const comp = event.competitions?.[0];
    if (!comp) continue;
    const odds = detail[comp.id ?? ''] ?? comp.odds?.[0];
    const competitors = comp.competitors ?? [];

    const homeMl = odds?.homeTeamOdds?.moneyLine ?? null;
    const awayMl = odds?.awayTeamOdds?.moneyLine ?? null;
    const drawMl = odds?.drawOdds?.moneyLine ?? null;
    let chances: { home: number | null; away: number | null } = { home: null, away: null };
    let drawChance: number | null = null;
    let hold: number | null = null;
    if (homeMl !== null && awayMl !== null) {
      // Every outcome the book prices goes into the same set, so what comes back out
      // totals one. A soccer game has three.
      const prices = drawMl !== null ? [homeMl, awayMl, drawMl] : [homeMl, awayMl];
      const rawProbs = prices.map(impliedProbability);
      hold = Math.round(holdPercent(rawProbs) * 10) / 10;
      const fair = removeVig(rawProbs);
      chances = { home: fair[0], away: fair[1] };
      drawChance = drawMl !== null ? fair[2] : null;
    }

    const teams: TeamSide[] = competitors.map((c) => {
      const home = c.homeAway === 'home';
      return {
        abbr: c.team?.abbreviation ?? '?',
        home,
        record: c.records?.[0]?.summary ?? null,
        moneyLine: home ? homeMl : awayMl,
        winChance: home ? chances.home : chances.away,
      };
    });

    // ESPN writes the spread from the home team's point of view and the favorite is
    // flagged separately; "SF -13.5" in `details` is the plain-language version.
    //
    // Not on a three-way card. ESPN returns a 0.5 there, which is a goal handicap and
    // not the point spread this app explains — "only wins by 5 or more" means nothing
    // against half a goal, and a soccer game is already fully described by three prices
    // and a goal total. Showing it would be a number nobody asked for and few would read
    // correctly.
    const threeWay = drawMl !== null;
    const favorite = threeWay ? null : (odds?.details?.split(' ')[0] ?? null);
    const spread = threeWay || odds?.spread == null ? null : Math.abs(odds.spread);

    out.push({
      id: event.id ?? '',
      name: event.shortName ?? '',
      kickoff: event.date ?? '',
      status: event.status?.type?.description ?? '',
      week: event.week?.number ?? 0,
      provider: odds?.provider?.name ?? null,
      spread,
      favorite: spread != null ? favorite : null,
      spreadOdds: { home: odds?.homeTeamOdds?.spreadOdds ?? null, away: odds?.awayTeamOdds?.spreadOdds ?? null },
      total: odds?.overUnder ?? null,
      totalOdds: { over: odds?.overOdds ?? null, under: odds?.underOdds ?? null },
      hold,
      teams,
      draw: drawMl !== null ? { moneyLine: drawMl, chance: drawChance } : null,
    });
  }
  return out.sort((a, b) => a.kickoff.localeCompare(b.kickoff));
}

export interface KalshiMarket {
  ticker: string;
  title: string;
  /** Cents to buy "yes", which on a contract settling at 100 is the market's probability. */
  yesPrice: number | null;
  noPrice: number | null;
  volume: number;
  closes: string | null;
}

/**
 * Kalshi's open markets. A contract settles at 100 cents if the thing happens, so the
 * price in cents is the probability the market is charging, with a far thinner margin
 * than a sportsbook takes. The midpoint of the bid and the ask is the fairest single
 * number to quote.
 */
export function parseKalshi(raw: unknown): KalshiMarket[] {
  const markets = (raw as { markets?: Record<string, unknown>[] })?.markets ?? [];
  const out: KalshiMarket[] = [];
  for (const m of markets) {
    const bid = cents(m.yes_bid, m.yes_bid_dollars);
    const ask = cents(m.yes_ask, m.yes_ask_dollars);
    // A two-sided quote is the best read; a market with only one side, or none yet, falls
    // back to whatever it last traded at. A listed game that nobody has bet on has no
    // price at all, and an exchange with no money in it has nothing to tell anyone.
    const quoted = bid !== null && ask !== null && bid > 0 && ask > 0 ? (bid + ask) / 2 : null;
    const price = quoted ?? cents(m.last_price, m.last_price_dollars);
    if (price === null || price <= 0 || price >= 100) continue;
    out.push({
      ticker: String(m.ticker ?? ''),
      title: String(m.title ?? m.ticker ?? ''),
      yesPrice: Math.round(price),
      noPrice: 100 - Math.round(price),
      volume: num(m.volume_fp) ?? num(m.volume) ?? 0,
      closes: typeof m.close_time === 'string' ? m.close_time : null,
    });
  }
  return out.filter((m) => m.ticker).sort((a, b) => b.volume - a.volume);
}

/**
 * A number from a field that may or may not be one.
 *
 * Kalshi quotes its prices as strings — `yes_bid_dollars: "0.1800"` — so a check for
 * `typeof v === 'number'` silently discards every price on the exchange and leaves a
 * board that looks merely empty rather than broken.
 */
function num(v: unknown): number | null {
  if (typeof v === 'number') return Number.isFinite(v) ? v : null;
  if (typeof v === 'string' && v.trim() !== '') {
    const parsed = Number(v);
    return Number.isFinite(parsed) ? parsed : null;
  }
  return null;
}

/**
 * A Kalshi price in cents, from whichever field this version of the API is using.
 *
 * It used to quote `yes_bid` in cents and now quotes `yes_bid_dollars` in dollars, which
 * is the hazard of an endpoint with no published contract: the numbers keep their meaning
 * and change their name and their scale underneath you. Both are read, and a dollar
 * figure is recognised by being a fraction of one rather than by its field name, so a
 * third spelling will still land in the right place.
 */
function cents(inCents: unknown, inDollars: unknown): number | null {
  const dollars = num(inDollars);
  if (dollars !== null) return dollars <= 1 ? dollars * 100 : dollars;
  const plain = num(inCents);
  if (plain === null) return null;
  return plain > 0 && plain < 1 ? plain * 100 : plain;
}

export interface OddsData {
  generatedAt: string;
  /** Which league this board is for, so a screen never shows another sport's games. */
  sport: string;
  sportName: string;
  /** Week number, for leagues that play weekly. */
  week?: number;
  /** Named so nobody has to guess where a line came from. */
  sources: string[];
  games: GameOdds[];
  kalshi: KalshiMarket[];
}
