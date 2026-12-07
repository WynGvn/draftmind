# Fantasy Scout — visual identity

## Concept

Fantasy Scout is not the game, it is the person watching the game with a clipboard. The
interface is built as a **scout's board**: a ruled, column-aligned sheet where ranks sit in
a left gutter, names in the body, and the number that decides the call in a right-hand
metric column. The page is deep midnight navy and carries no sport or position hue at all, so every
saturated colour in the app is data: a position, an injury, a gain or a loss. The one thing
allowed to be loud is the numeral — set large, tight and tabular, because a stats app's
product is the number. The result should feel like a professional instrument that happens to
be about sport, rather than a team-coloured fan skin.

## Palette

Dark throughout. The mark — a crowned magnifier, silver on navy — sets it: midnight navy
is the page, emerald is the one interactive colour, and championship gold is the crown and
nothing else.

### Surfaces and text

| Token | Hex | Role |
|---|---|---|
| `bg` | `#0B131E` | page ground, deep midnight navy |
| `card` | `#15202E` | data surfaces, elevated slate blue |
| `cardAlt` | `#1C2938` | pressed rows, secondary buttons |
| `track` | `#101B27` | segmented-control track |
| `border` | `#24334A` | hairline rules and separators |
| `text` | `#F8FAFC` | primary, crisp off-white |
| `textSoft` | `#CBD5E1` | secondary body |
| `muted` | `#94A3B8` | labels, units, meta, cool pewter |

Contrast (WCAG 2.1, measured):

- `text` on `bg` **17.8:1**, on `card` **15.7:1** — AAA.
- `muted` on `bg` **7.3:1**, on `card` **6.4:1** — AAA at 13px.

`card` sits only **1.13:1** against `bg`, which is deliberate — the elevation is nearly
invisible on its own — so every card carries a `border` as well. On a dark page a surface
is defined by its edge, not by its fill, and shadows were raised from 6% to 28% opacity
for the same reason: a shadow tuned for white paper does nothing over near-black.

### Chrome

| Token | Hex | Role |
|---|---|---|
| `brand` | `#101B29` | the board: headers, featured surfaces |
| `brandDeep` | `#070D16` | the ground under the board |
| `brandLine` | `rgba(255,255,255,0.09)` | ruling on the board |
| `brandText` | `rgba(248,250,252,0.74)` | secondary text on the board |
| `accent` | `#10B981` | emerald turf: every interactive element |
| `accentDeep` | `#0E9E6E` | pressed primary |
| `accentWash` | `#10B9811F` | fill behind an accent glyph |
| `onAccent` | `#06211A` | text and glyphs drawn on the accent |
| `gold` | `#F59E0B` | championship gold: one highlight, never a surface |

Contrast:

- `accent` on `bg` **7.4:1**, on `card` **6.5:1** — AAA for large text, AA throughout.
- `onAccent` on `accent` **7.3:1**. This is the one that catches people out: white on
  emerald is **2.4:1** and fails outright, so every button label, active chip and spinner
  drawn on the accent uses the deep ink instead. A green button with white text would have
  looked normal and been unreadable in sunlight.
- `gold` on `bg` **8.7:1**, on `card` **7.7:1** — the strongest colour in the set, which is
  why it is rationed to the crown and a single highlight rather than spent on surfaces.

Two of the three greens offered for the brand were rejected on measurement: field green
`#16A34A` reads 5.7:1 on the page and stadium pine `#15803D` only **3.7:1**, which fails
AA for body text on a card. Emerald was both the brightest and the one already in the mark's
family, so it stayed.

### Data colours

One family, lifted for the dark page and held inside a narrow band above 5:1 on a card, so a column of
badges reads as a set instead of a party.

| Token | Hex | On card |
|---|---|---|
| `good` | `#10A463` | 5.1:1 |
| `warn` | `#D17B00` | 5.1:1 |
| `danger` | `#E7665E` | 5.1:1 |
| `info` | `#4790E7` | 5.0:1 |

Position hues keep their hues from the light build and were re-lightened against the dark
card until each cleared 5:1, rather than being re-picked: crimson `#DD6C64`, grass
`#10A463`, pitch `#11A364`, cobalt `#4D91E6`, ochre `#D17B00`, violet `#9B81D7`, teal
`#199BC5`, slate `#818FA7`, clay `#E06D31`. Every one is legible as 11px text on a card and
on its own tint — raised from 8% to 15%, because an 8% tint that read as a soft wash on
white is invisible on navy.

Sport hues are the leagues' own marks, lifted the same way. Several are near-black at source
(the NFL's `#013369`, Ligue 1's `#091C3E`) and would have disappeared entirely on the page,
so each was raised in place, keeping its hue: `#1284FF`, `#4784F1` and so on.

## Type

