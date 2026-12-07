# Where the numbers come from, and how far to trust them

This is the note I wish had existed before the board started drifting from consensus. It
records what feeds the projections, what the published research says about how much of a
player's recent form is real, and which of those sources Fantasy Scout is actually
licensed to ship.

## The short version

The valuations are built from Fantasy Scout's own model, averaged with Sleeper's
projections, over the games that are left rather than a whole season. There is no
consensus feed in the blend, and that is the single largest remaining gap. Closing it is
not a matter of tuning constants — it needs market data the app does not currently have
the right to use.

## Licensing, which is the real constraint

| Source | What it gives | Status for a published app |
|---|---|---|
| **FantasyPros** | ECR, ADP, tiers, expert spread, weekly/ROS projections, injuries | API is documented and keyed (`api.fantasypros.com/public/v2/json`, `x-api-key`). Free tier is sample data, non-production. Premium (~$9/mo) is licensed for **personal and non-commercial** use only. Redistribution in a shipped app needs the **Commercial** tier, which is custom-priced. **Not usable today.** |
| **Sleeper** | Players, weekly/season projections, trending adds, league data | Documented, keyless, read-only; asks for attribution on trending data. The projections path the app uses (`api.sleeper.com/projections/...`) is **undocumented** and has changed before. In use. |
| **ESPN** | Ownership, projections | Undocumented, no key, no published third-party terms. The old `fantasy.espn.com` host now redirects without browser headers; `lm-api-reads.fantasy.espn.com` works. **Legal status uncertain.** |
| **Underdog** | Best-ball ADP | No developer portal and no public API. Also the wrong signal in December — best-ball ADP is a preseason draft market. **Not pursued.** |
| **The Odds API** | Sportsbook player props | ~$30–59/mo for enough credits to snapshot a weekly slate. Props cover the next game only, so they calibrate current role rather than project the season. The obvious second anchor once there is a budget. |
| **MLB statsapi** | Baseball stats | Its own notice limits it to "individual, non-commercial, non-bulk use". Currently used; **should not ship commercially** without MLBAM authorisation. |
| **NHL / FPL** | Hockey and soccer | Undocumented and keyless. They work and they can vanish without notice. |

Two names collide in search results: **the-odds-api.com** and **theoddsapi.com** are
different companies with different pricing. Check which one any quote refers to.

## How much of a hot streak is real

Every rate in the projection is pulled toward a league baseline, and how hard depends on
the stat. These are stabilisation points — the sample at which a rate's signal matches its
noise — from Scott Tuccitto's split-half work on PFF charting data and Adam Harstad's
Regression Alert series at Footballguys. They are in `REGRESS` in
`src/lib/projectionEngine.ts`.

| Stat | Stabilises at | What that means in December |
|---|---|---|
| Catch rate (rec per route) | ~188 routes, ~110 targets | A full season is about half signal. |
| Yards per target | 1,027 routes, ~205 targets | Mostly still prior. |
| Receiving TD rate | 882 routes | Essentially prior. Touchdowns are the least stable thing a receiver does. |
| Yards per carry | **1,978 carries** | Not readable from a season, or from three. In practice: never. |
| Rushing TD rate | ~667 carries | Essentially prior. |
| Passing yards per attempt | 396 attempts | About half signal by week 14. |
| Passing TD rate | ~1,100 attempts | Mostly prior. |
| Interception rate | 1,681 attempts | Mostly prior. |

The spread here is the whole point. These differ by a factor of twenty, and the engine
previously regressed all of them between 50 and 300 — too loose by two to seven times,
uniformly. That is what let six hot games price a receiver like a season-long WR1.

**Role is different from efficiency.** How much work a player gets settles quickly; how
well he does with it barely settles at all. So the reality check that reconciles a
projection with actual scoring works **per opportunity**, never per game — otherwise it
fights genuine role changes, dragging a receiver who inherited his injured teammate's
targets back toward his old job.

### What is deliberately *not* set from this research

Target share and carry share have **no credible published stabilisation point**. The
"4–6 games" figure that circulates comes from sites with no stated method. The usual
advice is to borrow the target-rate figure of about seven games as a proxy — and tested
against the live board, that proxy dropped Puka Nacua, a consensus top-three receiver, to
39th, because shrinking an alpha's 30%+ share toward a league-average WR1's 22% is simply
wrong.

A milder 2.5 was tried and also reverted, for a more interesting reason: shrinkage is only
as good as the prior it shrinks toward, and **the depth chart is wrong often enough to
matter**. On the current data, seven of thirty-two teams list someone other than their own
lead rusher at depth 1 — the Rams have Blake Corum first while Kyren Williams carries the
ball; the Giants list Devin Singletary over Cam Skattebo's 143 attempts. Weighting that
prior more heavily projected Corum for more carries than he actually gets and cut Kenneth
Walker from RB5 to RB9.

So `PRIOR_GAMES` stays at 1.5. The fix worth making is not a bigger number but a better
prior: rank players within a team by observed usage and use *that* for the depth prior,
falling back to the published chart only for players with little history.

## Availability

Questionable and doubtful are measured, not guessed. Footballguys tracked 2,000+ final
injury reports across QB, RB, WR and TE from 2017 to 2024:

- **Questionable: 70.7% play.** Not a coin flip, whatever the word suggests.
- **Doubtful: 6.9% play.**

Figures from before 2016 do not apply: the league dropped the "probable" tag that year and
most of those players became questionable, which is why older studies put the rate at
55–65%.

A player who carries a tag and plays anyway still loses something — 4for4 puts it at
12–15% for running backs and receivers when questionable, against 8–10% across all tags.
That haircut is applied on top of the chance he does not play at all.

## What would actually close the gap

1. **A FantasyPros Commercial agreement.** Make ECR the market prior and blend toward it.
   Harstad's 2016 test of which blend best predicted rest-of-season output landed on 43%
   expert projections, 36% market, 21% in-season performance — the market mattered more
   than the hot streak.
2. **Sportsbook props as a second anchor**, snapshotted weekly and stored, since no free
   historical archive exists.
3. **Cap the model's deviation from consensus** — about a tier — unless there is a
   structural role change behind it.

Until (1) exists, the board is a model and a single market blended evenly, and it will
keep disagreeing with consensus on players whose recent usage the market does not believe.
That disagreement is sometimes the point. It is not always right.
