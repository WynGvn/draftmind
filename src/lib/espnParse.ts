/**
 * Turning ESPN's responses into players and stat lines.
 *
 * Kept separate from the fetching in espn.ts so it has no app or network dependencies
 * and can be tested in Node.
 */
import { statKey, type LeagueDef, type SportId } from './sports.ts';
import type { Player, StatLine } from './types.ts';

/** An athlete as the per-athlete statistics feed describes one. */
export interface StatsAthlete {
  id?: string;
  displayName?: string;
  shortName?: string;
  firstName?: string;
  lastName?: string;
  position?: { abbreviation?: string; name?: string };
  teamShortName?: string;
  teamName?: string;
  teamId?: string;
  age?: number;
  debutYear?: number;
  headshot?: { href?: string } | string;
  status?: { type?: string; name?: string };
}

/** An athlete as a club roster describes one, which adds injuries and squad numbers. */
export interface RosterAthlete {
  id?: string;
  fullName?: string;
  displayName?: string;
  shortName?: string;
  jersey?: string;
  age?: number;
  position?: { abbreviation?: string; name?: string };
  headshot?: { href?: string } | string;
  injuries?: {
    status?: string;
    type?: string;
    details?: { type?: string; detail?: string } | null;
    longComment?: string;
    shortComment?: string;
  }[];
  status?: { type?: string; name?: string };
  experience?: { years?: number };
}

/**
 * Position labels a provider uses that mean one of a league's own positions. Kept per
 * sport because the same letters mean different things: 'CF' is a centre forward in
 * soccer and a centre fielder in baseball, and 'G' is a goalkeeper in one sport and a
 * guard in another.
 */
const POS_ALIASES: Record<SportId, Record<string, string>> = {
  football: { PK: 'K', FB: 'RB', HB: 'RB', TB: 'RB', DST: 'DEF', 'D/ST': 'DEF' },
  basketball: { GF: 'F', FG: 'F', FC: 'C', CF: 'C', SG: 'G', PG: 'G', SF: 'F', PF: 'F' },
  hockey: { LW: 'LW', RW: 'RW', W: 'LW', F: 'C', LD: 'D', RD: 'D' },
  baseball: { LF: 'OF', CF: 'OF', RF: 'OF', IF: '1B', UT: 'DH', P: 'SP' },
  soccer: {
    GK: 'G', CB: 'D', LB: 'D', RB: 'D', LWB: 'D', RWB: 'D', SW: 'D',
    CM: 'M', DM: 'M', AM: 'M', LM: 'M', RM: 'M', CDM: 'M', CAM: 'M',
    ST: 'F', CF: 'F', LW: 'F', RW: 'F', SS: 'F', W: 'F',
  },
};

/** Maps a provider's position to one this league knows, or null to drop the player. */
export function mapPosition(league: LeagueDef, raw: string | undefined): string | null {
  if (!raw) return null;
  const pos = raw.toUpperCase().trim();
  // The league's own positions win, so a basketball 'G' stays a guard and a soccer
  // 'G' stays a goalkeeper.
  if (league.positions.includes(pos)) return pos;
  const aliases = POS_ALIASES[league.sport];
  const alias = aliases[pos];
  if (alias && league.positions.includes(alias)) return alias;
  // A two-way label like 'LW/RW' or 'SS-2B' takes its first part.
  const first = pos.split(/[\/,-]/)[0];
  if (league.positions.includes(first)) return first;
  const firstAlias = aliases[first];
  if (firstAlias && league.positions.includes(firstAlias)) return firstAlias;
  return null;
}

function headshotOf(league: LeagueDef, athlete: { headshot?: { href?: string } | string }, id: string): string {
  const href = typeof athlete.headshot === 'string' ? athlete.headshot : athlete.headshot?.href;
  return href ?? `https://a.espncdn.com/i/headshots/${league.espn[0]}/players/full/${id}.png`;
}

