# One email to send

Free to ask, and worth asking. Send it from an address you will actually read. Silence is a no, not a yes.

There was a second letter here, to Kalshi, asking permission to show their prices. It is gone: the betting feature was removed rather than kept waiting on an answer, so there is nothing left to ask them for.

Everything between the dividers is the email. Copy it as it stands and fill in the square brackets. No line is wrapped, so it will reflow to whatever width your mail app uses.

---

## Sleeper — tips, and a possible paid tier

**To:** the address on https://docs.sleeper.com, which asks you to reach out directly about commercial use. If none is listed, support@sleeper.com, asking to be routed to whoever handles API licensing.

**Subject:** Non-commercial question about a small fantasy app using the Sleeper API

---

Hello,

I build Fantasy Scout, a fantasy sports app that uses your public API to let people load their Sleeper league and see their own roster, projections and draft board.

Your documentation says the API is free for non-commercial use and that commercial use should be discussed with you directly, so I am asking before anything changes rather than after.

Where it stands today: the app is free, with no advertising, no purchases and no affiliate links. It reads only public endpoints — the player list, leagues, rosters, drafts, and trending adds and drops — and never writes anything. The 14.6 MB player directory is not downloaded on every build; it is revalidated with If-None-Match against the ETag you serve, so the body only comes down when it has actually changed. Everything else stays far below your 1,000 calls a minute guidance. Sleeper is credited in the app as the source of this data.

I intend to keep the app free. Two questions, so that I am not guessing at where your line sits.

First: would you consider it still non-commercial if I accepted voluntary tips that unlock nothing — no paid tier, no gated features, nobody paying for access?

Second: if I ever did add a paid tier, what would you want in return? A licence fee, attribution, a cap on calls, something else?

If the answer to either is that you would rather I did not, I would like to know that too, and I will leave it exactly as it is. If the way I am handling the player directory is not how you would like it done, tell me and I will change it.

Happy to send anything that would help: the endpoints used, call volumes, or a build of the app.

Thank you for keeping the API open as long as you have. It is the reason this exists at all.

[Your name]
https://wyngvn.github.io/draftmind/
[Your email]

---

## What a yes changes

**Sleeper says tips are fine** → you can put a tip jar in without the licensing question hanging over it. This is the likeliest useful yes, and the cheapest to act on.

**Sleeper says yes to a paid tier** → the main obstacle is gone for the NFL side of the app, and `ENABLED` in `src/lib/membership.ts` moves one step closer. ESPN still needs replacing before you charge.

**They say no, or never reply** → nothing breaks. The app stays as it is now: free.
