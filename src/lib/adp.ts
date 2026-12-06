import { isSuperflex } from './scoring';
import { STATIC_WEB, staticJson } from './staticData';
import type { LeagueSettings, Player, Position } from './types';

/**
 * Average draft position from Fantasy Football Calculator's public mock drafts.
 * Free for personal and commercial use; they ask for attribution, which the app shows.
 * The data updates once a day, so it is cached for 12 hours.
 */
const BASE = 'https://fantasyfootballcalculator.com/api/v1/adp';

export interface AdpEntry {
  adp: number;
  stdev: number;
}

export interface RawAdpPlayer {
  name?: string;
  position?: string;
  team?: string;
  adp?: number | string;
  stdev?: number | string;
}

const memory = new Map<string, { at: number; data: RawAdpPlayer[] }>();

export function formatPath(s: LeagueSettings): string {
  if (isSuperflex(s)) return '2qb';
  return s.scoringPreset === 'ppr' ? 'ppr' : s.scoringPreset === 'half' ? 'half-ppr' : 'standard';
}

/** FFC publishes ADP for common league sizes only. */
function nearestTeams(teams: number): number {
  return [8, 10, 12, 14].reduce((best, t) => (Math.abs(t - teams) < Math.abs(best - teams) ? t : best), 12);
}

async function fetchAdp(path: string, teams: number, year: number): Promise<RawAdpPlayer[]> {
  const key = `${path}-${teams}-${year}`;
  const hit = memory.get(key);
  if (hit && Date.now() - hit.at < 12 * 60 * 60 * 1000) return hit.data;
  const res = await fetch(`${BASE}/${path}?teams=${teams}&year=${year}`);
  if (!res.ok) throw new Error(`ADP request failed (${res.status})`);
  const body = (await res.json()) as { players?: RawAdpPlayer[] };
  const data = body.players ?? [];
  memory.set(key, { at: Date.now(), data });
  return data;
}

export function normalizeName(name: string): string {
  return name
    .toLowerCase()
    .normalize('NFD')
    .replace(/[̀-ͯ]/g, '')
    .replace(/\b(jr|sr|ii|iii|iv|v)\b\.?/g, '')
    .replace(/[^a-z]/g, '');
}

function normalizePos(pos: string | undefined): Position | null {
  switch ((pos ?? '').toUpperCase()) {
    case 'QB': case 'RB': case 'WR': case 'TE':
      return pos!.toUpperCase() as Position;
    case 'K': case 'PK':
      return 'K';
    case 'DEF': case 'DST': case 'D/ST':
      return 'DEF';
    default:
      return null;
  }
}

/** Matches FFC players to Sleeper ids by name and position (defenses by team). */
export function matchAdp(raw: RawAdpPlayer[], players: Record<string, Player>): Map<string, AdpEntry> {
  const byKey = new Map<string, string>();
  for (const p of Object.values(players)) {
    if (p.pos === 'DEF') byKey.set(`DEF|${p.id}`, p.id);
    else {
      const key = `${p.pos}|${normalizeName(p.name)}`;
      // Prefer the more relevant player when two share a name.
      const existing = byKey.get(key);
      if (!existing || players[existing].rank > p.rank) byKey.set(key, p.id);
    }
  }
  const out = new Map<string, AdpEntry>();
  for (const r of raw) {
    const pos = normalizePos(r.position);
    const adp = Number(r.adp);
    if (!pos || !Number.isFinite(adp) || adp <= 0) continue;
    const id = pos === 'DEF' ? byKey.get(`DEF|${(r.team ?? '').toUpperCase()}`) : byKey.get(`${pos}|${normalizeName(r.name ?? '')}`);
    if (id) out.set(id, { adp, stdev: Number(r.stdev) || 6 });
  }
  return out;
}

export async function getAdp(
  settings: LeagueSettings,
  seasons: string[],
  players: Record<string, Player>,
): Promise<{ year: number; entries: Map<string, AdpEntry> } | null> {
  if (STATIC_WEB) {
    // The website's data workflow saves 12-team ADP for each format.
    const data = await staticJson<{ year: number; formats: Record<string, RawAdpPlayer[]> }>('adp.json');
    const entries = matchAdp(data.formats[formatPath(settings)] ?? [], players);
    return entries.size >= 50 ? { year: data.year, entries } : null;
  }
  const path = formatPath(settings);
  const teams = nearestTeams(settings.teams);
  for (const season of seasons) {
    const year = Number(season);
    if (!year) continue;
    const raw = await fetchAdp(path, teams, year).catch(() => []);
    const entries = matchAdp(raw, players);
    if (entries.size >= 50) return { year, entries };
  }
  return null;
}