/** 'OUT' and 'INJURY_RESERVE' read better as 'Out' and 'Injury reserve'. */
function tidyStatus(raw: string): string {
  const text = raw.replace(/_/g, ' ').trim().toLowerCase();
  return text ? text[0].toUpperCase() + text.slice(1) : '';
}

/** A player from the statistics feed: no injury detail, but position, team and age. */
export function playerFromStats(league: LeagueDef, a: StatsAthlete, rank: number): Player | null {
  const pos = mapPosition(league, a.position?.abbreviation ?? a.position?.name);
  const name = a.displayName ?? [a.firstName, a.lastName].filter(Boolean).join(' ') ?? a.shortName;
  if (!a.id || !pos || !name) return null;
  const status = a.status?.type && a.status.type !== 'active' ? tidyStatus(a.status.name ?? a.status.type) : null;
  return {
    id: a.id,
    name,
    pos,
    team: a.teamShortName ?? a.teamName ?? null,
    age: a.age ?? null,
    exp: a.debutYear ? Math.max(0, new Date().getFullYear() - a.debutYear) : null,
    injury: status,
    injuryNotes: null,
    rank,
    depth: null,
    photo: headshotOf(league, a, a.id),
  };
}

/** A player from a club roster, which is where injuries and availability come from. */
export function playerFromRoster(
  league: LeagueDef,
  a: RosterAthlete,
  team: { abbreviation?: string; shortDisplayName?: string; displayName?: string },
  rank: number,
): Player | null {
  const pos = mapPosition(league, a.position?.abbreviation ?? a.position?.name);
  const name = a.fullName ?? a.displayName ?? a.shortName;
  if (!a.id || !pos || !name) return null;
  const inj = a.injuries?.[0];
  const status = inj ? tidyStatus(inj.status ?? inj.type ?? '') : null;
  const notes = inj?.details?.detail ?? inj?.details?.type ?? inj?.shortComment ?? inj?.longComment ?? null;
  return {
    id: a.id,
    name,
    pos,
    team: team.abbreviation ?? team.shortDisplayName ?? team.displayName ?? null,
    age: a.age ?? null,
    exp: a.experience?.years ?? null,
    injury: status || null,
    injuryNotes: notes ?? null,
    rank,
    depth: null,
    photo: headshotOf(league, a, a.id),
  };
}

/**
 * Puts the two sources together.
 *
 * The statistics feed decides the order, because it lists the players who actually play.
 * Club rosters then fill in what only they carry — injuries, squad experience — and add
 * the squad players who have no statistics yet, ranked after everyone who does. A player
 * on neither list does not exist as far as the app is concerned.
 */
export function mergePlayers(fromStats: Player[], fromRosters: Player[]): Record<string, Player> {
  const out: Record<string, Player> = {};
  fromStats.forEach((p, i) => {
    out[p.id] = { ...p, rank: i + 1 };
  });
  const statted = fromStats.length;
  let extra = 0;
  for (const p of fromRosters) {
    const existing = out[p.id];
    if (existing) {
      out[p.id] = {
        ...existing,
        // The roster is the better source for these three.
        injury: p.injury ?? existing.injury,
        injuryNotes: p.injuryNotes ?? existing.injuryNotes,
        exp: p.exp ?? existing.exp,
        team: existing.team ?? p.team,
        age: existing.age ?? p.age,
      };
    } else {
      out[p.id] = { ...p, rank: statted + ++extra };
    }
  }
  return out;
}

/** One athlete's stat line, read off the feed's parallel name and value arrays. */
export function statLineFrom(
  names: Map<string, string[]>,
  categories: { name?: string; values?: number[] }[] | undefined,
): StatLine {
  const line: StatLine = {};
  for (const cat of categories ?? []) {
    const keys = cat.name ? names.get(cat.name) : undefined;
    if (!keys || !cat.values) continue;
    keys.forEach((name, i) => {
      const v = cat.values![i];
      if (typeof v === 'number' && Number.isFinite(v)) line[statKey(name)] = v;
    });
  }
  return line;
}
