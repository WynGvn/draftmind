/**
 * Every fantasy league Fantasy Scout covers, and the rules that make each one work:
 * which positions exist, what a starting lineup looks like, how points are scored, and
 * where the data comes from.
 *
 * Adding a league is a matter of adding one entry here. Nothing else in the app has a
 * league baked into it.
 *
 * No app or network dependencies, so this file runs in the app, on a server and in tests.
 */
import type { Slot, StatLine } from './types.ts';

export type SportId = 'football' | 'basketball' | 'hockey' | 'baseball' | 'soccer';

export interface SportDef {
  id: SportId;
  name: string;
  /** Ionicons name. */
  icon: string;
  color: string;
}

export const SPORTS: SportDef[] = [
  { id: 'football', name: 'Football', icon: 'american-football', color: '#0E6E45' },
  { id: 'basketball', name: 'Basketball', icon: 'basketball', color: '#AD4F1E' },
  { id: 'soccer', name: 'Soccer', icon: 'football', color: '#1C5AA8' },
  { id: 'hockey', name: 'Hockey', icon: 'snow', color: '#146A86' },
  { id: 'baseball', name: 'Baseball', icon: 'baseball', color: '#8C3A2B' },
];

/**
 * One scoring rule: how many fantasy points a stat is worth, and which of a data
 * provider's stat names carry it. `from` is tried in order, so season totals come
 * before per-game averages.
 */
export interface ScoreRule {
  key: string;
  label: string;
  /** Provider stat names (compared with letters and digits only, case-insensitive). */
  from: string[];
  points: number;
  /** Points for specific positions, when they differ (a goal is worth more to a keeper). */
  byPos?: Record<string, number>;
  /** Positions that score this rule at all; all positions when absent. */
  pos?: string[];
  /** The stat is divided by this first: 3 saves make a point. */
  per?: number;
}

export interface ScoringProfile {
  id: string;
  label: string;
  /** One line on the shape of the scoring, shown under the picker. */
  note: string;
  rules: ScoreRule[];
}

export interface LeagueDef {
  /** Stable key stored in the user's settings. */
  id: string;
  /** Short name for headers and chips. */
  name: string;
  /** Full name for the picker. */
  fullName: string;
  /** Country, confederation or level, shown under the name. */
  region: string;
  sport: SportId;
  /** ESPN sport and league path segments, e.g. ['soccer', 'eng.1']. */
  espn: [string, string];
  /** Sleeper's sport key, when Sleeper covers this league. */
  sleeper: 'nfl' | null;
  /** Games in a full season, used to turn per-game rates into season projections. */
  seasonGames: number;
  /** Positions a player can hold, in lineup order. */
  positions: string[];
  /** A starting lineup plus bench. */
  slots: Partial<Record<Slot, number>>;
  /** Default number of teams in a league. */
  teams: number;
  /** Starter slots each position can fill, most specific first. */
  eligible: Record<string, Slot[]>;
  /** Slots that take more than one position, filled after the specific ones. */
  flexSlots?: Slot[];
  /** Colour per position for badges. */
  posColors: Record<string, string>;
  /** Scoring options; the first is the default. */
  profiles: ScoringProfile[];
  /** Positions worth drafting only once the rest of the lineup is set (kickers, defenses). */
  late?: string[];
  /** Extra RSS feeds for this league, on top of ESPN's own league news. */
  feeds: { id: string; name: string; url: string; kind: 'news' | 'fantasy' }[];
}

// ---------- Scoring rule sets ----------

const FOOTBALL_RULES = (ppr: number): ScoreRule[] => [
  { key: 'passYd', label: 'Passing yards', from: ['passingYards', 'pass_yd'], points: 0.04 },
  { key: 'passTd', label: 'Passing TD', from: ['passingTouchdowns', 'pass_td'], points: 4 },
  { key: 'int', label: 'Interception thrown', from: ['interceptions', 'passingInterceptions', 'pass_int'], points: -2 },
  { key: 'rushYd', label: 'Rushing yards', from: ['rushingYards', 'rush_yd'], points: 0.1 },
  { key: 'rushTd', label: 'Rushing TD', from: ['rushingTouchdowns', 'rush_td'], points: 6 },
  { key: 'rec', label: 'Reception', from: ['receptions', 'rec'], points: ppr },
  { key: 'recYd', label: 'Receiving yards', from: ['receivingYards', 'rec_yd'], points: 0.1 },
  { key: 'recTd', label: 'Receiving TD', from: ['receivingTouchdowns', 'rec_td'], points: 6 },
  { key: 'fum', label: 'Fumble lost', from: ['fumblesLost', 'fum_lost'], points: -2 },
];

