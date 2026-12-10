import type { SportId } from '../sports.ts';

/** A player in any sport other than the NFL, as the data builder publishes it. */
export interface SPlayer {
  id: string;
  name: string;
  team: string | null;
  /** Main fantasy position. */
  pos: string;
  /** Every position the player can fill (NBA guards can be PG and SG). */
  positions: string[];
  /** Injury designation as the league or team lists it: Out, Questionable, Day-To-Day… */
  status: string | null;
  /** What the injury is, when known. */
  injury: string | null;
  photo: string | null;
  /** Where the face is in `photo`, measured by the build: [x, y, side, width, height]. */
  focus?: readonly number[] | null;
  age: number | null;
  /** Games (or matches) played this season. */
  gp: number;
  /** Season stats per game. */
  perGame: Record<string, number>;
  /** Season totals for the headline stats. */
  totals: Record<string, number>;
  /** Fantasy points per game this season. */
  fppg: number;
  /** Fantasy points per game over the last two weeks, when known. */
  recent: number | null;
  /** Our projection per game, after blending, regression and availability. */
  projPerGame: number;
  /** This week: games on the schedule, opponents and projected points. */
  week: { games: number; opp: string[]; proj: number };
  /** Projected points for the rest of the season (or next season in the offseason). */
  ros: number;
  /** Chance to play this week, 0–1. */
  availability: number;
  /** Overall rank by rest-of-season projection. */
  rank: number;
  /** Rank within the main position. */
  posRank: number;
  /** Platform signals when available: Sleeper adds in the last day, FPL ownership. */
  adds?: number;
  drops?: number;
  owned?: number;
  /** One line explaining the projection. */
  note?: string;
}

export interface SNews {
  id: string;
  source: string;
  title: string;
  summary: string;
  url: string;
  at: number;
  playerIds: string[];
}

export interface SportData {
  sport: SportId;
  generatedAt: string;
  season: string;
  /** "in season", "offseason" or "preseason", and the week or round label. */
  phase: 'in season' | 'offseason' | 'preseason';
  periodLabel: string;
  /** Games each team has left this season (estimated). */
  gamesLeft: number;
  players: SPlayer[];
  news: SNews[];
  sources: { name: string; ok: boolean; items?: number }[];
}
