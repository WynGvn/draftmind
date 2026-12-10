/**
 * What moved since the last look.
 *
 * A projection that quietly changes is no use to anyone: the manager who needed to know
 * is the one who already set his lineup. This finds the handful of changes worth telling
 * somebody about, out of a thousand players whose numbers all wobble slightly every hour.
 *
 * The bar is deliberately high. A feed that reports everything is a feed nobody reads,
 * and the point is to be worth opening.
 */

export interface PlayerState {
  /** Projected PPR points for the current week. */
  pts: number;
  /** Injury or availability designation, if any. */
  status: string | null;
}

export type ChangeKind = 'rising' | 'falling' | 'ruled-out' | 'returning' | 'status';

export interface Change {
  id: string;
  kind: ChangeKind;
  /** Points before and after, for the ones that moved. */
  from: number;
  to: number;
  status?: string | null;
  /** When this was first noticed. */
  at: string;
}

/** Below this, a player's week is not worth a notification either way. */
const RELEVANT_POINTS = 6;
/** A move smaller than this is noise in a model that re-runs every hour. */
const MIN_POINTS = 2.5;
const MIN_SHARE = 0.22;

/**
 * Changes between two builds, for the same week.
 *
 * Comparing across a week boundary would report every player in the league, so the
 * caller resets the baseline instead when the week turns over.
 */
export function findChanges(
  before: Record<string, PlayerState>,
  after: Record<string, PlayerState>,
  now = new Date().toISOString(),
): Change[] {
  const out: Change[] = [];
  for (const [id, cur] of Object.entries(after)) {
    const prev = before[id];
    if (!prev) continue; // new to the pool: nothing to compare against yet

    // Availability first: it explains most big moves, and it is the thing to lead with.
    const was = prev.status ?? null;
    const is = cur.status ?? null;
    if (was !== is) {
      const out_ = /out|ir|suspend|doubtful/i;
      if (is && out_.test(is) && !(was && out_.test(was))) {
        out.push({ id, kind: 'ruled-out', from: prev.pts, to: cur.pts, status: is, at: now });
        continue;
      }
      if (was && out_.test(was) && (!is || !out_.test(is))) {
        out.push({ id, kind: 'returning', from: prev.pts, to: cur.pts, status: is, at: now });
        continue;
      }
      if (Math.max(prev.pts, cur.pts) >= RELEVANT_POINTS) {
        out.push({ id, kind: 'status', from: prev.pts, to: cur.pts, status: is, at: now });
        continue;
      }
    }

    if (Math.max(prev.pts, cur.pts) < RELEVANT_POINTS) continue;
    const delta = cur.pts - prev.pts;
    const share = prev.pts > 0 ? Math.abs(delta) / prev.pts : 1;
    if (Math.abs(delta) < MIN_POINTS || share < MIN_SHARE) continue;
    out.push({ id, kind: delta > 0 ? 'rising' : 'falling', from: prev.pts, to: cur.pts, at: now });
  }

  // Biggest movers first; a ruling-out outranks a drifting number.
  const rank: Record<ChangeKind, number> = { 'ruled-out': 0, returning: 1, status: 2, rising: 3, falling: 3 };
  return out.sort((a, b) => rank[a.kind] - rank[b.kind] || Math.abs(b.to - b.from) - Math.abs(a.to - a.from));
}

/** The sentence shown in the feed. */
export function describe(c: Change, name: string): string {
  const move = Math.abs(c.to - c.from).toFixed(1);
  switch (c.kind) {
    case 'ruled-out':
      return `${name} is ${(c.status ?? 'out').toLowerCase()} — ${c.from.toFixed(1)} projected points come off the board.`;
    case 'returning':
      return `${name} is back in the projection at ${c.to.toFixed(1)} points.`;
    case 'status':
      return `${name} is now listed ${(c.status ?? 'available').toLowerCase()}, projected ${c.to.toFixed(1)}.`;
    case 'rising':
      return `${name} is up ${move} to ${c.to.toFixed(1)} projected points.`;
    case 'falling':
      return `${name} is down ${move} to ${c.to.toFixed(1)} projected points.`;
  }
}