const BASKETBALL_RULES: ScoreRule[] = [
  { key: 'pts', label: 'Point', from: ['points', 'pts'], points: 1 },
  { key: 'reb', label: 'Rebound', from: ['rebounds', 'totalRebounds', 'reb'], points: 1.2 },
  { key: 'ast', label: 'Assist', from: ['assists', 'ast'], points: 1.5 },
  { key: 'stl', label: 'Steal', from: ['steals', 'stl'], points: 3 },
  { key: 'blk', label: 'Block', from: ['blocks', 'blk'], points: 3 },
  { key: 'fg3', label: 'Three made', from: ['threePointFieldGoalsMade', 'threePointersMade', 'fg3'], points: 0.5 },
  { key: 'to', label: 'Turnover', from: ['turnovers', 'to'], points: -1 },
];

const HOCKEY_RULES: ScoreRule[] = [
  { key: 'g', label: 'Goal', from: ['goals', 'g'], points: 3, pos: ['C', 'LW', 'RW', 'D', 'F'] },
  { key: 'a', label: 'Assist', from: ['assists', 'a'], points: 2, pos: ['C', 'LW', 'RW', 'D', 'F'] },
  { key: 'ppp', label: 'Power-play point', from: ['powerPlayPoints', 'powerPlayGoals'], points: 0.5 },
  { key: 'sog', label: 'Shot on goal', from: ['shotsOnGoal', 'shotsTotal', 'shots'], points: 0.4 },
  { key: 'hit', label: 'Hit', from: ['hits'], points: 0.2 },
  { key: 'blk', label: 'Blocked shot', from: ['blockedShots'], points: 0.4 },
  { key: 'plusMinus', label: 'Plus/minus', from: ['plusMinus'], points: 0.5 },
  { key: 'w', label: 'Goalie win', from: ['wins'], points: 4, pos: ['G'] },
  { key: 'sv', label: 'Save', from: ['saves'], points: 0.2, pos: ['G'] },
  { key: 'ga', label: 'Goal against', from: ['goalsAgainst'], points: -1, pos: ['G'] },
  { key: 'so', label: 'Shutout', from: ['shutouts'], points: 3, pos: ['G'] },
];

const BASEBALL_RULES: ScoreRule[] = [
  { key: 'h', label: 'Hit', from: ['hits'], points: 1, pos: ['C', '1B', '2B', '3B', 'SS', 'OF', 'LF', 'CF', 'RF', 'DH'] },
  { key: 'db', label: 'Double', from: ['doubles'], points: 1 },
  { key: 'tp', label: 'Triple', from: ['triples'], points: 2 },
  { key: 'hr', label: 'Home run', from: ['homeRuns'], points: 3 },
  { key: 'r', label: 'Run', from: ['runs'], points: 1 },
  { key: 'rbi', label: 'Run batted in', from: ['RBIs', 'runsBattedIn'], points: 1 },
  { key: 'sb', label: 'Stolen base', from: ['stolenBases'], points: 2 },
  { key: 'bb', label: 'Walk', from: ['walks'], points: 1, pos: ['C', '1B', '2B', '3B', 'SS', 'OF', 'LF', 'CF', 'RF', 'DH'] },
  { key: 'ip', label: 'Inning pitched', from: ['inningsPitched'], points: 1, pos: ['SP', 'RP', 'P'] },
  { key: 'k', label: 'Strikeout', from: ['strikeouts', 'pitcherStrikeouts'], points: 1, pos: ['SP', 'RP', 'P'] },
  { key: 'wins', label: 'Win', from: ['wins'], points: 5, pos: ['SP', 'RP', 'P'] },
  { key: 'sv', label: 'Save', from: ['saves'], points: 5, pos: ['SP', 'RP', 'P'] },
  { key: 'er', label: 'Earned run', from: ['earnedRuns'], points: -2, pos: ['SP', 'RP', 'P'] },
];

