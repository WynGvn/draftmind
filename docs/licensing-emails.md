# Two emails to send

Both ask for permission that is currently missing. Both are free to ask. Send them from
an address you will actually read, and expect silence from at least one — silence is a
no, not a yes.

Fill in anything in `[square brackets]` before sending.

---

## 1. Sleeper — commercial licence

**To:** the address on https://docs.sleeper.com (their docs say to reach out directly
about commercial use). If there is no address listed, `support@sleeper.com` and ask to
be routed to whoever handles API licensing.

**Subject:** Commercial licence enquiry — small fantasy app using the Sleeper API

> Hello,
>
> I build Fantasy Scout, a fantasy sports app that uses your public API to let people
> load their Sleeper league and see their own roster, projections and draft board.
>
> Your documentation says the API is free for non-commercial use and that commercial use
> should be discussed with you directly, so I am asking before anything changes rather
> than after.
>
> Where it stands today:
>
> - The app is free, with no advertising, no purchases and no affiliate links.
> - It reads only public endpoints — the player list, leagues, rosters, drafts, and
>   trending adds and drops. It never writes anything.
> - The 14.6 MB player directory is not downloaded on every build. It is revalidated
>   with `If-None-Match` against the ETag you serve, so the body only comes down when it
>   has actually changed; everything else stays far below your 1,000 calls a minute
>   guidance. If that is not how you would like it handled, tell me and I will change it.
> - Sleeper is credited in the app as the source of this data.
>
> I intend to keep the app free. Two questions, so that I am not guessing at where your
> line sits:
>
> 1. Would you consider it still non-commercial if I accepted voluntary tips that unlock
>    nothing — no paid tier, no gated features, nobody paying for access?
> 2. If I ever did add a paid tier, what would you want in return — a licence fee,
>    attribution, a cap on calls, something else?
>
> If the answer to either is that you would rather I did not, I would like to know that
> too, and I will leave it exactly as it is.
>
> Happy to send anything that would help: the endpoints used, call volumes, or a build
> of the app.
>
> Thank you for keeping the API open as long as you have — it is the reason this exists
> at all.
>
> [Your name]
> [Link to the app: https://wyngvn.github.io/draftmind/]
> [Your email]

---

## 2. Kalshi — written authorisation to show prices

**To:** `support@kalshi.com`, asking to be routed to whoever handles API and data
licensing. Their Developer Agreement (§3.1) is the clause to name.

**Subject:** Request for written authorisation to display Kalshi prices in a free app

> Hello,
>
> I build Fantasy Scout, a free fantasy sports app. Until this week it showed Kalshi
> prices on a page that explains how to read a betting line.
>
> Reading your Developer Agreement properly, §3.1 limits API use to facilitating a
> member's own trading and bars sharing collected data with third parties without your
> written authorisation, and the data terms of use are personal and non-commercial. My
> app fetched prices on a schedule and republished them to its users, which is the thing
> those clauses describe. **I have switched that off rather than carry on while I ask.**
>
> I would like to ask whether you would authorise it, on whatever terms suit you. What I
> would want to show:
>
> - Current prices on a small number of sports markets, attributed to Kalshi by name.
> - Refreshed roughly hourly, not streamed, and not stored as history.
> - Presented as information with an explanation of what the price means — the app takes
>   no bets, places no bets, links to no sportsbook and earns nothing from any bet.
>
> If there are conditions that would make this acceptable — attribution wording, a delay,
> a refresh limit, a link back to Kalshi, a licence — I would follow them. If the answer
> is no, that is a complete answer and the feature stays off.
>
> [Your name]
> [Link to the app: https://wyngvn.github.io/draftmind/]
> [Your email]

---

## What a yes changes

**Sleeper says tips are fine** → you can put a tip jar in without the licensing question
hanging over it. This is the likeliest useful yes, and the cheapest to act on.

**Sleeper says yes to a paid tier** → the main obstacle is gone for the NFL side of the
app, and `ENABLED` in `src/lib/membership.ts` moves one step closer. ESPN still needs
replacing before you charge.

**Kalshi says yes** → set `ODDS_SOURCE` in the workflow and the betting boards come back
exactly as they were, with whatever attribution they ask for.

**Either says no, or neither replies** → nothing breaks. The app stays as it is now:
free, with the board off.
