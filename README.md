# Fantasy Scout — fantasy stats, news and AI mock drafts for every league

An iPhone + Android app built with Expo (React Native).

Pick your fantasy on the start screen — football, basketball, soccer, hockey or baseball —
and the whole app works in that league: its players, its statistics, its news, its
projections, its mock drafts and its trades.

**Leagues**

| Sport | Leagues |
| --- | --- |
| Football | NFL · College Football |
| Basketball | NBA · WNBA · Men's College Basketball · Women's College Basketball |
| Soccer | Premier League · LaLiga · Serie A · Bundesliga · Ligue 1 · MLS · Champions League · Europa League · Eredivisie · Primeira Liga · Liga MX · EFL Championship · Saudi Pro League · NWSL · Women's Super League |
| Hockey | NHL |
| Baseball | MLB |

Each league brings its own positions, its own starting lineup and its own scoring, all
defined in one file (`src/lib/sports.ts`). Adding a league means adding an entry there.

**What's in the app**

- **Start screen**: every fantasy the app covers, grouped by sport, searchable by league
  or country. Whatever you choose is what you get data on. You can switch any time from
  the header on Home or from My League.
- **Players**: every player in the chosen league, with search, position filters, season
  and per-game projections, this season's points and "draft value" (points over a
  replacement-level player in *your* league format).
- **Player pages**: bio, injury or availability status, **latest news about that player
  from every source**, the Fantasy Scout projection with the reasons behind it, and the
  stat lines that actually score points in your scoring.
- **News tab**: headlines tagged with the players they mention, plus the injury report.
  In the NFL it also has most-added and most-dropped players and the Next man up list.
- **Home**: this week's edge (next man up or the player in best form, injury watch, top
  projection), shortcuts to every tool, and the latest player news.
- **Trade analyzer**: add players to each side and see who wins, by rest-of-season points
  over a replacement player in your format, with reasons.
- **Mock draft**: snake draft against computer managers in any league. In the NFL they
  draft from real average draft position (ADP); elsewhere they draft by value and need.
  You get the top 3 picks every turn, an optional ✨ AI pick with reasoning, and a grade
  and projected standings at the end.
- **My League**: the scoring table for your league, team count, lineup, and — in the NFL —
  Sleeper league import (exact scoring, roster spots and team count).

## Where the data comes from

| League | Players & stats | News | Extras |
| --- | --- | --- | --- |
| NFL | Sleeper | 12 RSS feeds | real ADP, trending adds/drops, weekly game-log model |
| Every other league | ESPN's public endpoints (`src/lib/espn.ts`) | ESPN league news (tagged with the players each story is about) + that sport's RSS feeds | — |

ESPN's endpoints are public but undocumented, so every call fails soft: a league with no
statistics still shows players and news, and the app says which part is missing. Rosters
are read club by club; soccer statistics come from each league's leaders feed, and the
other sports from the per-athlete statistics endpoint.

## How scoring works

Each league carries a scoring profile: a list of rules saying what a stat is worth, and
which of a provider's stat names carry it. Positions can score differently — a goal is
worth 6 to a defender and 4 to a striker — and a rule can score per several of a stat,
such as a point for every three saves. The My League tab prints the whole table, so the
scoring on screen is the scoring the projections use.

- **Football**: PPR, Half-PPR or Standard.
- **Basketball**: points, rebounds, assists, steals, blocks and threes, minus turnovers.
- **Soccer**: Fantasy Premier League style — appearances, goals by position, assists,
  clean sheets, saves, cards.
- **Hockey**: goals, assists, shots, hits and blocks; goalies score wins, saves and shutouts.
- **Baseball**: hits, runs, RBIs and steals for batters; innings, strikeouts, wins and
  saves for pitchers.

In the NFL, importing a Sleeper league uses that league's exact weights instead.

## How it looks

`DESIGN.md` holds the visual direction: the palette with measured contrast ratios, the
type scale, spacing, and the rule that keeps the app one product across five sports —
chrome carries no sport colour at all, so every saturated colour on screen is data (a
position, an injury, a gain or a loss).

The app ships one typeface, Archivo, in four weights (`src/components/typography.ts`). It
is a grotesque with an even, tabular figure set, which is what a column of numbers needs:
every digit occupies the same width, so projections and points line up down the screen.
All four cuts are registered under one family name, so any style that sets `fontWeight`
picks the right cut without naming a face. Four static files come to 480 KB — Inter's
equivalents were over 1 MB, which is too much for a site people install on a phone.

## How player news works