System fonts only (SF on iOS, Roboto on Android). Hierarchy comes from size, weight and
tracking. Negative tracking at display sizes gives the compact, engineered feel; the
numerals are the display face of this product.

| Role | Size / weight / tracking | Use |
|---|---|---|
| display | 26 / 800 / −0.7 | wordmark, the chosen league |
| h1 | 21 / 800 / −0.4 | screen title |
| h2 | 17 / 700 / −0.2 | section and card title |
| body | 15 / 400–600 | names, sentences |
| bodyStrong | 15 / 700 / −0.1 | a row's subject |
| label | 13 / 400, lh 18 | meta, notes, units in prose |
| micro | 11 / 700 / +0.2 | badges, unit under a metric |
| metric | 20 / 800 / −0.5, tabular | the number in the right column |
| metricSm | 15 / 700, tabular | the number inside a dense row |

Rules: no all-caps styling is applied to anything (position abbreviations are uppercase
because the data is); numerals in any column carry `fontVariant: ['tabular-nums']` so
digits line up down a list; body lines stay under ~70 characters.

## Spacing

4-based, with 6 kept for dense rows: `2, 4, 6, 8, 12, 16, 20, 24, 32`. Exported as
`space = { xxs 4, xs 6, sm 8, md 12, lg 16, xl 20, xxl 24, huge 32 }`. The gutter is 16 on
the two screens that set the tone (the league picker and Home) and stays at the existing 14
on the dense screens, whose rows keep 14 horizontal and 11 vertical padding unchanged —
Players, Draft and News must stay as dense as they are, so none of this pass spends their
space on air.

## Radii

By role, not one value everywhere — this is the main thing that keeps the app off the
identical-rounded-card look.

| Token | px | Applies to |
|---|---|---|
| `xs` | 5 | badges, tags, ticks |
| `sm` | 8 | small tiles, glyph plates |
| `md` | 11 | buttons, inputs, segmented thumb |
| `lg` | 14 | cards and board surfaces |
| `xl` | 20 | the one featured surface that overlaps the header |
| `pill` | 999 | chips and header pills |

## Elevation

Three levels, and at most one lifted surface per screen.

- **flat** — every data surface: 1px `border` hairline, no shadow. Lists, cards, boards.
- **low** — `shadowColor #101A2E`, opacity 0.06, radius 6, offset (0,2), `elevation 2`.
  Only the segmented thumb and the quick-link board.
- **lift** — opacity 0.13, radius 16, offset (0,8), `elevation 6`. Reserved for the Home
  edge card, which overlaps the ink header and is the one element meant to float.

Shadows are tinted with the ink, never neutral grey, so the lift reads as light falling on
the board rather than a generic drop shadow.

## The ledger rule

One structural motif, repeated everywhere instead of decoration: a full-bleed hairline with
a short, thicker lead segment at its left end. On ink it is white at 9%; on paper it is
`border` with an `accent` or sport-coloured lead. It appears under the wordmark, above each
section, and as the vertical column rule to the right of a rank number in a list. It is a
boundary marker that happens to look like the ruling on a scouting sheet, so it earns its
place by separating things rather than by filling space. The football yard-line header
texture was removed with it: yard lines are a football costume, and four of the five sports
were being dressed in it.

## How colour stays disciplined

A hue budget, enforced by where a colour is allowed to appear:

1. **Chrome has no categorical hue.** Headers, tab bar, buttons, links, active chips and
   the search field are ink, accent navy or neutral in every league. Active versus inactive
   is a value difference, not a hue swap.
2. **Position colour only appears in marks.** A position hue may fill nothing larger than a
   badge (about 40×20) or a headshot ring, and it is always carried as text plus an 8% tint
   plus a 35% hairline — never as a solid block.
3. **Sport colour appears in three places, and all three are the same object.** The sport
   plate: a small solid square with a white glyph, on the league picker's section heads, in
   the Home header, and on the league card in League settings. Nothing else in the app is
   tinted by sport, and the plate is drawn identically in all three.
4. **Semantic colour is earned.** `good`, `warn`, `danger`, `info` attach to a fact — a
   gain, an injury, a projection — and are used on a glyph and its label, not on a surface.
5. Four quick links used to be four saturated tiles; they are now one ruled board with
   accent glyphs. That single change removes most of the former rainbow.

## Five sports, one product

The product identity lives in the grammar, not the palette: the same ink board, the same
accent, the same ruled rows, the same left rank gutter and right metric column, whichever
league is loaded. A league changes the *content* of the colour map and the words in the
rows; it never changes the chrome, the type scale, the radii or the layout. Switching from
the NFL to the Bundesliga should feel like turning a page in the same notebook, which is
also why the header's identity device is a ledger rule rather than a pitch, a court or a
rink.
