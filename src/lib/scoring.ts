import type { LeagueSettings, ScoringPreset, Slot, StatLine } from './types.ts';

export const PRESET_LABELS: Record<ScoringPreset, string> = {
  ppr: 'PPR',
  half: 'Half-PPR',
  std: 'Standard',
};

const PRESET_FIELD: Record<ScoringPreset, string> = {
  ppr: 'pts_ppr',
  half: 'pts_half_ppr',
  std: 'pts_std',
};

export const STANDARD_SLOTS: Partial<Record<Slot, number>> = {
  QB: 1, RB: 2, WR: 2, TE: 1, FLEX: 1, K: 1, DEF: 1, BN: 6,
};

export const SUPERFLEX_SLOTS: Partial<Record<Slot, number>> = {
  QB: 1, RB: 2, WR: 2, TE: 1, FLEX: 2, SUPER_FLEX: 1, K: 1, DEF: 1, BN: 6,
};

export function defaultSettings(): LeagueSettings {
  return {
    name: '12-team PPR',
    leagueId: null,
    teams: 12,
    slots: { ...STANDARD_SLOTS },
    scoringPreset: 'ppr',
    customScoring: null,
  };
}

export function isSuperflex(s: LeagueSettings): boolean {
  return (s.slots.SUPER_FLEX ?? 0) > 0;
}

export function rosterSize(s: LeagueSettings): number {
  return Object.values(s.slots).reduce((a, b) => a + (b ?? 0), 0);
}

export function formatLabel(s: LeagueSettings): string {
  const base = s.customScoring ? `${PRESET_LABELS[s.scoringPreset]} (custom)` : PRESET_LABELS[s.scoringPreset];
  return `${s.teams}-team ${base}${isSuperflex(s) ? ' Superflex' : ''}`;
}

/** Picks the nearest preset from a Sleeper league's points-per-reception value. */
export function presetFromRec(rec: number | undefined): ScoringPreset {
  if (!rec) return 'std';
  if (rec >= 0.75) return 'ppr';
  return 'half';
}

/** Turns a Sleeper league's roster_positions array into slot counts. */
export function slotsFromRosterPositions(positions: string[]): Partial<Record<Slot, number>> {
  const known: Slot[] = ['QB', 'RB', 'WR', 'TE', 'K', 'DEF', 'FLEX', 'SUPER_FLEX', 'REC_FLEX', 'WRRB_FLEX', 'BN'];
  const slots: Partial<Record<Slot, number>> = {};
  for (const p of positions) {
    const slot = (known as string[]).includes(p) ? (p as Slot) : 'BN';
    slots[slot] = (slots[slot] ?? 0) + 1;
  }
  return slots;
}

/**
 * Fantasy points for a stat line. Uses the league's exact weights when it has them,
 * otherwise Sleeper's precomputed points for the preset.
 */
export function pointsFor(stats: StatLine | undefined, s: LeagueSettings): number {
  if (!stats) return 0;
  if (s.customScoring) {
    let total = 0;
    for (const [key, weight] of Object.entries(s.customScoring)) {
      const v = stats[key];
      if (typeof v === 'number' && typeof weight === 'number') total += v * weight;
    }
    if (total !== 0) return round1(total);
  }
  return round1(stats[PRESET_FIELD[s.scoringPreset]] ?? 0);
}

export function round1(n: number): number {
  return Math.round(n * 10) / 10;
}