`src/lib/newsSources.ts` lists the NFL feeds; every other league's feeds live with the
league in `src/lib/sports.ts`, alongside ESPN's own league news. Every 15 minutes the app
reads them, finds each player whose full name appears in a headline or summary, removes
duplicate stories, and files each story under those players. ESPN tags its articles with
the players they are about, so those stories reach the right player page even when the
headline never spells the name out. Player pages show their stories newest first; tapping
one opens the full article on the publisher's site. The Players list shows 📰 and a count
for players in the news over the last 3 days. The My League tab shows which sources are working.

The app shows headlines and summaries exactly as each feed provides them and links to the
original, rather than copying articles.

Feeds marked "unverified" in `newsSources.ts` weren't confirmed when the list was made.
Any feed that fails is skipped. To add a source, add its RSS or Atom URL to the list, or to
a league's `feeds` in `sports.ts`.

## How Fantasy Scout projections work

**In the NFL**, the app makes its own projections (`src/lib/projectionEngine.ts`) from last
season and every finished week of this season:

1. **Role**: each player's share of his team's pass attempts, carries and targets, with
   recent games counting more (each older game counts 12% less; last season counts 30% less).
2. **Efficiency**: catch rate, yards and TDs per target, yards and TDs per carry, and
   passing rates. Small samples are pulled toward league averages, so one big game doesn't
   make a star.
3. **Team volume**: how many passes, runs and targets his current team has run lately. A
   player who changed teams keeps his share but gets his new team's volume.
4. **Player status**: Questionable = 75% chance to play, Doubtful = 15%, Out/IR/Suspended =
   0 for the next game. Season totals subtract expected missed games (IR ≈ 6 games) plus a
   normal injury rate by position.
5. **Team status**: work left by injured or departed players goes to healthy teammates,
   mostly at the same position and mostly to the next man on the depth chart. If a backup
   is the only healthy option, he gets nearly all of it. When the starting QB is out, the
   backup takes over and receivers' yards and TDs drop to match the backup's passing.
6. **Age**: small boosts for players in their early-career breakout years, and trims for
   older RBs, WRs, TEs and QBs (season view only).

**In every other league** (`src/lib/leagueProjections.ts`), only the NFL publishes weekly
game logs and depth charts in that detail, so projections are built from what every
provider does give: this season's totals and the games each player has played. A player's
rate per game is carried forward across the games left in the season and discounted by the
chance he features, so a suspended striker and a fit one are not projected alike. Every
projection comes with plain-language reasons, including which stats his points come from.

If the data can't be loaded, the app falls back to Sleeper's projections (NFL) and then to
estimates from each player's relevance order.

Data refreshes automatically: players daily, statistics every 6 hours, news every 15
minutes. Pull down on a list to force a refresh.

---

## The website version (no PC needed)

`.github/workflows/website.yml` publishes Fantasy Scout as a website on GitHub Pages: on
every code change, and every hour with fresh data. Open it in Safari and tap Share → Add to
Home Screen to get an app icon.

- `scripts/build-data.mts` downloads NFL players, stats, trending players, ADP and news,
  runs the projection model, and writes small JSON files to `public/data/`. The website
  reads those files for the NFL instead of calling outside sites, which browsers would block.
- Other leagues call ESPN's JSON endpoints directly from the browser. Their RSS feeds are
  usually blocked by the browser, so on the web those leagues show ESPN's league news only —
  the My League tab lists what worked.
- `scripts/pwa.mjs` makes the site installable on phones and makes links to player pages work.
- One-time setup: create a **public** GitHub repository, push this project to it, then in
  the repository's Settings → Pages set Source to **GitHub Actions**. The site appears at
  `https://<your-username>.github.io/<repository-name>/`.

## Try it on your phone with Expo Go (free)

You need Node.js on your computer (you already have it) and the free **Expo Go** app on your phone.

```bash
npm install
npx expo start
```

Scan the QR code with your phone's camera (iPhone) or the Expo Go app (Android). Your phone
and computer need to be on the same Wi-Fi.

## Turn on AI draft advice (optional)

The AI runs on a small server so your Anthropic API key never ships inside the app.

1. Get an API key at https://console.anthropic.com.
2. Start the server on your computer:
   - Windows PowerShell: `$env:ANTHROPIC_API_KEY="sk-ant-..."; node server/index.mjs`
   - Mac/Linux: `ANTHROPIC_API_KEY=sk-ant-... node server/index.mjs`