/** Fantasy Premier League style: goals are worth more to defenders, keepers get saves. */
const SOCCER_RULES: ScoreRule[] = [
  { key: 'app', label: 'Appearance', from: ['appearances', 'gamesPlayed'], points: 2 },
  { key: 'g', label: 'Goal', from: ['totalGoals', 'goals'], points: 5, byPos: { G: 6, D: 6, M: 5, F: 4 } },
  { key: 'a', label: 'Assist', from: ['goalAssists', 'assists'], points: 3 },
  { key: 'cs', label: 'Clean sheet', from: ['cleanSheet', 'shutouts', 'cleanSheets'], points: 0, byPos: { G: 4, D: 4, M: 1 } },
  { key: 'sv', label: 'Saves (per 3)', from: ['saves'], points: 1, per: 3, pos: ['G'] },
  { key: 'gc', label: 'Goals conceded (per 2)', from: ['goalsConceded'], points: -1, per: 2, pos: ['G', 'D'] },
  { key: 'ps', label: 'Penalty saved', from: ['penaltyKicksSaved'], points: 5, pos: ['G'] },
  { key: 'yc', label: 'Yellow card', from: ['yellowCards'], points: -1 },
  { key: 'rc', label: 'Red card', from: ['redCards'], points: -3 },
  { key: 'og', label: 'Own goal', from: ['ownGoals'], points: -2 },
  { key: 'sot', label: 'Shot on target', from: ['shotsOnTarget'], points: 0.2 },
];

const profile = (id: string, label: string, note: string, rules: ScoreRule[]): ScoringProfile => ({ id, label, note, rules });

const FOOTBALL_PROFILES: ScoringProfile[] = [
  profile('ppr', 'PPR', '1 point per reception.', FOOTBALL_RULES(1)),
  profile('half', 'Half-PPR', 'Half a point per reception.', FOOTBALL_RULES(0.5)),
  profile('std', 'Standard', 'No points for receptions.', FOOTBALL_RULES(0)),
];

const BASKETBALL_PROFILES = [
  profile('points', 'Points league', 'Points, rebounds, assists, steals, blocks, threes, minus turnovers.', BASKETBALL_RULES),
];
const HOCKEY_PROFILES = [
  profile('points', 'Points league', 'Goals, assists, shots, hits and blocks; goalies score wins and saves.', HOCKEY_RULES),
];
const BASEBALL_PROFILES = [
  profile('points', 'Points league', 'Hits, runs, RBIs and steals for batters; innings, strikeouts and wins for pitchers.', BASEBALL_RULES),
];
const SOCCER_PROFILES = [
  profile('fpl', 'Fantasy Premier League style', 'Appearances, goals by position, assists, clean sheets and cards.', SOCCER_RULES),
];

// ---------- Lineups ----------

const BASKETBALL_SLOTS: Partial<Record<Slot, number>> = { PG: 1, SG: 1, SF: 1, PF: 1, C: 1, G: 1, F: 1, UTIL: 2, BN: 3 };
const BASKETBALL_ELIGIBLE: Record<string, Slot[]> = {
  PG: ['PG', 'G', 'UTIL'],
  SG: ['SG', 'G', 'UTIL'],
  SF: ['SF', 'F', 'UTIL'],
  PF: ['PF', 'F', 'UTIL'],
  C: ['C', 'UTIL'],
  G: ['G', 'PG', 'SG', 'UTIL'],
  F: ['F', 'SF', 'PF', 'UTIL'],
};
const BASKETBALL_COLORS: Record<string, string> = { PG: '#1C5AA8', SG: '#146A86', SF: '#0F7A4B', PF: '#9A5B00', C: '#C0392F', G: '#1C5AA8', F: '#0F7A4B' };

