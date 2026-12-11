# Where Fantasy Scout's data comes from, and on what terms

Checked against each publisher's own terms, December 2026. Not legal advice; it is a
record of what the terms say so that nobody has to guess later.

## The short version

**Fantasy Scout is free and non-commercial, and most of its data is only available on
that condition.** Three of the sources below permit personal, non-commercial use and
nothing more. Charging for the app — a subscription, a one-off purchase, advertising or
affiliate revenue — does not bend those terms, it steps outside them.

**Two sources are already outside their terms even while the app is free**, and are
marked below. Those are worth fixing whatever happens with pricing.

## Source by source

### Sleeper — `api.sleeper.app`
NFL player list, rosters, leagues, drafts, trending adds and drops.

Documented, read-only, no key. **Free for non-commercial use; commercial use requires a
licence from Sleeper, arranged by contacting them.** Asks for under 1,000 calls a
minute, and that the full player directory — 14.6 MB of JSON — not be fetched more than
once a day.

Fetching it only daily made every injury designation in the app up to a day stale, which
is the worst possible field to be stale on. So the build revalidates it about hourly
with `If-None-Match` instead: Sleeper serves an ETag and a ten-minute `cache-control` on
that endpoint, so asking whether it has changed costs a few hundred bytes and the body
only comes down when it actually changed. If their server ever ignores the conditional
request and sends the whole file anyway, the build notices after three times and backs
off to once a day on its own.

*Status: within terms while the app is free. A paid app needs a licence from Sleeper.*

### ESPN — undocumented endpoints
Projections, soccer, baseball and basketball rosters and stats, scoreboards, some
headshots.

ESPN publishes no developer API. Its Terms of Use grant a licence to use the service
for **personal, non-commercial use only**, and route to Disney's Terms of Use, which
ban using a robot, script or other automated means to access, monitor, copy or extract
the service — which is what this build does, hourly.

*Status: **outside terms today.** The automated access is banned on its own, before
money enters into it. This is the weakest part of the stack and the first thing a
licensed provider would replace.*

### Kalshi — `api.elections.kalshi.com`
Prices on the Betting tab.

The market data endpoints are public and keyless, but the terms attached are narrow.
Kalshi's Developer Agreement limits API use to facilitating a member's own trading on
the exchange, and bars collecting, caching, aggregating or storing API data for any
other purpose, or sharing it with third parties without written authorisation. The data
terms of use are personal and non-commercial, and bar systematic retrieval to build a
database.

Fantasy Scout fetches these prices on a schedule, stores them in a file and republishes
that file to everyone who opens the app. That is third-party redistribution.

*Status: **outside terms today.** Being free does not cover it; the redistribution is
the problem. Options are to ask Kalshi for written authorisation, or to stop
republishing their prices.*

### Wikimedia Commons and Wikidata
Soccer player photographs.

CC-BY and CC-BY-SA. **Commercial use is expressly permitted** — these licences do not
restrict it — on condition the photographer and licence are credited, which the app does
on each player's page and on a credits screen. The app displays the unmodified file and
frames it in the layout, rather than publishing a cropped derivative, so ShareAlike has
nothing to attach to.

*Status: within terms, and the only source that stays within them if the app ever
charges.*

### League and platform media servers
`resources.premierleague.com`, `a.espncdn.com`, `sleepercdn.com`, `assets.nhle.com` —
player headshots, hotlinked.

No licence, in either direction. Common practice is not permission.

*Status: grey while free; clearly worse attached to a paid product.*

### News RSS feeds
Headline and a link to the publisher, never the article text. Ordinary use of a feed
published for the purpose.

*Status: fine.*

## What this means for charging money

The app's own work — the projection model, the accuracy record, the notes, the draft and
trade engines, the design — is yours to sell. The data underneath it mostly is not.

A paid Fantasy Scout needs, at minimum:

- a licensed data provider to replace ESPN (SportMonks, API-Football, Sportradar and
  similar; roughly $30–60 a month at the small end, more for full NFL coverage),
- a commercial licence from Sleeper, or no Sleeper integration,
- written authorisation from Kalshi, or no Kalshi prices,
- Apple In-App Purchase for anything sold inside an iOS app, which takes 15–30%,
- and a server, because entitlements cannot be checked by a static site.

## The rule

**Anyone adding a paywall, a subscription, advertising or an affiliate link has to work
through this file first.** The free licences are not a technicality; they are the only
reason most of this data is here at all.
