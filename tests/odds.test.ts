import { test } from 'node:test';
import assert from 'node:assert/strict';
import { formatAmerican, holdPercent, impliedProbability, parseKalshi, parseScoreboard, removeVig } from '../src/lib/odds.ts';

const near = (a: number, b: number, tol = 0.002) => assert.ok(Math.abs(a - b) < tol, `${a} vs ${b}`);

test('American odds convert to the probability they imply', () => {
  near(impliedProbability(-110), 0.5238);
  near(impliedProbability(100), 0.5);
  near(impliedProbability(670), 0.1299);
  near(impliedProbability(-1020), 0.9107);
  assert.equal(impliedProbability(0), 0);
});

test('the two sides of a game add up to more than certainty, and that is the vig', () => {
  const probs = [impliedProbability(-110), impliedProbability(-110)];
  near(holdPercent(probs), 4.76, 0.01);
  const fair = removeVig(probs);
  near(fair[0], 0.5);
  near(fair[0] + fair[1], 1);
});

test('removing the vig keeps the favourite the favourite', () => {
  const fair = removeVig([impliedProbability(-1020), impliedProbability(670)]);
  near(fair[0] + fair[1], 1);
  assert.ok(fair[0] > fair[1]);
  near(fair[0], 0.875, 0.01);
});

test('American odds are written the way people write them', () => {
  assert.equal(formatAmerican(-110), '-110');
  assert.equal(formatAmerican(150), '+150');
  assert.equal(formatAmerican(null), '–');
});

const scoreboard = {
  events: [
    {
      id: '401',
      shortName: 'SF @ LAC',
      date: '2026-12-18T01:15Z',
      week: { number: 15 },
      status: { type: { description: 'Scheduled' } },
      competitions: [
        {
          id: '401',
          odds: [{ provider: { name: 'Draft Kings' }, details: 'SF -13.5', spread: 13.5, overUnder: 46.5 }],
          competitors: [
            { homeAway: 'home', team: { abbreviation: 'LAC' }, records: [{ summary: '1-11' }] },
            { homeAway: 'away', team: { abbreviation: 'SF' }, records: [{ summary: '11-1' }] },
          ],
        },
      ],
    },
  ],
};

test('a game reads off the scoreboard with its spread and total', () => {
  const [game] = parseScoreboard(scoreboard);
  assert.equal(game.name, 'SF @ LAC');
  assert.equal(game.spread, 13.5);
  assert.equal(game.favorite, 'SF');
  assert.equal(game.total, 46.5);
  assert.equal(game.provider, 'Draft Kings');
  assert.equal(game.teams.find((t) => t.home)?.abbr, 'LAC');
  assert.equal(game.hold, null, 'without moneylines there is no margin to quote');
});

test('the core endpoint adds moneylines, win chances and the margin', () => {
  const [game] = parseScoreboard(scoreboard, {
    '401': {
      provider: { name: 'Draft Kings' }, details: 'SF -13.5', spread: 13.5, overUnder: 46.5,
      overOdds: -115, underOdds: -104,
      homeTeamOdds: { moneyLine: 670, spreadOdds: -110 },
      awayTeamOdds: { moneyLine: -1020, spreadOdds: -110 },
    },
  });
  const home = game.teams.find((t) => t.home)!;
  const away = game.teams.find((t) => !t.home)!;
  assert.equal(home.moneyLine, 670);
  assert.equal(away.moneyLine, -1020);
  near(away.winChance!, 0.875, 0.01);
  near(home.winChance! + away.winChance!, 1);
  assert.ok(game.hold! > 0 && game.hold! < 10, `hold was ${game.hold}`);
  assert.equal(game.totalOdds.over, -115);
});