const HOCKEY_SLOTS: Partial<Record<Slot, number>> = { C: 2, LW: 2, RW: 2, D: 4, G: 2, UTIL: 1, BN: 4 };
const HOCKEY_ELIGIBLE: Record<string, Slot[]> = {
  C: ['C', 'UTIL'],
  LW: ['LW', 'W', 'UTIL'],
  RW: ['RW', 'W', 'UTIL'],
  W: ['W', 'LW', 'RW', 'UTIL'],
  F: ['C', 'W', 'UTIL'],
  D: ['D', 'UTIL'],
  G: ['G'],
};
const HOCKEY_COLORS: Record<string, string> = { C: '#C0392F', LW: '#1C5AA8', RW: '#146A86', W: '#1C5AA8', F: '#0F7A4B', D: '#0E6E45', G: '#6B46C1' };

const BASEBALL_SLOTS: Partial<Record<Slot, number>> = { C: 1, '1B': 1, '2B': 1, '3B': 1, SS: 1, OF: 3, UTIL: 1, SP: 2, RP: 2, BN: 4 };
const BASEBALL_ELIGIBLE: Record<string, Slot[]> = {
  C: ['C', 'UTIL'],
  '1B': ['1B', 'UTIL'],
  '2B': ['2B', 'UTIL'],
  '3B': ['3B', 'UTIL'],
  SS: ['SS', 'UTIL'],
  OF: ['OF', 'UTIL'],
  DH: ['UTIL'],
  SP: ['SP', 'P'],
  RP: ['RP', 'P'],
  P: ['SP', 'RP', 'P'],
};
const BASEBALL_COLORS: Record<string, string> = {
  C: '#C0392F', '1B': '#9A5B00', '2B': '#0F7A4B', '3B': '#1C5AA8', SS: '#146A86', OF: '#6B46C1', DH: '#4A5568', SP: '#0E6E45', RP: '#AD4F1E', P: '#0E6E45',
};

const SOCCER_SLOTS: Partial<Record<Slot, number>> = { G: 1, D: 4, M: 4, F: 2, BN: 4 };
const SOCCER_ELIGIBLE: Record<string, Slot[]> = {
  G: ['G'],
  D: ['D', 'UTIL'],
  M: ['M', 'UTIL'],
  F: ['F', 'UTIL'],
};
const SOCCER_COLORS: Record<string, string> = { G: '#6B46C1', D: '#1C5AA8', M: '#0F7A4B', F: '#C0392F' };

const NFL_SLOTS: Partial<Record<Slot, number>> = { QB: 1, RB: 2, WR: 2, TE: 1, FLEX: 1, K: 1, DEF: 1, BN: 6 };
const NFL_ELIGIBLE: Record<string, Slot[]> = {
  QB: ['QB', 'SUPER_FLEX'],
  RB: ['RB', 'WRRB_FLEX', 'FLEX', 'SUPER_FLEX'],
  WR: ['WR', 'WRRB_FLEX', 'REC_FLEX', 'FLEX', 'SUPER_FLEX'],
  TE: ['TE', 'REC_FLEX', 'FLEX', 'SUPER_FLEX'],
  K: ['K'],
  DEF: ['DEF'],
};
const NFL_COLORS: Record<string, string> = { QB: '#C0392F', RB: '#0F7A4B', WR: '#1C5AA8', TE: '#9A5B00', K: '#6B46C1', DEF: '#4A5568' };

// ---------- Shared news feeds ----------

const SOCCER_FEEDS = [
  { id: 'espn-soccer', name: 'ESPN Soccer', url: 'https://www.espn.com/espn/rss/soccer/news', kind: 'news' as const },
  { id: 'bbc-football', name: 'BBC Football', url: 'https://feeds.bbci.co.uk/sport/football/rss.xml', kind: 'news' as const },
  { id: 'guardian-football', name: 'The Guardian', url: 'https://www.theguardian.com/football/rss', kind: 'news' as const },
];
const BASKETBALL_FEEDS = [
  { id: 'espn-nba', name: 'ESPN NBA', url: 'https://www.espn.com/espn/rss/nba/news', kind: 'news' as const },
  { id: 'rotoballer-nba', name: 'RotoBaller NBA', url: 'https://www.rotoballer.com/category/nba/feed', kind: 'fantasy' as const },
];
const HOCKEY_FEEDS = [
  { id: 'espn-nhl', name: 'ESPN NHL', url: 'https://www.espn.com/espn/rss/nhl/news', kind: 'news' as const },
  { id: 'rotoballer-nhl', name: 'RotoBaller NHL', url: 'https://www.rotoballer.com/category/nhl/feed', kind: 'fantasy' as const },
];
const BASEBALL_FEEDS = [
  { id: 'espn-mlb', name: 'ESPN MLB', url: 'https://www.espn.com/espn/rss/mlb/news', kind: 'news' as const },
  { id: 'rotoballer-mlb', name: 'RotoBaller MLB', url: 'https://www.rotoballer.com/category/mlb/feed', kind: 'fantasy' as const },
];

