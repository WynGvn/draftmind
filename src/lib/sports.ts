/**
 * Every sport Fantasy Scout covers. Football (NFL) runs on its own deep model; every
 * other sport shares one engine driven by this config: positions, lineup slots and
 * fantasy scoring.
 */

export type SportId = 'nfl' | 'cfb' | 'nba' | 'wnba' | 'nhl' | 'mlb' | 'epl' | 'laliga' | 'seriea' | 'bundesliga' | 'ligue1' | 'mls';
export type SportGroup = 'Football' | 'Basketball' | 'Hockey' | 'Baseball' | 'Soccer';

export interface LineupSlot {
  /** Label shown in lineups, e.g. "G" or "UTIL". */
  slot: string;
  /** Positions that can fill it. */
  eligible: string[];
  count: number;
}

export interface ScoringRule {
  stat: string;
  label: string;
  points: number;
  /** Only for these positions (soccer goals are worth more for defenders). */
  positions?: string[];
}

export interface SportConfig {
  id: SportId;
  name: string;
  short: string;
  group: SportGroup;
  /** Icon from MaterialCommunityIcons. */
  icon: string;
  color: string;
  positions: string[];
  slots: LineupSlot[];
  bench: number;
  teams: number;
  scoring: ScoringRule[];
  /** What "a game" is called in copy, and how the week is described. */
  periodLabel: string;
  /** The stats shown on player pages, in order: [key, label]. */
  statColumns: [string, string][];
  /** Stats shown for a second kind of player (goalies, pitchers). */
  altPositions?: string[];
  altStatColumns?: [string, string][];
  /**
   * Where to crop a photo that does not match the square it sits in.
   *
   * The default centres it, which suits the standardised head-and-shoulders portraits
   * most leagues publish. Soccer photos come from wherever one exists — a league studio
   * portrait, a Wikipedia infobox, a touchline photograph — so they arrive in every
   * shape, and the one thing they have in common is that the face is in the upper half.
   * Centring a tall photo takes the crop off the top, which is the only part that has to
   * survive. 'head' measures the image and spends most of the crop on the bottom.
   */
  photoAlign?: 'head' | 'center';
  /**
   * Whether to measure where the face is, rather than assume it is near the top.
   *
   * The detector looks for skin. That works where faces are bare and fails completely
   * where they are not: in American football the face is behind a facemask, and the
   * largest skin-coloured things in frame are forearms, hands and other players. Asked
   * to measure college photos it reported a face in 112 of 114 and put the window on a
   * jersey, a shoulder, a chest. The plain assumption — upright player, head near the
   * top — was right on all eight photos it was wrong on.
   */
  detectFaces?: boolean;
}

const SOCCER_SCORING: ScoringRule[] = [
  { stat: 'app', label: 'Appearance', points: 1 },
  { stat: 'min60', label: '60+ minutes', points: 1 },
  { stat: 'goals', label: 'Goal (forward)', points: 4, positions: ['FWD'] },
  { stat: 'goals', label: 'Goal (midfielder)', points: 5, positions: ['MID'] },
  { stat: 'goals', label: 'Goal (defender or keeper)', points: 6, positions: ['DEF', 'GK'] },
  { stat: 'assists', label: 'Assist', points: 3 },
  { stat: 'cleanSheets', label: 'Clean sheet (defender or keeper)', points: 4, positions: ['DEF', 'GK'] },
  { stat: 'cleanSheets', label: 'Clean sheet (midfielder)', points: 1, positions: ['MID'] },
  { stat: 'saves3', label: 'Every 3 saves', points: 1, positions: ['GK'] },
  { stat: 'yellow', label: 'Yellow card', points: -1 },
  { stat: 'red', label: 'Red card', points: -3 },
];

const SOCCER_BASE = {
  group: 'Soccer' as const,
  icon: 'soccer',
  // Soccer photos come from wherever one exists and arrive in every shape; the face is
  // the one thing reliably in the upper half, so the crop comes off the bottom.
  photoAlign: 'head' as const,
  positions: ['GK', 'DEF', 'MID', 'FWD'],
  slots: [
    { slot: 'GK', eligible: ['GK'], count: 1 },
    { slot: 'DEF', eligible: ['DEF'], count: 3 },
    { slot: 'MID', eligible: ['MID'], count: 4 },
    { slot: 'FWD', eligible: ['FWD'], count: 2 },
    { slot: 'FLEX', eligible: ['DEF', 'MID', 'FWD'], count: 1 },
  ],
  bench: 4,
  teams: 10,
  scoring: SOCCER_SCORING,
  periodLabel: 'match',
  statColumns: [
    ['app', 'Apps'],
    ['min', 'Min'],
    ['goals', 'G'],
    ['assists', 'A'],
    ['shots', 'Shots'],
    ['cleanSheets', 'CS'],
    ['yellow', 'YC'],
  ] as [string, string][],
  altPositions: ['GK'],
  altStatColumns: [
    ['app', 'Apps'],
    ['min', 'Min'],
    ['saves', 'Saves'],
    ['cleanSheets', 'CS'],
    ['goalsConceded', 'GA'],
  ] as [string, string][],
};

