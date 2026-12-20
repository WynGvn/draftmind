/**
 * Who to pick up, given the team you already have.
 *
 * A list of the most-added players is not advice; it is a leaderboard. The same running
 * back is the right pickup for a manager whose backfield is thin and a waste of a claim
 * for one who is already deep there. So this works from the roster: what would actually
 * start if the week began now, who is the weakest man holding a starting place, and
 * which available player beats him by enough to be worth the claim.
 *
 * Who is actually free depends on how much the app knows. With a league connected it
 * knows exactly: every team's roster is in the league, so anyone on none of them is a
 * free agent, full stop. From a screenshot of one team it cannot know at all, and says
 * so rather than implying otherwise.
 */

export interface TargetPlayer {
  id: string;
  name: string;
  pos: string;
  team: string | null;
  /** Projected points for the rest of the season, per game. */
  projection: number;
  /** How many leagues added him in the last day, where that is known. */
  adds?: number;
  /** Cannot play: out, on IR, suspended, or otherwise unavailable this week. */
  out?: boolean;
}

export interface Target {
  player: TargetPlayer;
  /** Points a week this would add to the starting lineup. */
  gain: number;
  /** The man he would replace. */
  replaces: { id: string; name: string } | null;
  pos: string;
  adds: number;
}

/** How many of each position a lineup starts. FLEX is counted separately. */
export type Slots = Record<string, number>;

const FLEXIBLE = ['RB', 'WR', 'TE'];

/**
 * Positions you do not spend a waiver claim to upgrade.
 *
 * Everywhere else a projected gain is worth acting on. Here it is not, for a reason
 * that is about the position rather than about the size of the number: kickers and
 * defences are projected from such a thin, noisy signal that the difference between
 * the man you have and the man on the wire is inside the error bars. Ranking them by
 * projected gain produces a confident recommendation out of a coin flip, and anyone
 * who has played fantasy knows it — nobody burns a claim to move from one kicker to
 * a slightly better-projected kicker.
 *
 * They still appear when the slot is genuinely empty, or when the man in it cannot
 * play, because then it is not an upgrade, it is a lineup you cannot field. That
 * second case matters: the first version of this rule looked only at whether somebody
 * was rostered there, so a kicker on IR still counted as having a kicker and the app
 * went quiet exactly when it should have spoken up.
 */
const ONLY_IF_EMPTY = ['K', 'DEF', 'DST'];

/**
 * The weakest starter at each position, once the lineup is filled best-first.
 *
 * A flex place is filled by whoever is best left over, so the bar a waiver pickup has
 * to clear is not the worst player on the roster — it is the worst one currently
 * holding a place, which is usually a good deal higher.
 */
export function startingBar(roster: TargetPlayer[], slots: Slots): Map<string, TargetPlayer | null> {
  const byPos = new Map<string, TargetPlayer[]>();
  for (const p of roster) {
    const list = byPos.get(p.pos) ?? [];
    list.push(p);
    byPos.set(p.pos, list);
  }
  for (const list of byPos.values()) list.sort((a, b) => b.projection - a.projection);

  const starters = new Map<string, TargetPlayer[]>();
  const leftovers: TargetPlayer[] = [];
  for (const [pos, list] of byPos) {
    const take = slots[pos] ?? 0;
    starters.set(pos, list.slice(0, take));
    leftovers.push(...list.slice(take));
  }

  // The flex goes to the best of whoever is left.
  const flexCount = slots.FLEX ?? 0;
  if (flexCount > 0) {
    const eligible = leftovers.filter((p) => FLEXIBLE.includes(p.pos)).sort((a, b) => b.projection - a.projection);
    for (const p of eligible.slice(0, flexCount)) {
      const list = starters.get(p.pos) ?? [];
      list.push(p);
      starters.set(p.pos, list);
    }
  }

  const bar = new Map<string, TargetPlayer | null>();
  for (const pos of new Set([...Object.keys(slots), ...byPos.keys()])) {
    if (pos === 'FLEX') continue;
    const list = starters.get(pos) ?? [];
    bar.set(pos, list.length ? list[list.length - 1] : null);
  }
  return bar;
}

/**
 * Rank pickups by what they would add to the lineup.
 *
 * `minGain` keeps the list honest, and the floor is set by what the projections can
 * actually resolve rather than by what looks tidy. Weekly projection error runs to
 * several points on a single player, so a one-point difference between two candidates
 * carries no information at all — it was inside the error bars the whole time, and
 * ranking on it dresses noise up as advice. Two points is the conservative end of the
 * range analysts suggest acting on; note that nobody has published a per-position
 * error table, so this is a reasoned floor and not a measured one.
 */
export function waiverTargets(
  roster: TargetPlayer[],
  available: TargetPlayer[],
  slots: Slots,
  opts: { limit?: number; minGain?: number } = {},
): Target[] {
  const { limit = 8, minGain = 2 } = opts;
  const owned = new Set(roster.map((p) => p.id));
  const bar = startingBar(roster, slots);

  const out: Target[] = [];
  for (const p of available) {
    if (owned.has(p.id)) continue;
    if (!(slots[p.pos] || FLEXIBLE.includes(p.pos))) continue;
    const held = bar.get(p.pos) ?? null;
    // A man who cannot play is not holding the place. He scores nothing this week, so
    // the bar he sets is zero and the whole of a replacement's projection is the gain —
    // which is why a lower-projected kicker is still the right call when yours is on IR.
    const incumbent = held && held.out ? null : held;
    // Already have one of these, and he can play? Then there is nothing worth a claim.
    if (incumbent && ONLY_IF_EMPTY.includes(p.pos)) continue;
    // Nobody at that position yet: the whole projection is the gain.
    const gain = incumbent ? p.projection - incumbent.projection : p.projection;
    if (gain < minGain) continue;
    out.push({
      player: p,
      gain: Math.round(gain * 10) / 10,
      replaces: incumbent ? { id: incumbent.id, name: incumbent.name } : null,
      pos: p.pos,
      adds: p.adds ?? 0,
    });
  }

  // Best improvement first; where two are level, the one more people are adding, since
  // that is the one likelier to be gone tomorrow.
  out.sort((a, b) => b.gain - a.gain || b.adds - a.adds);
  return out.slice(0, limit);
}

/**
 * The players nobody in the league has.
 *
 * A connected league carries every team's roster, so this is not an estimate: subtract
 * the union of them from the player list and what remains is the free agent pool, the
 * same list the league's own waiver page would show. It makes the guesswork — "anyone
 * past teams times roster size is probably free" — unnecessary, and that guess was
 * wrong in both directions: it hid a droppable name somebody had just cut, and offered
 * a star who had been rostered since August.
 */
export function freeAgents<T extends { id: string }>(
  everyone: T[],
  teams: { playerIds: string[] }[],
): T[] {
  const taken = new Set<string>();
  for (const t of teams) for (const id of t.playerIds) taken.add(id);
  return everyone.filter((p) => !taken.has(p.id));
}