/** The soccer leagues, which differ only in their ESPN path, name and season length. */
function soccerLeague(id: string, name: string, fullName: string, region: string, espnId: string, seasonGames: number): LeagueDef {
  return {
    id,
    name,
    fullName,
    region,
    sport: 'soccer',
    espn: ['soccer', espnId],
    sleeper: null,
    seasonGames,
    positions: ['G', 'D', 'M', 'F'],
    slots: { ...SOCCER_SLOTS },
    teams: 10,
    eligible: SOCCER_ELIGIBLE,
    flexSlots: ['UTIL'],
    posColors: SOCCER_COLORS,
    profiles: SOCCER_PROFILES,
    feeds: SOCCER_FEEDS,
  };
}

export const LEAGUES: LeagueDef[] = [
  // ---- Football ----
  {
    id: 'nfl',
    name: 'NFL',
    fullName: 'NFL Fantasy Football',
    region: 'United States',
    sport: 'football',
    espn: ['football', 'nfl'],
    sleeper: 'nfl',
    seasonGames: 17,
    positions: ['QB', 'RB', 'WR', 'TE', 'K', 'DEF'],
    slots: { ...NFL_SLOTS },
    teams: 12,
    eligible: NFL_ELIGIBLE,
    flexSlots: ['FLEX', 'SUPER_FLEX', 'REC_FLEX', 'WRRB_FLEX'],
    posColors: NFL_COLORS,
    profiles: FOOTBALL_PROFILES,
    late: ['K', 'DEF'],
    feeds: [],
  },
  {
    id: 'ncaafb',
    name: 'College Football',
    fullName: 'College Football Fantasy',
    region: 'NCAA · FBS',
    sport: 'football',
    espn: ['football', 'college-football'],
    sleeper: null,
    seasonGames: 12,
    positions: ['QB', 'RB', 'WR', 'TE', 'K'],
    slots: { QB: 1, RB: 2, WR: 3, TE: 1, FLEX: 1, K: 1, BN: 5 },
    teams: 10,
    eligible: NFL_ELIGIBLE,
    flexSlots: ['FLEX', 'SUPER_FLEX', 'REC_FLEX', 'WRRB_FLEX'],
    posColors: NFL_COLORS,
    profiles: FOOTBALL_PROFILES,
    late: ['K'],
    feeds: [{ id: 'espn-cfb', name: 'ESPN College Football', url: 'https://www.espn.com/espn/rss/ncf/news', kind: 'news' }],
  },
  // ---- Basketball ----
  {
    id: 'nba',
    name: 'NBA',
    fullName: 'NBA Fantasy Basketball',
    region: 'United States',
    sport: 'basketball',
    espn: ['basketball', 'nba'],
    sleeper: null,
    seasonGames: 82,
    positions: ['PG', 'SG', 'SF', 'PF', 'C', 'G', 'F'],
    slots: { ...BASKETBALL_SLOTS },
    teams: 12,
    eligible: BASKETBALL_ELIGIBLE,
    flexSlots: ['G', 'F', 'UTIL'],
    posColors: BASKETBALL_COLORS,
    profiles: BASKETBALL_PROFILES,
    feeds: BASKETBALL_FEEDS,
  },
  {
    id: 'wnba',
    name: 'WNBA',
    fullName: 'WNBA Fantasy Basketball',
    region: 'United States',
    sport: 'basketball',
    espn: ['basketball', 'wnba'],
    sleeper: null,
    seasonGames: 44,
    positions: ['G', 'F', 'C'],
    slots: { G: 2, F: 2, C: 1, UTIL: 2, BN: 3 },
    teams: 10,
    eligible: BASKETBALL_ELIGIBLE,
    flexSlots: ['UTIL'],
    posColors: BASKETBALL_COLORS,
    profiles: BASKETBALL_PROFILES,
    feeds: [{ id: 'espn-wnba', name: 'ESPN WNBA', url: 'https://www.espn.com/espn/rss/wnba/news', kind: 'news' }],
  },
  {
    id: 'ncaamb',
    name: "College Basketball",
    fullName: "Men's College Basketball Fantasy",
    region: 'NCAA · Division I',
    sport: 'basketball',
    espn: ['basketball', 'mens-college-basketball'],
    sleeper: null,
    seasonGames: 31,
    positions: ['G', 'F', 'C'],
    slots: { G: 2, F: 2, C: 1, UTIL: 2, BN: 3 },
    teams: 10,
    eligible: BASKETBALL_ELIGIBLE,
    flexSlots: ['UTIL'],
    posColors: BASKETBALL_COLORS,
    profiles: BASKETBALL_PROFILES,
    feeds: [{ id: 'espn-ncb', name: 'ESPN College Basketball', url: 'https://www.espn.com/espn/rss/ncb/news', kind: 'news' }],
  },
  {
    id: 'ncaawb',
    name: "Women's College Basketball",
    fullName: "Women's College Basketball Fantasy",
    region: 'NCAA · Division I',
    sport: 'basketball',
    espn: ['basketball', 'womens-college-basketball'],
    sleeper: null,
    seasonGames: 31,
    positions: ['G', 'F', 'C'],
    slots: { G: 2, F: 2, C: 1, UTIL: 2, BN: 3 },
    teams: 10,
    eligible: BASKETBALL_ELIGIBLE,
    flexSlots: ['UTIL'],
    posColors: BASKETBALL_COLORS,
    profiles: BASKETBALL_PROFILES,
    feeds: [{ id: 'espn-ncw', name: 'ESPN Women’s College Basketball', url: 'https://www.espn.com/espn/rss/ncw/news', kind: 'news' }],
  },
  // ---- Soccer ----
  soccerLeague('epl', 'Premier League', 'Premier League Fantasy', 'England', 'eng.1', 38),
  soccerLeague('laliga', 'LaLiga', 'LaLiga Fantasy', 'Spain', 'esp.1', 38),
  soccerLeague('seriea', 'Serie A', 'Serie A Fantasy', 'Italy', 'ita.1', 38),
  soccerLeague('bundesliga', 'Bundesliga', 'Bundesliga Fantasy', 'Germany', 'ger.1', 34),
  soccerLeague('ligue1', 'Ligue 1', 'Ligue 1 Fantasy', 'France', 'fra.1', 34),
  soccerLeague('mls', 'MLS', 'MLS Fantasy', 'United States & Canada', 'usa.1', 34),
  soccerLeague('ucl', 'Champions League', 'UEFA Champions League Fantasy', 'Europe', 'uefa.champions', 12),
  soccerLeague('uel', 'Europa League', 'UEFA Europa League Fantasy', 'Europe', 'uefa.europa', 12),
  soccerLeague('eredivisie', 'Eredivisie', 'Eredivisie Fantasy', 'Netherlands', 'ned.1', 34),
  soccerLeague('primeira', 'Primeira Liga', 'Primeira Liga Fantasy', 'Portugal', 'por.1', 34),
  soccerLeague('ligamx', 'Liga MX', 'Liga MX Fantasy', 'Mexico', 'mex.1', 17),
  soccerLeague('championship', 'EFL Championship', 'EFL Championship Fantasy', 'England · Tier 2', 'eng.2', 46),
  soccerLeague('spl', 'Saudi Pro League', 'Saudi Pro League Fantasy', 'Saudi Arabia', 'ksa.1', 34),
  soccerLeague('nwsl', 'NWSL', 'NWSL Fantasy', 'United States', 'usa.nwsl', 26),
  soccerLeague('wsl', "Women's Super League", "Women's Super League Fantasy", 'England', 'eng.w.1', 22),
  // ---- Hockey ----
  {
    id: 'nhl',
    name: 'NHL',
    fullName: 'NHL Fantasy Hockey',
    region: 'United States & Canada',
    sport: 'hockey',
    espn: ['hockey', 'nhl'],
    sleeper: null,
    seasonGames: 82,
    positions: ['C', 'LW', 'RW', 'D', 'G'],
    slots: { ...HOCKEY_SLOTS },
    teams: 12,
    eligible: HOCKEY_ELIGIBLE,
    flexSlots: ['W', 'UTIL'],
    posColors: HOCKEY_COLORS,
    profiles: HOCKEY_PROFILES,
    feeds: HOCKEY_FEEDS,
  },
  // ---- Baseball ----
  {
    id: 'mlb',
    name: 'MLB',
    fullName: 'MLB Fantasy Baseball',
    region: 'United States & Canada',
    sport: 'baseball',
    espn: ['baseball', 'mlb'],
    sleeper: null,
    seasonGames: 162,
    positions: ['C', '1B', '2B', '3B', 'SS', 'OF', 'DH', 'SP', 'RP'],
    slots: { ...BASEBALL_SLOTS },
    teams: 12,
    eligible: BASEBALL_ELIGIBLE,
    flexSlots: ['UTIL', 'P'],
    posColors: BASEBALL_COLORS,
    profiles: BASEBALL_PROFILES,
    feeds: BASEBALL_FEEDS,
  },
];