const BASKETBALL_SCORING: ScoringRule[] = [
  { stat: 'pts', label: 'Point', points: 1 },
  { stat: 'reb', label: 'Rebound', points: 1.2 },
  { stat: 'ast', label: 'Assist', points: 1.5 },
  { stat: 'stl', label: 'Steal', points: 3 },
  { stat: 'blk', label: 'Block', points: 3 },
  { stat: 'to', label: 'Turnover', points: -1 },
];
const BASKETBALL_COLUMNS: [string, string][] = [
  ['pts', 'PTS'],
  ['reb', 'REB'],
  ['ast', 'AST'],
  ['stl', 'STL'],
  ['blk', 'BLK'],
  ['tpm', '3PM'],
  ['to', 'TO'],
  ['min', 'MIN'],
];

export const SPORTS: Record<SportId, SportConfig> = {
  nfl: {
    id: 'nfl', name: 'NFL', short: 'NFL', group: 'Football', icon: 'football', color: '#1284FF',
    positions: ['QB', 'RB', 'WR', 'TE', 'K', 'DEF'], slots: [], bench: 6, teams: 12, scoring: [], periodLabel: 'game', statColumns: [],
  },
  cfb: {
    // College photos come from Wikipedia rather than a headshot service, so they arrive
    // as whatever picture exists: a sideline shot, a scrum, a posed portrait. Framing on
    // the head rather than the middle is what makes those usable at thumbnail size.
    photoAlign: 'head' as const,
    // But not by looking for a face: see detectFaces. Helmets defeat it.
    detectFaces: false,
    id: 'cfb', name: 'College Football', short: 'CFB', group: 'Football', icon: 'football-helmet', color: '#E64F7E',
    positions: ['QB', 'RB', 'WR', 'TE'],
    slots: [
      { slot: 'QB', eligible: ['QB'], count: 1 },
      { slot: 'RB', eligible: ['RB'], count: 2 },
      { slot: 'WR', eligible: ['WR'], count: 3 },
      { slot: 'TE', eligible: ['TE'], count: 1 },
      { slot: 'FLEX', eligible: ['RB', 'WR', 'TE'], count: 1 },
    ],
    bench: 6, teams: 12,
    scoring: [
      { stat: 'passYd', label: 'Passing yard', points: 0.04 },
      { stat: 'passTd', label: 'Passing TD', points: 4 },
      { stat: 'int', label: 'Interception thrown', points: -2 },
      { stat: 'rushYd', label: 'Rushing yard', points: 0.1 },
      { stat: 'rushTd', label: 'Rushing TD', points: 6 },
      { stat: 'rec', label: 'Reception (PPR)', points: 1 },
      { stat: 'recYd', label: 'Receiving yard', points: 0.1 },
      { stat: 'recTd', label: 'Receiving TD', points: 6 },
      { stat: 'fumLost', label: 'Fumble lost', points: -2 },
    ],
    periodLabel: 'game',
    statColumns: [
      ['gp', 'GP'],
      ['passYd', 'Pass Yd'],
      ['passTd', 'Pass TD'],
      ['int', 'INT'],
      ['rushYd', 'Rush Yd'],
      ['rushTd', 'Rush TD'],
      ['rec', 'Rec'],
      ['recYd', 'Rec Yd'],
      ['recTd', 'Rec TD'],
    ],
  },
  nba: {
    id: 'nba', name: 'NBA', short: 'NBA', group: 'Basketball', icon: 'basketball', color: '#EC5121',
    positions: ['PG', 'SG', 'SF', 'PF', 'C'],
    slots: [
      { slot: 'PG', eligible: ['PG'], count: 1 },
      { slot: 'SG', eligible: ['SG'], count: 1 },
      { slot: 'SF', eligible: ['SF'], count: 1 },
      { slot: 'PF', eligible: ['PF'], count: 1 },
      { slot: 'C', eligible: ['C'], count: 1 },
      { slot: 'G', eligible: ['PG', 'SG'], count: 1 },
      { slot: 'F', eligible: ['SF', 'PF'], count: 1 },
      { slot: 'UTIL', eligible: ['PG', 'SG', 'SF', 'PF', 'C'], count: 3 },
    ],
    bench: 3, teams: 12, scoring: BASKETBALL_SCORING, periodLabel: 'game', statColumns: BASKETBALL_COLUMNS,
  },
  wnba: {
    id: 'wnba', name: 'WNBA', short: 'WNBA', group: 'Basketball', icon: 'basketball', color: '#EF620C',
    positions: ['G', 'F', 'C'],
    slots: [
      { slot: 'G', eligible: ['G'], count: 2 },
      { slot: 'F', eligible: ['F'], count: 2 },
      { slot: 'C', eligible: ['C'], count: 1 },
      { slot: 'UTIL', eligible: ['G', 'F', 'C'], count: 2 },
    ],
    bench: 3, teams: 10, scoring: BASKETBALL_SCORING, periodLabel: 'game', statColumns: BASKETBALL_COLUMNS,
  },
  nhl: {
    id: 'nhl', name: 'NHL', short: 'NHL', group: 'Hockey', icon: 'hockey-puck', color: '#5D83DD',
    positions: ['C', 'LW', 'RW', 'D', 'G'],
    slots: [
      { slot: 'C', eligible: ['C'], count: 2 },
      { slot: 'LW', eligible: ['LW'], count: 2 },
      { slot: 'RW', eligible: ['RW'], count: 2 },
      { slot: 'D', eligible: ['D'], count: 4 },
      { slot: 'UTIL', eligible: ['C', 'LW', 'RW', 'D'], count: 1 },
      { slot: 'G', eligible: ['G'], count: 2 },
    ],
    bench: 4, teams: 12,
    scoring: [
      { stat: 'goals', label: 'Goal', points: 3 },
      { stat: 'assists', label: 'Assist', points: 2 },
      { stat: 'ppp', label: 'Power-play point', points: 1 },
      { stat: 'shots', label: 'Shot on goal', points: 0.4 },
      { stat: 'blocks', label: 'Blocked shot', points: 0.5 },
      { stat: 'hits', label: 'Hit', points: 0.2 },
      { stat: 'wins', label: 'Goalie win', points: 4 },
      { stat: 'saves', label: 'Save', points: 0.2 },
      { stat: 'goalsAgainst', label: 'Goal against', points: -1 },
      { stat: 'shutouts', label: 'Shutout', points: 3 },
    ],
    periodLabel: 'game',
    statColumns: [
      ['gp', 'GP'],
      ['goals', 'G'],
      ['assists', 'A'],
      ['ppp', 'PPP'],
      ['shots', 'SOG'],
      ['blocks', 'BLK'],
      ['hits', 'HIT'],
      ['plusMinus', '+/-'],
    ],
    altPositions: ['G'],
    altStatColumns: [
      ['gp', 'GP'],
      ['wins', 'W'],
      ['saves', 'SV'],
      ['goalsAgainst', 'GA'],
      ['savePct', 'SV%'],
      ['shutouts', 'SO'],
    ],
  },
  mlb: {
    id: 'mlb', name: 'MLB', short: 'MLB', group: 'Baseball', icon: 'baseball', color: '#E25852',
    positions: ['C', '1B', '2B', '3B', 'SS', 'OF', 'DH', 'SP', 'RP'],
    slots: [
      { slot: 'C', eligible: ['C'], count: 1 },
      { slot: '1B', eligible: ['1B'], count: 1 },
      { slot: '2B', eligible: ['2B'], count: 1 },
      { slot: '3B', eligible: ['3B'], count: 1 },
      { slot: 'SS', eligible: ['SS'], count: 1 },
      { slot: 'OF', eligible: ['OF'], count: 3 },
      { slot: 'UTIL', eligible: ['C', '1B', '2B', '3B', 'SS', 'OF', 'DH'], count: 1 },
      { slot: 'SP', eligible: ['SP'], count: 3 },
      { slot: 'RP', eligible: ['RP'], count: 2 },
    ],
    bench: 5, teams: 12,
    scoring: [
      { stat: 'singles', label: 'Single', points: 1 },
      { stat: 'doubles', label: 'Double', points: 2 },
      { stat: 'triples', label: 'Triple', points: 3 },
      { stat: 'hr', label: 'Home run', points: 4 },
      { stat: 'runs', label: 'Run', points: 1 },
      { stat: 'rbi', label: 'RBI', points: 1 },
      { stat: 'bb', label: 'Walk', points: 1 },
      { stat: 'sb', label: 'Stolen base', points: 2 },
      { stat: 'so', label: 'Strikeout (batter)', points: -0.5 },
      { stat: 'outs', label: 'Out recorded (pitcher)', points: 1 },
      { stat: 'k', label: 'Strikeout (pitcher)', points: 1 },
      { stat: 'w', label: 'Win', points: 5 },
      { stat: 'sv', label: 'Save', points: 5 },
      { stat: 'er', label: 'Earned run', points: -2 },
      { stat: 'ha', label: 'Hit allowed', points: -1 },
      { stat: 'bba', label: 'Walk allowed', points: -1 },
    ],
    periodLabel: 'game',
    statColumns: [
      ['gp', 'G'],
      ['avg', 'AVG'],
      ['hr', 'HR'],
      ['runs', 'R'],
      ['rbi', 'RBI'],
      ['sb', 'SB'],
      ['ops', 'OPS'],
    ],
    altPositions: ['SP', 'RP'],
    altStatColumns: [
      ['gp', 'G'],
      ['ip', 'IP'],
      ['w', 'W'],
      ['sv', 'SV'],
      ['k', 'K'],
      ['era', 'ERA'],
      ['whip', 'WHIP'],
    ],
  },
  epl: {
    id: 'epl', name: 'Premier League', short: 'EPL', color: '#A969E0', ...SOCCER_BASE,
    // The official Fantasy Premier League scoring, bonus points included.
    scoring: [{ stat: 'fpl', label: 'Official Fantasy Premier League points (bonus included)', points: 1 }],
  },
  laliga: { id: 'laliga', name: 'La Liga', short: 'La Liga', color: '#EF4B4F', ...SOCCER_BASE },
  seriea: { id: 'seriea', name: 'Serie A', short: 'Serie A', color: '#0584FF', ...SOCCER_BASE },
  bundesliga: { id: 'bundesliga', name: 'Bundesliga', short: 'Bundesliga', color: '#FF323D', ...SOCCER_BASE },
  ligue1: { id: 'ligue1', name: 'Ligue 1', short: 'Ligue 1', color: '#4784F1', ...SOCCER_BASE },
  mls: { id: 'mls', name: 'MLS', short: 'MLS', color: '#5486DE', ...SOCCER_BASE },
};

