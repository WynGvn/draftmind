# Fantasy Scout — fantasy football stats, news and AI mock drafts

An iPhone + Android app built with Expo (React Native).

**What's in the app**

- **Players**: every fantasy-relevant NFL player, with search, position filters, season and this-week projections, this season's points and "draft value" (points over a replacement-level player in *your* league format).
- **Player pages**: bio, injury status, **latest news about that player from every source**, Fantasy Scout projection with the reasons behind it, season stat line, and Sleeper's projection for comparison.
- **News tab**: headlines from ESPN, The Athletic, SB Nation, CBS Sports, Pro Football Talk, PFF, FFToday, RotoViz, PlayerProfiler, Dynasty League Football, RotoBaller and WalterPicks, each tagged with the players it mentions; plus most-added and most-dropped players in the last 24 hours, the injury report, and the Next man up list.
- **Home**: this week's edge (next man up, top waiver pickup, injury watch, top projection), shortcuts to every tool, and the latest player news.
- **Trade analyzer**: add players to each side and see who wins, by rest-of-season points over a replacement player in your format, with reasons (best player in the deal, roster spots, points gained or lost by position, injuries).
- **Next man up**: players projected to score more this week because a teammate is out, measured against the same projection with the team fully healthy.
- **Mock draft**: draft against computer managers in a snake draft. Computer teams draft from real average draft position (ADP), so they pick like people do. You get the top 3 picks for your team every turn, an optional ✨ AI pick with reasoning, and a grade and projected standings at the end.
- **My League**: import a Sleeper league by username (exact scoring, roster spots and team count), or pick PPR / Half-PPR / Standard, team count and 1-QB / Superflex yourself (for ESPN, Yahoo and other leagues).

## How it looks

`DESIGN.md` holds the visual direction: the palette with measured contrast ratios, the
type scale, spacing, and the rule that keeps the app one product across every sport —
chrome carries no sport colour at all, so every saturated colour on screen is data (a
position, an injury, a gain or a loss).

The app ships one typeface, Archivo, in five weights (`src/components/typography.ts`).
It is a grotesque with an even, tabular figure set, which is what a column of numbers
needs: every digit occupies the same width, so projections and points line up down the
screen. All five cuts are registered under one family name, so any style that sets
`fontWeight` picks the right cut without naming a face.

## How player news works

`src/lib/newsSources.ts` lists the news feeds. Every 15 minutes the app reads them, finds each player whose full name appears in a headline or summary, removes duplicate stories, and files each story under those players. Player pages show their stories newest first; tapping one opens the full article on the publisher's site. The Players list shows 📰 and a count for players in the news over the last 3 days. The My League tab shows which sources are working.

The app shows headlines and summaries exactly as each feed provides them and links to the original, rather than copying articles. FantasyPros has no feed apps may use (its API is personal-use only), so player pages link to FantasyPros, ESPN and WalterPicks instead ("More on…").

Feeds marked "unverified" in `newsSources.ts` weren't confirmed when the list was made. Any feed that fails is skipped. To add a source, add its RSS or Atom URL to the list.

## How Fantasy Scout projections work

The app makes its own projections (`src/lib/projectionEngine.ts`) from last season and every finished week of this season:

1. **Role**: each player's share of his team's pass attempts, carries and targets, with recent games counting more (each older game counts 12% less; last season counts 30% less).
2. **Efficiency**: catch rate, yards and TDs per target, yards and TDs per carry, and passing rates. Small samples are pulled toward league averages, so one big game doesn't make a star.
3. **Team volume**: how many passes, runs and targets his current team has run lately. A player who changed teams keeps his share but gets his new team's volume.
4. **Player status**: Questionable = 75% chance to play, Doubtful = 15%, Out/IR/Suspended = 0 for the next game. Season totals subtract expected missed games (IR ≈ 6 games) plus a normal injury rate by position.
5. **Team status**: work left by injured or departed players goes to healthy teammates, mostly at the same position and mostly to the next man on the depth chart. If a backup is the only healthy option, he gets nearly all of it. When the starting QB is out, the backup takes over and receivers' yards and TDs drop to match the backup's passing.
6. **Age**: small boosts for players in their early-career breakout years, and trims for older RBs, WRs, TEs and QBs (season view only).

Every projection comes with plain-language reasons, such as "+12.6 carries per game with [starter] Out".

If game logs can't be loaded, the app falls back to Sleeper's projections, then to estimates from Sleeper's rankings.

Data refreshes automatically: players daily, projections twice a day, stats every 6 hours and trends hourly. Pull down on a list to force a refresh.

---

## The website version (no PC needed)

`.github/workflows/website.yml` publishes Fantasy Scout as a website on GitHub Pages: on every code change, and every hour with fresh data. Open it in Safari and tap Share → Add to Home Screen to get an app icon.