export const DEFAULT_LEAGUE = 'nfl';

const BY_ID = new Map(LEAGUES.map((l) => [l.id, l]));

export function leagueById(id: string | null | undefined): LeagueDef {
  return (id && BY_ID.get(id)) || BY_ID.get(DEFAULT_LEAGUE)!;
}

export function sportById(id: SportId): SportDef {
  return SPORTS.find((s) => s.id === id) ?? SPORTS[0];
}

export function leaguesBySport(sport: SportId): LeagueDef[] {
  return LEAGUES.filter((l) => l.sport === sport);
}

export function profileFor(league: LeagueDef, id: string | null | undefined): ScoringProfile {
  return league.profiles.find((p) => p.id === id) ?? league.profiles[0];
}

const DEFAULT_FLEX: Slot[] = ['FLEX', 'SUPER_FLEX', 'REC_FLEX', 'WRRB_FLEX', 'UTIL'];

/**
 * Lineup slots in the order a lineup is filled: a position's own slot before any slot
 * several positions share, so a guard isn't put in the flex spot while the guard spot
 * sits empty.
 */
export function slotOrder(league: LeagueDef): Slot[] {
  const flexible = new Set(league.flexSlots ?? DEFAULT_FLEX);
  const all = Object.keys(league.slots).filter((s) => s !== 'BN') as Slot[];
  return [...all.filter((s) => !flexible.has(s)), ...all.filter((s) => flexible.has(s))];
}