const EVERY_GROUP: { group: SportGroup; sports: SportId[] }[] = [
  { group: 'Football', sports: ['nfl', 'cfb'] },
  { group: 'Basketball', sports: ['nba', 'wnba'] },
  { group: 'Hockey', sports: ['nhl'] },
  { group: 'Baseball', sports: ['mlb'] },
  { group: 'Soccer', sports: ['epl', 'laliga', 'seriea', 'bundesliga', 'ligue1', 'mls'] },
];

/**
 * The sports the app actually offers.
 *
 * Everything outside this list is built and shipped by code that still works — it is
 * switched off, not deleted, because the reason it is off is a licence rather than a
 * bug. Basketball, hockey, baseball and soccer all ran on ESPN's undocumented
 * endpoints, whose terms grant personal, non-commercial use and ban automated access;
 * the NBA's and WNBA's go further and name fantasy games and regularly-updated
 * statistics databases as prohibited uses outright.
 *
 * Football stays because it is the one sport this app can stand behind: the NFL runs on
 * Sleeper, which is free for non-commercial use, plus nflverse under CC BY 4.0, and
 * college football has a home at CollegeFootballData, whose terms say in as many words
 * that commercial use is permitted and that scheduled polling is encouraged.
 *
 * To bring a sport back, put its id in here and give its builder a licensed source.
 * Nothing else needs changing: the picker, the tabs, the data build and the sport
 * switcher all read this list.
 */