3. Find your computer's local IP address (Windows: run `ipconfig`, look for IPv4, e.g. `192.168.1.20`).
4. Create a file named `.env` in the project folder containing:
   ```
   EXPO_PUBLIC_AI_SERVER_URL=http://192.168.1.20:8787
   ```
5. Restart `npx expo start`. A "✨ Ask AI for advice" button now appears during mock drafts.

For the public app, host `server/index.mjs` on a service such as Render, Railway or Fly.io
and put that https address in `.env`. The server has a per-IP rate limit
(`RATE_LIMIT_PER_MIN`, default 20) and you can pick the model with `ANTHROPIC_MODEL`.

## Publish to the App Store and Google Play

Builds happen in Expo's cloud, so no Mac is needed.

1. Create accounts: Expo (free), Apple Developer Program (yearly fee), Google Play Console (one-time fee).
2. `bundleIdentifier` / `package` in `app.json` are `com.fantasyscout.app`. Change them to
   something you own, and replace the icons in `assets/`.
3. `npx eas-cli@latest login`, then `npx eas-cli@latest build --platform all`.
4. `npx eas-cli@latest submit --platform ios` (and `android`).

Both stores require a privacy policy URL. Apple also reviews apps for "minimum
functionality", so the app should feel complete before you submit.

## ⚠️ Before a public release: data licensing

- **Sleeper's API is free for non-commercial use only.** If the app makes money (ads,
  subscriptions, paid features), you need a commercial license from Sleeper or a paid data
  provider. Trending data must credit Sleeper (the News tab does).
- **ESPN's endpoints** used for every league outside the NFL are public but undocumented
  and not licensed for commercial use. For a paid release, move those leagues to a licensed
  provider (SportsDataIO, Sportradar, Opta or API-Football all cover these competitions);
  only `src/lib/espn.ts` would change, since the rest of the app works from the shapes in
  `src/lib/types.ts`.
- **Game logs, projections and stats** come from Sleeper endpoints that aren't officially
  documented, so they could change without notice. For a public release, move the game logs
  to nflverse's open data (on a server) and keep the projection model, which works with any
  source of weekly stats.
- **News feeds**: check each source's terms before a public or paid release. ESPN allows its
  feeds in news aggregators, but not with ads placed in its content or with headlines,
  summaries or links changed. Some feeds are personal-use only; remove those or get permission.
- **ADP** comes from Fantasy Football Calculator, which is free for personal and commercial
  use as long as you credit them (the Mock Draft screen does).
- **Written news articles** are copyrighted, so they need a licensed news feed (e.g.
  SportsDataIO, Rotowire or FantasyPros' paid API).
- Long term, a server should fetch data and run the projection model once for everyone,
  rather than each phone downloading player lists and a season of game logs.

## Project layout

```
src/app/            screens (Expo Router: files are routes)
  start.tsx         the start screen: pick a fantasy league
  (tabs)/index.tsx  Home
  (tabs)/players.tsx Players
  (tabs)/news.tsx   News
  (tabs)/draft.tsx  Mock draft
  (tabs)/league.tsx My League
  player/[id].tsx   Player page
  trade.tsx         Trade analyzer
src/components/
  ui.tsx            the design system: colours, type, Card, Chip, Button, badges
  typography.ts     the typeface and its four weights
src/lib/
  sports.ts         every league: positions, lineups, scoring, feeds (no app dependencies)
  espnParse.ts      provider responses into players and stat lines (no app dependencies)
  espn.ts           players, statistics and news for every league outside the NFL
  leagueProjections.ts  projections from season totals (no app dependencies)
  sleeper.ts        Sleeper API client with caching (NFL)
  scoring.ts        scoring formats, league settings and league import helpers
  projectionEngine.ts  the NFL game-log projection model (no app dependencies)
  adp.ts            Fantasy Football Calculator ADP (NFL)
  newsSources.ts    the NFL news feeds, and the links shown on player pages
  newsParse.ts      feed parsing and matching stories to players
  news.ts           downloads and caches every source for the chosen league
  draftEngine.ts    rankings, draft simulation, suggestions, grading
  insights.ts       next man up (NFL)
  ai.ts             calls the AI server
  store.tsx         shared app data, and the chosen league
server/index.mjs    AI advice server (no dependencies)
tests/              draft engine, projection model, leagues and news tests: npm test
```

Checks: `npm test` and `npm run typecheck`.

## Ideas for version 3

Licensed data for the non-NFL leagues · ESPN and Yahoo league import · a licensed news feed ·
weekly start/sit advice · waiver-wire alerts as push notifications · live draft assistant
synced to a real draft · fixture difficulty for the soccer leagues.
