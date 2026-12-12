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

### ESPN — gone from every sport the app builds
ESPN publishes no developer API. Its Terms of Use grant a licence for **personal,
non-commercial use only**, and route to Disney's Terms of Use, which ban using a robot
or script to access, monitor, copy or extract the service. The automated access is
barred on its own, before money enters into it.

**Gone from the NFL build** (December 2026). It supplied a second projection and the
bye weeks; the byes now come from the schedule, which is a plain fact rather than an
inference from a zero, and the projection blend is the model plus Sleeper.

**Gone from college football** (December 2026), which was the last active sport still
running on it — rosters, stats, scoreboards and news. It now runs on
CollegeFootballData, which licenses exactly this. No active sport calls ESPN.

**The ten archived sports** still have ESPN-backed builders in the file, but
`ACTIVE_SPORTS` stops them being fetched at all. If any of them is ever switched back
on, it needs a licensed source first — the code being present is not permission to run
it. Their free alternatives (`statsapi.mlb.com`, `stats.nba.com`, the NHL endpoints) are
undocumented and unlicensed in the same way, so swapping one for another buys nothing.

**The one ESPN use that is fine:** importing a user's own ESPN fantasy league. That runs
on the user's device, at their request, for a league they have deliberately set public,
one request per action. That is a person reading their own data — which is what
"personal use" means — not this project sweeping ESPN on a schedule.

*Status: no automated ESPN access in anything the app builds. The league import stays.*

### CollegeFootballData
College football: teams, rosters, player season stats and the schedule.

Needs a free API key, held in the `CFBD_API_KEY` repository secret and never in the
repo. Their terms permit **commercial use**, and scheduled polling is encouraged rather
than tolerated — the opposite of every undocumented endpoint this project has had to
walk away from. The free tier's call limit is not published; paid Patreon tiers raise
the shared quota and add live data.

Two honest limits: CFBD publishes no headshots, so college players show a Wikimedia
photo where one exists and a silhouette otherwise; and games played is not carried on
the season stat lines, so the team's completed games stand in for it, which flatters a
player who missed time.

*Status: within terms, commercially too, and the only sport source here that says so in
writing.*

### Kalshi — removed
Betting prices, until December 2026.

Their market data endpoints are public and keyless, but the terms attached are narrow:
the Developer Agreement limits API use to facilitating a member's own trading on the
exchange and bars sharing collected data with third parties without written
authorisation, and the data terms of use are personal and non-commercial. The app
fetched prices on a schedule and republished them to every user, which is third-party
redistribution however free the app is.

*Status: gone. The betting feature was removed rather than kept switched off — it could
only come back with a licensed odds feed, which is a cost that was not worth carrying
for it. The code is in the git history if that ever changes.*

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

### nflverse
NFL schedules, betting lines, advanced stats, and every play of every game — used for
the game replays, which publish the last two weeks one file per game.

Published on GitHub under **CC BY 4.0**: free to use, including commercially, with
attribution. Credited in the app's About page as required. Some releases carry data
nflverse credits to third parties — FTN charting is CC BY-SA 4.0 and wants "FTN Data via
nflverse" if it is ever used — so a new dataset from them needs its own check rather
than an assumption that the repository licence covers everything inside it.

The play-by-play release lands a few hours after a game rather than during it, so the
replays are honestly labelled as replays. There is no free, properly-licensed live feed;
in-game data is what the leagues sell.

*Status: within terms, commercially too. The strongest source in this list.*

### News RSS feeds
Headline, a snippet and a link to the publisher, never the article text.

Summaries are cut to 280 characters before they are stored. The data file is public, and
several of these feeds put whole paragraphs of a writer's own analysis in the description
field — FFToday's averaged 644 characters. A snippet is enough to decide whether to click.

Four feeds were dropped in December 2026 on what they actually returned: RotoViz and
Dynasty League Football answered **403**, which is a publisher declining to be read;
WalterPicks answered 404; ESPN's returned nothing. Polling any of them again would be
pointless and rude.

**Three more were dropped on what their terms say**, after actually reading them rather
than marking them unverified:

- **The Athletic** — served from nytimes.com. The NYT terms name RSS feeds explicitly,
  limit content to personal, non-commercial use, and prohibit caching or archiving it
  except by a search engine's spiders. The precedent matters more than the wording for an
  app heading to the App Store: the NYT told Apple that the Pulse News Reader app made
  commercial use of their RSS feed in violation of those terms, and Apple blocked it.
  This was the largest single supplier of headlines here, and it still has to go.
- **RotoBaller** — their terms forbid reproducing, republishing, **storing** or
  transmitting their content. This app stores a summary of every item in a public file,
  which is the thing named.
- **PlayerProfiler** — their terms forbid scraping to aggregate, repurpose or republish
  content, and separately forbid using it to build a competing content service. A
  fantasy app republishing their fantasy headlines is both halves of that sentence.

Five remain: SB Nation, CBS Sports, Pro Football Talk, PFF and FFToday. PFF publishes
its feeds openly and invites people to subscribe to them; the operative clause in its
terms has not been read, and nor have the others'.

**The structural problem, stated plainly.** Publisher feed terms almost universally turn
on the words *personal* and *non-commercial*. The moment the app charges for anything,
"we only show a headline and a snippet" stops being a defence, because the licence was
never about how much was taken. Contrast TechCrunch, which spells out that you may
display feed content with attribution and a link, no inserted advertising, no
modification — that is what permission looks like when it exists, and none of the five
has said it.

Two honest ways out before the membership ships: verify all five one by one and drop
whoever says no, or stop storing other people's words at all and keep a headline and a
link. The second is less work, survives a terms change, and costs a snippet. There is
also a third worth weighing on its merits rather than its licensing: the app already
writes its own player notes from game logs, and that is content nobody can withdraw.

*Status: the three with explicit prohibitions are gone. The remaining five are
unverified and are a blocker for charging, not for shipping free.*

### Typeface and libraries
Archivo, by Omnibus-Type, under the SIL Open Font License, which permits commercial use
and embedding and asks that the licence notice travel with the font. Credited in the
app's About page.

Every npm dependency is MIT, ISC, Apache-2.0, BSD or similar. The only copyleft anywhere
in the tree is MPL-2.0 (lightningcss), a build tool whose files are unmodified and which
is not shipped inside the app. Nothing here constrains what Fantasy Scout may become.

*Status: fine, including commercially.*

## What this means for charging money

The app's own work — the projection model, the accuracy record, the notes, the draft and
trade engines, the design — is yours to sell. The data underneath it mostly is not.

A paid Fantasy Scout needs, at minimum:

- a licensed data provider to replace ESPN (SportMonks, API-Football, Sportradar and
  similar; roughly $30–60 a month at the small end, more for full NFL coverage),
- a commercial licence from Sleeper, or no Sleeper integration,
- Apple In-App Purchase for anything sold inside an iOS app, which takes 15–30%,
- and a server, because entitlements cannot be checked by a static site.

## The rule

**Anyone adding a paywall, a subscription, advertising or an affiliate link has to work
through this file first.** The free licences are not a technicality; they are the only
reason most of this data is here at all.