export const ACTIVE_SPORTS: SportId[] = ['nfl', 'cfb'];

export const SPORT_GROUPS = EVERY_GROUP
  .map((g) => ({ ...g, sports: g.sports.filter((id) => ACTIVE_SPORTS.includes(id)) }))
  .filter((g) => g.sports.length > 0);

export const ALL_SPORTS = SPORT_GROUPS.flatMap((g) => g.sports);

export function isSportId(x: unknown): x is SportId {
  return typeof x === 'string' && (ALL_SPORTS as string[]).includes(x);
}

/**
 * A sport the app still builds data for.
 *
 * Today this agrees with `isSportId`, because `ALL_SPORTS` is derived from the groups
 * after archiving has filtered them. That is a coincidence of how the list is built,
 * not a guarantee, and the thing it protects against is nasty: a stored pick for an
 * archived sport would pass validation and then load a file that is no longer
 * published, leaving the app dead for that person until they cleared their storage.
 * Saying what is actually meant at the point of the check costs nothing and does not
 * depend on `ALL_SPORTS` continuing to be derived that way.
 */
export function isActiveSportId(x: unknown): x is SportId {
  return isSportId(x) && (ACTIVE_SPORTS as string[]).includes(x);
}

/** Fantasy points for a stat line (totals or per game) under a sport's scoring. */
export function fantasyPoints(stats: Record<string, number | undefined>, pos: string, sport: SportConfig): number {
  let total = 0;
  for (const r of sport.scoring) {
    if (r.positions && !r.positions.includes(pos)) continue;
    const v = stats[r.stat];
    if (typeof v === 'number' && Number.isFinite(v)) total += v * r.points;
  }
  return total;
}

/** Total starting spots, for replacement level. */
export function starterSlots(sport: SportConfig): number {
  return sport.slots.reduce((n, s) => n + s.count, 0);
}
