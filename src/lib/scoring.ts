import { DEFAULT_LEAGUE, leagueById, profileFor, scoreWith, type LeagueDef } from './sports.ts';
import type { LeagueSettings, Position, ScoringPreset, Slot, StatLine } from './types.ts';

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

/** A fresh setup for one of the leagues in sports.ts. */
export function settingsForLeague(leagueKey: string): LeagueSettings {
  const league = leagueById(leagueKey);
  const profile = league.profiles[0];
  const nfl = league.id === 'nfl';
  return {
    name: nfl ? `${league.teams}-team PPR` : `${league.teams}-team ${profile.label}`,
    leagueKey: league.id,
    leagueId: null,
    teams: league.teams,
    slots: { ...league.slots },
    scoringPreset: 'ppr',
    scoringProfileId: profile.id,
    customScoring: null,
  };
}

export function defaultSettings(): LeagueSettings {
  return settingsForLeague(DEFAULT_LEAGUE);
}

/** Fills in anything missing from settings saved by an older version. */
export function migrateSettings(saved: Partial<LeagueSettings> | null): LeagueSettings {
  if (!saved) return defaultSettings();
  const base = settingsForLeague(saved.leagueKey ?? DEFAULT_LEAGUE);
  return {
    ...base,
    ...saved,
    leagueKey: saved.leagueKey ?? DEFAULT_LEAGUE,
    slots: saved.slots && Object.keys(saved.slots).length ? saved.slots : base.slots,
    scoringProfileId: saved.scoringProfileId ?? base.scoringProfileId,
  };
}

export function leagueOf(s: LeagueSettings): LeagueDef {
  return leagueById(s.leagueKey);
}

export function isFootball(s: LeagueSettings): boolean {
  return leagueOf(s).sport === 'football';
}

/** True for the NFL, the one league with Sleeper's own projections, ADP and game logs. */
export function isNfl(s: LeagueSettings): boolean {
  return leagueOf(s).id === 'nfl';
}

export function isSuperflex(s: LeagueSettings): boolean {
  return (s.slots.SUPER_FLEX ?? 0) > 0;
}

export function rosterSize(s: LeagueSettings): number {
  return Object.values(s.slots).reduce<number>((total, count) => total + (count ?? 0), 0);
}

export function scoringLabel(s: LeagueSettings): string {
  if (isNfl(s)) {
    return s.customScoring ? `${PRESET_LABELS[s.scoringPreset]} (custom)` : PRESET_LABELS[s.scoringPreset];
  }
  const league = leagueOf(s);
  return isFootball(s) ? PRESET_LABELS[s.scoringPreset] : profileFor(league, s.scoringProfileId).label;
}

export function formatLabel(s: LeagueSettings): string {
  return `${s.teams}-team ${scoringLabel(s)}${isSuperflex(s) ? ' Superflex' : ''}`;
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
    const slot = known.includes(p) ? p : 'BN';
    slots[slot] = (slots[slot] ?? 0) + 1;
  }
  return slots;
}

/**
 * Fantasy points for a stat line.
 *
 * In the NFL this uses the league's exact weights when it has them and otherwise
 * Sleeper's precomputed points for the preset. In every other league it applies the
 * chosen scoring profile to the stats the data source published, which is why the
 * player's position is worth passing where it is known: a goal is worth more to a
 * defender than to a striker.
 */
export function pointsFor(stats: StatLine | undefined, s: LeagueSettings, pos?: Position): number {
  if (!stats) return 0;
  if (!isNfl(s)) return scoreWith(profileFor(leagueOf(s), s.scoringProfileId), stats, pos);
  if (s.customScoring) {
    let total = 0;
    for (const [key, weight] of Object.entries(s.customScoring)) {
      const v = stats[key];
      if (typeof v === 'number' && typeof weight === 'number') total += v * weight;
    }
    if (total !== 0) return round1(total);
  }
  const preset = stats[PRESET_FIELD[s.scoringPreset]];
  if (typeof preset === 'number') return round1(preset);
  // A stat line from somewhere other than Sleeper (a hosted file, another provider).
  return scoreWith(profileFor(leagueOf(s), s.scoringPreset), stats, pos);
}

export function round1(n: number): number {
  return Math.round(n * 10) / 10;
}
