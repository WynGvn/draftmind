# Fantasy Scout — visual identity

## Concept

Fantasy Scout is not the game, it is the person watching the game with a clipboard. The
interface is built as a **scout's board**: a ruled, column-aligned sheet where ranks sit in
a left gutter, names in the body, and the number that decides the call in a right-hand
metric column. Chrome is deep ink navy and carries no sport or position hue at all, so every
saturated colour in the app is data: a position, an injury, a gain or a loss. The one thing
allowed to be loud is the numeral — set large, tight and tabular, because a stats app's
product is the number. The result should feel like a professional instrument that happens to
be about sport, rather than a team-coloured fan skin.

## Palette

Light theme throughout. Ink navy is chrome, never the page.

### Surfaces and text

| Token | Hex | Role |
|---|---|---|
| `bg` | `#F2F5F9` | page ground, cool paper |
| `card` | `#FFFFFF` | data surfaces |
| `cardAlt` | `#E9EEF6` | pressed rows, secondary buttons |
| `track` | `#DFE6F0` | segmented-control track |
| `border` | `#DBE2EE` | hairline rules and separators |
| `borderStrong` | `#C2CDDE` | rules that mark a real boundary |
| `text` | `#0E1626` | primary ink |
| `textSoft` | `#2C374A` | secondary body |
| `muted` | `#56627A` | labels, units, meta |

Contrast (WCAG 2.1, measured):

- `text` on `card` **18.1:1**, on `bg` **16.5:1**, on `cardAlt` **15.5:1** — AAA.
- `muted` on `card` **6.1:1**, on `bg` **5.6:1**, on `cardAlt` **5.3:1** — AA at 13px (the
  old `#667085` sat at 4.2:1 on `bg` and failed; this is why muted was darkened).
- `textSoft` on `card` **12.0:1** — AAA.

### Chrome

| Token | Hex | Role |
|---|---|---|
| `brand` | `#101A2E` | the board: headers, ink surfaces |
| `brandDeep` | `#0A111F` | the ground under the board |
| `brandLine` | `rgba(255,255,255,0.09)` | ruling on ink |
| `brandText` | `rgba(255,255,255,0.78)` | secondary text on ink |
| `accent` | `#17457A` | every interactive element on light |
| `accentDeep` | `#0F3159` | pressed primary |
| `accentDim` | `#C9D8EC` | border of a highlighted card |
| `accentWash` | `#E8EFF8` | fill behind an accent glyph |
| `gold` | `#D59C2F` | brass: one highlight, only on ink |

Contrast:

- white on `brand` **17.3:1**; `brandText` on `brand` **10.9:1** — AAA.
- `gold` on `brand` **7.1:1** — AA for 11px upward. Brass is **never** used on a light
  surface, where it would sit near 2:1.
- `accent` on `card` **9.7:1**, white on `accent` **9.7:1**, `accent` on `accentWash`
  **8.3:1** — AAA both directions, so the same accent serves link text and button fill.

### Data colours

One family, deliberately held inside a narrow 5.4–7.6:1 band on white, so a column of
badges reads as a set instead of a party.

| Token | Hex | On white |
|---|---|---|
| `good` | `#0F7A4B` | 5.4:1 |
| `warn` | `#9A5B00` | 5.4:1 |
| `danger` | `#C32B22` | 5.7:1 |
| `info` | `#1B5FB0` | 6.3:1 |

Position hues (set per league in `src/lib/sports.ts`) are drawn from the same band:
crimson `#C0392F` 5.4, grass `#0F7A4B` 5.4, pitch `#0E6E45` 6.3, cobalt `#1C5AA8` 6.8,
ochre `#9A5B00` 5.4, violet `#6B46C1` 6.4, teal `#146A86` 6.1, slate `#4A5568` 7.5,
clay `#AD4F1E` 5.4. Every one of them is legible as 11px text on white and on its own 8%
tint, which is the only way the badge uses it.

Sport hues, likewise rebalanced to one lightness so no sport shouts louder than another:
football `#0E6E45` 6.3, basketball `#AD4F1E` 5.4, soccer `#1C5AA8` 6.8, hockey `#146A86`
6.1, baseball `#8C3A2B` 7.6.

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
