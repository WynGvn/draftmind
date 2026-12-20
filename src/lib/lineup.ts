import type { Slots, TargetPlayer } from './waiverTargets';

/**
 * The lineup to start this week.
 *
 * Start/sit already existed here as a duel: add two players, find out which is better.
 * That answers the question a manager asks last. The one they ask first is "who do I
 * start", with a whole roster in front of them, and answering it by hand means running
 * the duel once per slot and holding the results in your head.
 *
 * So this takes the roster and fills the lineup. Dedicated slots first, best man at each
 * position, then the flex from whoever is left — which is optimal rather than merely
 * convenient, because every slot is scored on the same number, so there is no case where
 * demoting a better player to a flex place and promoting a worse one into his slot wins.
 *
 * Anyone who cannot play is not eligible for a starting place, however well he projects.
 * A projection is what a man scores if he plays, and the app has a designation saying he
 * will not.
 */

const FLEXIBLE = ['RB', 'WR', 'TE'];

export interface Seat {
  /** 'QB', 'RB', 'WR', 'TE', 'FLEX', 'K', 'DEF' — the slot, not the player's position. */
  slot: string;
  player: TargetPlayer | null;
}

export interface Lineup {
  starters: Seat[];
  /** Everyone not starting, best first. */
  bench: TargetPlayer[];
  /** Projected points of the starting lineup. */
  total: number;
  /** Slots nobody on the roster can fill. */
  empty: string[];
}

/** Slot order as every fantasy site lists it, so the lineup reads the way people expect. */
const ORDER = ['QB', 'RB', 'WR', 'TE', 'FLEX', 'K', 'DEF', 'DST'];

function sortSlots(slots: Slots): string[] {
  return Object.keys(slots)
    .filter((s) => slots[s] > 0)
    .sort((a, b) => {
      const ia = ORDER.indexOf(a);
      const ib = ORDER.indexOf(b);
      return (ia === -1 ? 99 : ia) - (ib === -1 ? 99 : ib);
    });
}

export function bestLineup(roster: TargetPlayer[], slots: Slots): Lineup {
  // A man who cannot play cannot hold a place, whatever he projects.
  const eligible = roster.filter((p) => !p.out).sort((a, b) => b.projection - a.projection);
  const used = new Set<string>();
  const starters: Seat[] = [];
  const empty: string[] = [];

  // Dedicated slots first. FLEX waits, because it should take what is genuinely spare
  // rather than claiming a man one of the fixed slots still needs.
  for (const slot of sortSlots(slots)) {
    if (slot === 'FLEX') continue;
    for (let i = 0; i < slots[slot]; i++) {
      const pick = eligible.find((p) => !used.has(p.id) && p.pos === slot);
      if (pick) used.add(pick.id);
      else empty.push(slot);
      starters.push({ slot, player: pick ?? null });
    }
  }

  for (let i = 0; i < (slots.FLEX ?? 0); i++) {
    const pick = eligible.find((p) => !used.has(p.id) && FLEXIBLE.includes(p.pos));
    if (pick) used.add(pick.id);
    else empty.push('FLEX');
    starters.push({ slot: 'FLEX', player: pick ?? null });
  }

  starters.sort((a, b) => {
    const ia = ORDER.indexOf(a.slot);
    const ib = ORDER.indexOf(b.slot);
    return (ia === -1 ? 99 : ia) - (ib === -1 ? 99 : ib);
  });

  const bench = roster
    .filter((p) => !used.has(p.id))
    .sort((a, b) => Number(a.out) - Number(b.out) || b.projection - a.projection);

  const total = starters.reduce((n, s) => n + (s.player?.projection ?? 0), 0);
  return { starters, bench, total, empty };
}

/**
 * The calls worth drawing attention to.
 *
 * A lineup card on its own tells you what to do but not what was close, and the close
 * ones are where a manager's own judgement belongs — he knows the back is on a snap
 * count and the app does not. So each starter is compared with the best man on the bench
 * who could take his place, and anything inside `margin` is flagged as a coin flip
 * rather than presented as a decision.
 */
export interface Call {
  slot: string;
  starter: TargetPlayer;
  over: TargetPlayer;
  margin: number;
}

export function closeCalls(lineup: Lineup, slots: Slots, margin = 2): Call[] {
  const out: Call[] = [];
  const benched = lineup.bench.filter((p) => !p.out);
  for (const seat of lineup.starters) {
    if (!seat.player) continue;
    const rival = benched.find((p) =>
      seat.slot === 'FLEX' ? FLEXIBLE.includes(p.pos) : p.pos === seat.slot,
    );
    if (!rival) continue;
    const gap = seat.player.projection - rival.projection;
    if (gap >= 0 && gap < margin) out.push({ slot: seat.slot, starter: seat.player, over: rival, margin: gap });
  }
  return out.sort((a, b) => a.margin - b.margin);
}
