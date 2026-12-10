# Where Fantasy Scout's data comes from, and on what terms

Kept so the position is written down somewhere rather than remembered.

## The short version

Fantasy Scout is **free and non-commercial**: no purchase, no subscription, no
advertising, no affiliate links, no revenue of any kind. That is not only a product
choice. Several of the sources below are free *for non-commercial use* and chargeable
otherwise, so the moment the app earns money, the terms it relies on stop applying and
the data has to be licensed instead.

**Anyone adding a paywall, ads or an affiliate link to this app has to revisit this
file first.**

## Sources

| Source | Used for | Terms |
| --- | --- | --- |
| **Sleeper API** (`api.sleeper.app`) | NFL player list, rosters, leagues, drafts, trending adds/drops | Documented, read-only, no key. Free for non-commercial use; commercial use requires a licence from Sleeper. Asks for under 1,000 calls/minute, and that the full player dump be fetched **at most once a day** — the build caches it for 23 hours for exactly this reason. |
| **Sleeper (undocumented)** (`api.sleeper.com`) | Weekly projections | Not documented and not promised. Wrapped so a failure costs a second opinion, not the build. |
| **ESPN (undocumented)** | Projections, soccer/baseball/basketball rosters and stats, scoreboards | ESPN has published no public developer API since 2014. These endpoints are undocumented and unsanctioned; they could change or close at any time, and they are not licensed. Every one fails soft. **This is the weakest link in the stack.** |
| **Kalshi** (`api.elections.kalshi.com`) | Betting prices | Public, keyless, from a CFTC-regulated exchange. Displayed as information; the app takes no bets and earns nothing from any. |
| **Wikimedia Commons / Wikidata** | Soccer player photographs | CC-BY and CC-BY-SA. Free for any use **provided the photographer is credited** — which the app does, on each player's page and on a credits screen. This is the only image source whose terms the app can point to. |
| **League media servers** (`resources.premierleague.com`, `a.espncdn.com`, `sleepercdn.com`, `assets.nhle.com`) | Player headshots | Hotlinked, unlicensed. Common practice, not permission. Lowest-risk while the app is free and non-commercial. |
| **News RSS feeds** | Headlines | Public feeds, used as headline plus link to the publisher, never reproducing article text. |

## What money would buy

A licensed provider (SportMonks, API-Football, Sportradar and similar, roughly
$30–60/month at the small end) would replace the ESPN dependency and the hotlinked
headshots with data and images that come with the right to use them, and would supply
uniform studio headshots for the leagues that have none today.

Until then the free position is: stay non-commercial, credit what requires crediting,
respect each publisher's stated rate limits, and keep every unsanctioned source behind a
soft failure so the app degrades rather than breaks.
