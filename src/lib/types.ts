/**
 * Shapes shared across the app. Positions and lineup slots are plain strings because
 * every league has its own set; see src/lib/sports.ts for the league definitions that
 * say which positions exist, what they can start at and what they score.
 */

/** A position in the chosen league: 'WR' in the NFL, 'M' in the Premier League. */
export type Position = string;

/** A lineup slot: a position, a flex spot ('FLEX', 'UTIL', 'G'), or 'BN' for the bench. */
export type Slot = string;

/** NFL positions, kept for the Sleeper code paths that only apply to football. */
export const NFL_POSITIONS: Position[] = ['QB', 'RB', 'WR', 'TE', 'K', 'DEF'];

/** @deprecated Use the chosen league's `positions` instead. */
export const POSITIONS = NFL_POSITIONS;

export type ScoringPreset = 'ppr' | 'half' | 'std';

export interface LeagueSettings {
  name: string;
  /** Which fantasy league this is: a league id from src/lib/sports.ts. */
  leagueKey: string;
  /** Sleeper league id when imported, otherwise null. */
  leagueId: string | null;
  teams: number;
  slots: Partial<Record<Slot, number>>;
  /** NFL reception scoring. Other sports use `scoringProfileId`. */
  scoringPreset: ScoringPreset;
  /** Scoring profile id for leagues outside the NFL; null means the league's default. */
  scoringProfileId: string | null;
  /** A Sleeper league's exact scoring weights (stat key -> points), when imported. */
  customScoring: Record<string, number> | null;
}

export interface Player {
  id: string;
  name: string;
  pos: Position;
  team: string | null;
  age: number | null;
  exp: number | null;
  injury: string | null;
  injuryNotes: string | null;
  /** Relevance rank; lower is more relevant. */
  rank: number;
  depth: number | null;
  /** Photo URL, when the data source gives one. */
  photo?: string | null;
  /** A game-day status from the news that is newer than the official designation. */
  update?: {
    playing: boolean;
    text: string;
    source: string;
    url: string;
    at: number;
    listed: string;
  };
}

/** Raw stat line keyed by the data source's stat names (pass_yd, totalGoals, points, ...). */
export type StatLine = Record<string, number>;

export interface RankedPlayer extends Player {
  proj: number;
  /** Value over a replacement-level player at the same position. */
  vor: number;
  /** Average draft position in real drafts, when known. */
  adp?: number;
  adpStdev?: number;
}