test('Kalshi prices are the midpoint of the book, in cents', () => {
  const markets = parseKalshi({
    markets: [
      { ticker: 'KXNFL-A', title: 'Team A wins', yes_bid: 60, yes_ask: 64, volume: 1200, close_time: '2026-12-18T01:15Z' },
      { ticker: 'KXNFL-B', title: 'Team B wins', yes_bid: 36, yes_ask: 40, volume: 9000 },
      { ticker: '', title: 'junk' },
    ],
  });
  assert.equal(markets.length, 2, 'a market with no ticker is dropped');
  assert.equal(markets[0].ticker, 'KXNFL-B', 'busiest market first');
  assert.equal(markets[1].yesPrice, 62);
  assert.equal(markets[1].noPrice, 38);
});

test('a listed game nobody has bet on is left off rather than shown as a dash', () => {
  const markets = parseKalshi({
    markets: [
      // Kalshi lists next week's games before anyone quotes them.
      { ticker: 'KXNFL-FUTURE', title: 'Team C wins', yes_bid: 0, yes_ask: 0, volume: 0 },
      { ticker: 'KXNFL-NOQUOTE', title: 'Team D wins', volume: 0 },
      // One side pulled, but it traded earlier today.
      { ticker: 'KXNFL-THIN', title: 'Team E wins', yes_bid: 0, yes_ask: 55, last_price: 53, volume: 40 },
    ],
  });
  assert.deepEqual(markets.map((m) => m.ticker), ['KXNFL-THIN']);
  assert.equal(markets[0].yesPrice, 53, 'falls back to the last traded price');
});

test('Kalshi prices are read whether the field is cents or dollars', () => {
  // The API moved from `yes_bid` in cents to `yes_bid_dollars` in dollars without notice.
  const inCents = parseKalshi({ markets: [{ ticker: 'A', title: 'A', yes_bid: 60, yes_ask: 64, volume: 5 }] });
  const inDollars = parseKalshi({
    markets: [{ ticker: 'A', title: 'A', yes_bid_dollars: 0.6, yes_ask_dollars: 0.64, volume: 5 }],
  });
  assert.equal(inCents[0].yesPrice, 62);
  assert.equal(inDollars[0].yesPrice, 62);
  assert.equal(inDollars[0].noPrice, 38);

  const lastTraded = parseKalshi({ markets: [{ ticker: 'B', title: 'B', last_price_dollars: 0.53, volume: 9 }] });
  assert.equal(lastTraded[0].yesPrice, 53);
});

test('Kalshi quotes its prices as strings, and they still have to arrive as prices', () => {
  // Exactly the shape the live exchange returns: dollar amounts, as strings.
  const markets = parseKalshi({
    markets: [
      {
        ticker: 'KXNFLGAME-A', title: 'Team A wins',
        yes_bid_dollars: '0.1800', yes_ask_dollars: '0.1900', last_price_dollars: '0.1900',
        volume_fp: '6571.64', status: 'active',
      },
    ],
  });
  assert.equal(markets.length, 1, 'a string price is a price');
  assert.equal(markets[0].yesPrice, 19);
  assert.equal(markets[0].noPrice, 81);
  assert.equal(Math.round(markets[0].volume), 6572);
});

test('odds are translated into what a hundred-dollar bet returns', async () => {
  const { profitOnHundred } = await import('../src/lib/odds.ts');
  near(profitOnHundred(191)!, 191, 0.01);
  near(profitOnHundred(-230)!, 43.48, 0.01);
  near(profitOnHundred(-110)!, 90.91, 0.01);
  near(profitOnHundred(100)!, 100, 0.01);
  assert.equal(profitOnHundred(null), null);
});

test('a count past a million stops being counted in thousands', async () => {
  const { compactCount } = await import('../src/lib/format.ts');
  assert.equal(compactCount(940), '940');
  assert.equal(compactCount(12400), '12.4k');
  // 2,001,993 waiver adds were rendering as "2002.0k", longer than the number itself.
  assert.equal(compactCount(2001993), '2.0M');
});

