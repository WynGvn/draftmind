export type Position = 'QB' | 'RB' | 'WR' | 'TE' | 'K' | 'DEF';
export const POSITIONS: Position[] = ['QB', 'RB', 'WR', 'TE', 'K', 'DEF'];

/** Lineup slots as Sleeper names them in a league's roster_positions. */
export type Slot = Position | 'FLEX' | 'SUPER_FLEX' | 'REC_FLEX' | 'WRRB_FLEX' | 'BN';

export type ScoringPreset = 'ppr' | 'half' | 'std';

export interface LeagueSettings {
  name: string;
  /** Sleeper league id when imported, otherwise null. */
  leagueId: string | null;
  teams: number;
  slots: Partial<Record<Slot, number>>;
  scoringPreset: ScoringPreset;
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
  /** Sleeper's overall search rank; lower is more relevant. */
  rank: number;
  depth: number | null;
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

/** Raw stat line keyed by Sleeper stat names (pass_yd, rec, pts_ppr, ...). */
export type StatLine = Record<string, number>;

export interface RankedPlayer extends Player {
  proj: number;
  /** Value over a replacement-level player at the same position. */
  vor: number;
  /** Average draft position in real drafts, when known. */
  adp?: number;
  adpStdev?: number;
}