- `scripts/build-data.mts` downloads players, stats, trending players, ADP and news, runs the Fantasy Scout projection model, and writes small JSON files to `public/data/`. The website reads those files instead of calling outside sites, which browsers would block.
- `scripts/pwa.mjs` makes the site installable on phones and makes links to player pages work.
- One-time setup: create a **public** GitHub repository, push this project to it, then in the repository's Settings → Pages set Source to **GitHub Actions**. The site appears at `https://<your-username>.github.io/<repository-name>/`.
- Importing a Sleeper league still talks to Sleeper directly from the browser.

## Try it on your phone with Expo Go (free)

You need Node.js on your computer (you already have it) and the free **Expo Go** app on your phone.

```bash
cd draftmind
npm install
npx expo start
```

Scan the QR code with your phone's camera (iPhone) or the Expo Go app (Android). Your phone and computer need to be on the same Wi-Fi.

## Turn on AI draft advice (optional)

The AI runs on a small server so your Anthropic API key never ships inside the app.

1. Get an API key at https://console.anthropic.com.
2. Start the server on your computer:
   - Windows PowerShell: `$env:ANTHROPIC_API_KEY="sk-ant-..."; node server/index.mjs`
   - Mac/Linux: `ANTHROPIC_API_KEY=sk-ant-... node server/index.mjs`
3. Find your computer's local IP address (Windows: run `ipconfig`, look for IPv4, e.g. `192.168.1.20`).
4. Create a file named `.env` in the `draftmind` folder containing:
   ```
   EXPO_PUBLIC_AI_SERVER_URL=http://192.168.1.20:8787
   ```
5. Restart `npx expo start`. A "✨ Ask AI for advice" button now appears during mock drafts.

For the public app, host `server/index.mjs` on a service such as Render, Railway or Fly.io and put that https address in `.env`. The server has a per-IP rate limit (`RATE_LIMIT_PER_MIN`, default 20) and you can pick the model with `ANTHROPIC_MODEL`.

## Publish to the App Store and Google Play

Builds happen in Expo's cloud, so no Mac is needed.

1. Create accounts: Expo (free), Apple Developer Program (yearly fee), Google Play Console (one-time fee).
2. Change `bundleIdentifier` / `package` in `app.json` from `com.draftmind.app` to something you own, and replace the icons in `assets/`.
3. `npx eas-cli@latest login`, then `npx eas-cli@latest build --platform all`.
4. `npx eas-cli@latest submit --platform ios` (and `android`).

Both stores require a privacy policy URL. Apple also reviews apps for "minimum functionality", so the app should feel complete before you submit.

## ⚠️ Before a public release: data licensing

- **Sleeper's API is free for non-commercial use only.** If the app makes money (ads, subscriptions, paid features), you need a commercial license from Sleeper or a paid data provider. Trending data must credit Sleeper (the News tab does).
- **Game logs, projections and stats** come from Sleeper endpoints that aren't officially documented, so they could change without notice. For a public release, move the game logs to nflverse's open data (on a server) and keep the Fantasy Scout model, which works with any source of weekly stats.
- **News feeds**: check each source's terms before a public or paid release. ESPN allows its feeds in news aggregators, but not with ads placed in its content or with headlines, summaries or links changed. Some feeds are personal-use only; remove those from `newsSources.ts` or get permission.
- **ADP** comes from Fantasy Football Calculator, which is free for personal and commercial use as long as you credit them (the Mock Draft screen does).
- **Written news articles** are copyrighted, so they need a licensed news feed (e.g. SportsDataIO, Rotowire or FantasyPros' paid API). Version 1 shows trends and injury reports instead.
- Long term, a server should fetch data and run the projection model once for everyone, rather than each phone downloading the player list and a season of game logs (about 30 requests on first launch; finished weeks are cached after that). Sleeper asks apps to cache this way.

## Project layout

```
src/app/            screens (Expo Router: files are routes)
  (tabs)/index.tsx  Players
  (tabs)/news.tsx   News
  (tabs)/draft.tsx  Mock draft
  (tabs)/league.tsx My League
  player/[id].tsx   Player page
src/lib/
  sleeper.ts        Sleeper API client with caching
  scoring.ts        scoring formats and league import helpers
  projectionEngine.ts  Fantasy Scout projection model (no app dependencies)
  adp.ts            Fantasy Football Calculator ADP
  newsSources.ts    the list of news feeds
  newsParse.ts      feed parsing and matching stories to players
  news.ts           downloads and caches the feeds
  draftEngine.ts    rankings, draft simulation, suggestions, grading
  ai.ts             calls the AI server
  store.tsx         shared app data
server/index.mjs    AI advice server (no dependencies)
tests/              draft engine, projection model and news tests: npm test
```

Checks: `npm test` and `npm run typecheck`.

## Ideas for version 2

ESPN and Yahoo league import · a licensed news feed · weekly start/sit advice · trade analyzer · waiver-wire alerts as push notifications · live draft assistant synced to a real Sleeper draft.