test('a soccer game splits three ways, because a draw is a result', () => {
  // Brentford at Fulham as DraftKings priced it: home +200, away +130, draw +255.
  const raw = {
    events: [
      {
        id: '9', shortName: 'BRE @ FUL', date: '2026-12-12T15:00Z', week: { number: 0 },
        status: { type: { description: 'Scheduled' } },
        competitions: [
          {
            id: '9',
            odds: [
              {
                provider: { name: 'DraftKings' }, details: 'BRE +130', overUnder: 2.5,
                homeTeamOdds: { moneyLine: 200 },
                awayTeamOdds: { moneyLine: 130 },
                drawOdds: { moneyLine: 255 },
              },
            ],
            competitors: [
              { homeAway: 'home', team: { abbreviation: 'FUL' } },
              { homeAway: 'away', team: { abbreviation: 'BRE' } },
            ],
          },
        ],
      },
    ],
  };
  const [game] = parseScoreboard(raw);
  const home = game.teams.find((t) => t.home)!;
  const away = game.teams.find((t) => !t.home)!;
  assert.ok(game.draw, 'the draw must be carried through');
  const total = home.winChance! + away.winChance! + game.draw!.chance!;
  near(total, 1, 0.0001);
  // Dropping the draw would inflate both teams by about a third.
  assert.ok(away.winChance! < 0.45, `away at ${away.winChance} looks like a two-way split`);
  near(game.draw!.chance!, 0.268, 0.01);
  assert.equal(game.spread, null, 'a goal handicap is not the point spread this app explains');
  assert.equal(game.favorite, null);
});

test('a half-goal handicap is not shown as a point spread', () => {
  // ESPN returns spread 0.5 on three-way cards. Rendered like an NFL line it reads as
  // "wins by 5 or more against half a goal", which is nonsense.
  const [game] = parseScoreboard({
    events: [{
      id: '7', shortName: 'BRE @ FUL',
      competitions: [{
        id: '7',
        odds: [{ details: 'BRE -0.5', spread: 0.5, overUnder: 2.5,
          homeTeamOdds: { moneyLine: 200 }, awayTeamOdds: { moneyLine: 130 }, drawOdds: { moneyLine: 255 } }],
        competitors: [{ homeAway: 'home', team: { abbreviation: 'FUL' } }, { homeAway: 'away', team: { abbreviation: 'BRE' } }],
      }],
    }],
  });
  assert.equal(game.spread, null);
  assert.equal(game.favorite, null);
  assert.equal(game.total, 2.5, 'the goal total is real and stays');
});

test('a two-way game still has no draw attached to it', () => {
  const [game] = parseScoreboard({
    events: [
      {
        id: '1', shortName: 'NY @ CHA', competitions: [{
          id: '1',
          odds: [{ details: 'NY -4.5', spread: 4.5, overUnder: 208.5, homeTeamOdds: { moneyLine: 165 }, awayTeamOdds: { moneyLine: -197 } }],
          competitors: [{ homeAway: 'home', team: { abbreviation: 'CHA' } }, { homeAway: 'away', team: { abbreviation: 'NY' } }],
        }],
      },
    ],
  });
  assert.equal(game.draw, null);
  near(game.teams[0].winChance! + game.teams[1].winChance!, 1);
});

test('every listed league has a path ESPN can be asked for', async () => {
  const { ODDS_LEAGUES } = await import('../src/lib/odds.ts');
  for (const [id, league] of Object.entries(ODDS_LEAGUES)) {
    assert.match(league.path, /^[a-z-]+\/[a-z0-9.-]+$/, `${id} has an unusable path: ${league.path}`);
    const [sport, code] = league.path.split('/');
    assert.ok(sport && code, `${id} does not split into a sport and a league`);
  }
  assert.ok(ODDS_LEAGUES.epl.draws, 'soccer has draws');
  assert.ok(!ODDS_LEAGUES.nba.draws, 'basketball does not');
});