/**
 * Starter slots a position can fill, with a sensible guess for positions a league
 * doesn't list. Slots the user's own lineup doesn't have are harmless: a lineup is
 * filled from the slots the settings name, not from this list.
 */
export function eligibleSlots(league: LeagueDef, pos: string): Slot[] {
  return league.eligible[pos] ?? [pos as Slot, 'UTIL', 'FLEX'];
}

// ---------- Stat helpers ----------

/** Letters and digits only, so `RBIs`, `rbis` and `rbi_s` all match. */
export function statKey(name: string): string {
  return name.toLowerCase().replace(/[^a-z0-9]/g, '');
}

/** First stat present out of a rule's `from` list, as a number. */
export function readStat(stats: StatLine, from: string[]): number {
  for (const name of from) {
    const v = stats[statKey(name)];
    if (typeof v === 'number' && Number.isFinite(v)) return v;
  }
  return 0;
}

const GAMES_FROM = ['gamesPlayed', 'appearances', 'gp', 'games'];

export function gamesPlayed(stats: StatLine | undefined): number {
  return stats ? readStat(stats, GAMES_FROM) : 0;
}

/** Fantasy points for a stat line under one scoring profile. */
export function scoreWith(p: ScoringProfile, stats: StatLine | undefined, pos?: string): number {
  if (!stats) return 0;
  let total = 0;
  for (const rule of p.rules) {
    if (rule.pos && pos && !rule.pos.includes(pos)) continue;
    const points = (pos && rule.byPos?.[pos]) ?? rule.points;
    if (!points) continue;
    const raw = readStat(stats, rule.from);
    if (!raw) continue;
    total += (rule.per ? raw / rule.per : raw) * points;
  }
  return Math.round(total * 10) / 10;
}
