import AsyncStorage from '@react-native-async-storage/async-storage';
import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import { getAdp, type AdpEntry } from './adp';
import { getLeagueData, getState as getEspnState, type LeagueData, type LeagueState } from './espn';
import { getAllNews, type SourceStatus } from './news';
import { buildNameIndex, byPlayer, organize, type NewsItem } from './newsParse';
import { rankPlayers } from './draftEngine';
import { projectLeague } from './leagueProjections';
import { projectAll, type GameLog, type PlayerProjection } from './projectionEngine';
import type { PlayerMatchup } from './matchups';
import { startSit, type StartSitResult } from './startSit';
import { applyLiveStatuses, fetchLiveStatuses } from './liveStatus';
import { STATIC_WEB, staticJson } from './staticData';
import { defaultSettings, isNfl, migrateSettings, pointsFor, settingsForLeague } from './scoring';
import {
  getGameLogs, getNflState, getPlayers, getProjections, getSeasonStats, type NflState, type SeasonData,
} from './sleeper';
import { DEFAULT_LEAGUE, gamesPlayed, leagueById, profileFor, type LeagueDef, type ScoringProfile } from './sports';
import { NFL_POSITIONS, type LeagueSettings, type Player, type Position, type RankedPlayer } from './types';

const SETTINGS_KEY = 'league-settings-v1';
const CHOSEN_KEY = 'fantasy-scout-league-chosen-v1';
const SEASON_GAMES = 17;

/** Rough top-of-position season points, used only when no projections are available. */
const FALLBACK_TOP: Record<Position, number> = { QB: 360, RB: 290, WR: 290, TE: 210, K: 150, DEF: 140 };

export type ProjectionSource = 'model' | 'provider' | 'sleeper' | 'estimate';

/** Which features the chosen league has the data for. */
export interface LeagueSupport {
  /** Average draft position from real drafts (NFL only). */
  adp: boolean;
  /** Most added and dropped players (Sleeper, NFL only). */
  trending: boolean;
  /** Who gains from a teammate's injury: needs weekly game logs and depth charts. */
  nextManUp: boolean;
  /** Import an existing league's scoring (Sleeper, NFL only). */
  sleeperImport: boolean;
  /** A week-by-week season with opponents: This Week, My Team, Start/Sit and the report. */
  weekly: boolean;
}

interface DataState {
  settings: LeagueSettings;
  setSettings: (s: LeagueSettings) => void;
  /** The chosen fantasy league and its rules. */
  league: LeagueDef;
  /** Switches league: new rules, new data, everything else follows. */
  setLeague: (leagueKey: string) => void;
  /** False until the user has picked a league on the start screen. */
  chosen: boolean;
  /** Still reading the saved choice; the start screen waits for this. */
  ready: boolean;
  scoring: ScoringProfile;
  support: LeagueSupport;
  /** Season the data covers, and the current week when the league has weeks. */
  season: string | null;
  week: number | null;
  inSeason: boolean;
  /** Games already played in this league's season, so "rest of season" can be worked out. */
  gamesSoFar: number;
  /** Games in a full season of this league. */
  seasonGames: number;
  /** How complete the player pool is, outside the NFL. */
  coverage: LeagueData['coverage'] | null;
  /** Sleeper's NFL state; null in every other league. */
  nfl: NflState | null;
  players: Record<string, Player>;
  /** Sleeper's own season projections, shown for comparison (NFL only). */
  sleeperProjections: SeasonData | null;
  stats: SeasonData | null;
  /** Fantasy Scout projections by player id. */
  model: Map<string, PlayerProjection>;
  /** The same projections as if every player were healthy, to measure injury effects. */
  healthyModel: Map<string, PlayerProjection>;
  /** Progress of downloading game logs for the model, or null when done. */
  modelProgress: { done: number; total: number } | null;
  projectionSource: ProjectionSource;
  adpYear: number | null;
  /** Players ranked for the current league settings (draft board order). */
  ranked: RankedPlayer[];
  byId: Map<string, RankedPlayer>;
  seasonPoints: (id: string) => number;
  weekPoints: (id: string) => number | null;
  /** This week's matchups (Start/Sit), built hourly by the website's data workflow. */
  matchups: MatchupData | null;
  startSitResults: Map<string, StartSitResult>;
  /** All articles, newest first, with the players each one mentions. */
  news: NewsItem[];
  newsByPlayer: Map<string, NewsItem[]>;
  newsStatus: SourceStatus[];
  newsLoading: boolean;
  refreshNews: (force?: boolean) => Promise<void>;
  /** When the website's data was last rebuilt (website only). */
  dataUpdatedAt: number | null;
  loading: boolean;
  error: string | null;
  refresh: (force?: boolean) => Promise<void>;
}

const DataContext = createContext<DataState | null>(null);

export function DataProvider({ children }: { children: ReactNode }) {
  const [settings, setSettingsState] = useState<LeagueSettings>(defaultSettings);
  const [chosen, setChosen] = useState(false);
  const [ready, setReady] = useState(false);
  const [nfl, setNfl] = useState<NflState | null>(null);
  const [espnState, setEspnState] = useState<LeagueState | null>(null);
  const [builtPlayers, setPlayers] = useState<Record<string, Player>>({});
  const [sleeperProjections, setSleeperProjections] = useState<SeasonData | null>(null);
  const [stats, setStats] = useState<SeasonData | null>(null);
  const [logs, setLogs] = useState<GameLog[]>([]);
  const [modelProgress, setModelProgress] = useState<{ done: number; total: number } | null>(null);
  const [adp, setAdp] = useState<{ year: number; entries: Map<string, AdpEntry> } | null>(null);
  const [rawNews, setRawNews] = useState<NewsItem[]>([]);
  const [newsStatus, setNewsStatus] = useState<SourceStatus[]>([]);
  const [newsLoading, setNewsLoading] = useState(false);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [matchups, setMatchups] = useState<MatchupData | null>(null);
  const [coverage, setCoverage] = useState<LeagueData['coverage'] | null>(null);
  const [dataUpdatedAt, setDataUpdatedAt] = useState<number | null>(null);
  /** Website: injury designations read live from Sleeper (game-day backup, NFL only). */
  const [live, setLive] = useState<{ statuses: Map<string, string | null>; at: number } | null>(null);
  const liveAt = useRef(0);
  /** Players as built (or downloaded); `viewPlayers` below adds live status changes. */
  const players = builtPlayers;
  /** Website only: projections computed by the hourly data workflow (NFL). */
  const [hosted, setHosted] = useState<{ model: Map<string, PlayerProjection>; healthy: Map<string, PlayerProjection> } | null>(null);
  /** Loads from an earlier league must not overwrite the current one's data. */
  const run = useRef(0);
  /** Current settings, readable from callbacks that may outlive a league switch. */
  const settingsRef = useRef(settings);
  settingsRef.current = settings;

  const league = leagueById(settings.leagueKey);
  const nflLeague = isNfl(settings);
  const scoring = profileFor(league, nflLeague ? settings.scoringPreset : settings.scoringProfileId);

  useEffect(() => {
    Promise.all([AsyncStorage.getItem(SETTINGS_KEY), AsyncStorage.getItem(CHOSEN_KEY)])
      .then(([rawSettings, rawChosen]) => {
        if (rawSettings) setSettingsState(migrateSettings(JSON.parse(rawSettings) as Partial<LeagueSettings>));
        if (rawChosen === '1') setChosen(true);
      })
      .catch(() => {})
      .finally(() => setReady(true));
  }, []);

  const setSettings = useCallback((s: LeagueSettings) => {
    setSettingsState(s);
    AsyncStorage.setItem(SETTINGS_KEY, JSON.stringify(s)).catch(() => {});
  }, []);

  /**
   * Switches league. Picking the league already in use keeps its settings, so a
   * returning user doesn't lose an imported league by confirming the same choice.
   */
  const setLeague = useCallback(
    (leagueKey: string) => {
      if (leagueKey === settingsRef.current.leagueKey) {
        setChosen(true);
        AsyncStorage.setItem(CHOSEN_KEY, '1').catch(() => {});
        return;
      }
      run.current++;
      setPlayers({});
      setStats(null);
      setSleeperProjections(null);
      setLogs([]);
      setAdp(null);
      setRawNews([]);
      setNewsStatus([]);
      setNfl(null);
      setEspnState(null);
      setHosted(null);
      setMatchups(null);
      setLive(null);
      setCoverage(null);
      setError(null);
      setLoading(true);
      setSettings(settingsForLeague(leagueKey));
      setChosen(true);
      AsyncStorage.setItem(CHOSEN_KEY, '1').catch(() => {});
    },
    [setSettings],
  );

  const leagueKey = settings.leagueKey;

  const refresh = useCallback(
    async (force = false) => {
      const id = ++run.current;
      const current = leagueById(leagueKey);
      const stale = () => id !== run.current;
      setLoading(true);
      setError(null);

      // ---- Every league except the NFL: one provider, one pass. ----
      if (current.id !== 'nfl') {
        try {
          const state = await getEspnState(current, force);
          if (stale()) return;
          setEspnState(state);
          const data = await getLeagueData(current, state, force);
          if (stale()) return;
          setPlayers(data.players);
          setStats(Object.keys(data.lines).length ? { season: data.season, lines: data.lines } : null);
          setCoverage(data.coverage);
        } catch (e) {
          if (stale()) return;
          setError(e instanceof Error ? e.message : `Could not load ${current.name} players.`);
        } finally {
          if (!stale()) setLoading(false);
        }
        return;
      }

      // ---- The NFL: Sleeper players and stats, plus the weekly model below. ----
      let state: NflState;
      try {
        state = await getNflState(force);
        if (stale()) return;
        setNfl(state);
        const [p, proj, st] = await Promise.all([
          getPlayers(force),
          getProjections(state, force).catch(() => null),
          getSeasonStats(state, force).catch(() => null),
        ]);
        if (stale()) return;
        setPlayers(p);
        setSleeperProjections(proj);
        setStats(st);
      } catch (e) {
        if (stale()) return;
        setError(e instanceof Error ? e.message : 'Could not load player data.');
        setLoading(false);
        return;
      }
      setLoading(false);

      if (STATIC_WEB) {
        staticJson<{ generatedAt?: string }>('meta.json')
          .then((m) => !stale() && setDataUpdatedAt(m.generatedAt ? Date.parse(m.generatedAt) : null))
          .catch(() => {});
      }
      if (STATIC_WEB && Date.now() - liveAt.current > 14 * 60 * 1000) {
        liveAt.current = Date.now();
        fetchLiveStatuses()
          .then((statuses) => !stale() && setLive({ statuses, at: Date.now() }))
          .catch(() => {});
      }
      staticJson<MatchupData>('matchups.json')
        .then((m) => !stale() && setMatchups(m))
        .catch(() => !stale() && setMatchups(null));

      if (STATIC_WEB) {
        try {
          const loaded = await loadHostedModel();
          if (!stale()) setHosted(loaded);
        } catch {
          if (!stale()) setHosted(null);
        }
        return;
      }

      // Game logs for the projection model load in the background; the app is usable meanwhile.
      setModelProgress({ done: 0, total: 1 });
      try {
        // Finished weeks are cached for good; recent weeks refresh on their own every 12 hours.
        const loaded = await getGameLogs(state, (done, total) => !stale() && setModelProgress({ done, total }));
        if (!stale()) setLogs(loaded.logs);
      } finally {
        if (!stale()) setModelProgress(null);
      }
    },
    [leagueKey],
  );

  // Nothing loads until the saved league is known, so a returning user's league is
  // fetched instead of the default one.
  useEffect(() => {
    if (ready) refresh();
  }, [refresh, ready]);

  // Website: pick up each new data build (every 10 minutes on game days) while the app
  // is open, and right away when it comes back to the screen.
  useEffect(() => {
    if (!STATIC_WEB || typeof document === 'undefined') return;
    const reload = () => {
      refresh();
      refreshNewsRef.current?.();
    };
    const timer = setInterval(reload, 5 * 60 * 1000);
    const onVisible = () => document.visibilityState === 'visible' && reload();
    document.addEventListener('visibilitychange', onVisible);
    return () => {
      clearInterval(timer);
      document.removeEventListener('visibilitychange', onVisible);
    };
  }, [refresh]);

  // Real-draft ADP for the current format; NFL only, reloads when the format changes.
  const adpFormatKey = `${settings.scoringPreset}-${settings.teams}-${settings.slots.SUPER_FLEX ?? 0}`;
  useEffect(() => {
    if (!nflLeague || !nfl || Object.keys(players).length === 0) return;
    let cancelled = false;
    const seasons = [...new Set([nfl.league_season, nfl.season, nfl.previous_season].filter(Boolean))];
    getAdp(settings, seasons, players)
      .then((result) => !cancelled && setAdp(result))
      .catch(() => !cancelled && setAdp(null));
    return () => {
      cancelled = true;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [adpFormatKey, nfl, players, nflLeague]);

  const refreshNewsRef = useRef<(() => void) | null>(null);
  const refreshNews = useCallback(
    async (force = false) => {
      const current = leagueById(leagueKey);
      setNewsLoading(true);
      try {
        const { items, status } = await getAllNews(current, force);
        if (leagueById(settingsRef.current.leagueKey).id !== current.id) return;
        setRawNews(items);
        setNewsStatus(status);
      } finally {
        setNewsLoading(false);
      }
    },
    [leagueKey],
  );

  refreshNewsRef.current = () => {
    refreshNews();
  };

  // News: load once players are known, then every 15 minutes while the app is open.
  const havePlayers = Object.keys(players).length > 0;
  useEffect(() => {
    if (!havePlayers) return;
    refreshNews();
    const timer = setInterval(() => refreshNews(), 15 * 60 * 1000);
    return () => clearInterval(timer);
  }, [havePlayers, refreshNews]);

  const { news, newsByPlayer } = useMemo(() => {
    const organized = organize(rawNews, buildNameIndex(players));
    return { news: organized, newsByPlayer: byPlayer(organized) };
  }, [rawNews, players]);

  // ---- Projections ----

  /** Games into the season, taken from the busiest player's games played. */
  const providerGamesSoFar = useMemo(() => {
    if (nflLeague || !stats) return 0;
    let most = 0;
    for (const line of Object.values(stats.lines)) most = Math.max(most, gamesPlayed(line));
    return most;
  }, [stats, nflLeague]);

  const providerModel = useMemo(() => {
    if (nflLeague || !stats || Object.keys(builtPlayers).length === 0) return new Map<string, PlayerProjection>();
    return projectLeague(builtPlayers, stats.lines, league, scoring, {
      seasonGames: league.seasonGames,
      gamesSoFar: providerGamesSoFar,
    });
  }, [nflLeague, stats, builtPlayers, league, scoring, providerGamesSoFar]);

  const computedModel = useMemo(
    () =>
      nflLeague && logs.length && Object.keys(players).length
        ? projectAll(players, logs, { seasonGames: SEASON_GAMES })
        : new Map<string, PlayerProjection>(),
    [players, logs, nflLeague],
  );
  const baseModel = nflLeague ? hosted?.model ?? computedModel : providerModel;
  const patched = useMemo(
    () => (live && nflLeague ? applyLiveStatuses(builtPlayers, baseModel, live.statuses) : null),
    [live, builtPlayers, baseModel, nflLeague],
  );
  const model = patched?.model ?? baseModel;
  const viewPlayers = patched?.players ?? builtPlayers;

  const computedHealthy = useMemo(() => {
    if (!nflLeague || STATIC_WEB || !logs.length || Object.keys(players).length === 0) return new Map<string, PlayerProjection>();
    const healthy: Record<string, Player> = {};
    for (const [id, p] of Object.entries(players)) healthy[id] = p.injury ? { ...p, injury: null } : p;
    return projectAll(healthy, logs, { seasonGames: SEASON_GAMES });
  }, [players, logs, nflLeague]);
  const healthyModel = nflLeague ? hosted?.healthy ?? computedHealthy : new Map<string, PlayerProjection>();

  const projectionSource: ProjectionSource = !nflLeague
    ? model.size >= 10
      ? 'provider'
      : 'estimate'
    : model.size >= 100
      ? 'model'
      : sleeperProjections && Object.keys(sleeperProjections.lines).length > 0
        ? 'sleeper'
        : 'estimate';

  const { ranked, byId } = useMemo(() => {
    const pool = Object.values(viewPlayers);
    let projOf: (id: string) => number;
    let draftable: Player[];

    if (projectionSource === 'provider') {
      // Outside the NFL the pool is everyone the provider lists, which runs to hundreds
      // or thousands. Players with statistics are valued from them; squad players with
      // none are placed below every statted player at their position, in the provider's
      // own order, so they can still be searched, drafted and traded.
      const projected = (id: string) => Math.max(0, pointsFor(model.get(id)?.season, settings, viewPlayers[id]?.pos));
      const floor = new Map<string, number>();
      for (const p of pool) {
        if (!model.has(p.id)) continue;
        const pts = projected(p.id);
        if (pts <= 0) continue;
        const current = floor.get(p.pos);
        if (current === undefined || pts < current) floor.set(p.pos, pts);
      }
      projOf = (id) => {
        if (model.has(id)) return projected(id);
        const p = viewPlayers[id];
        if (!p) return 0;
        const base = (floor.get(p.pos) ?? 1) * 0.6;
        return Math.max(0.1, base * Math.pow(0.999, Math.min(p.rank, 2000)));
      };
      draftable = pool;
    } else if (projectionSource === 'model') {
      projOf = (id) => pointsFor(model.get(id)?.season, settings, viewPlayers[id]?.pos);
      draftable = pool.filter((p) => projOf(p.id) > 0);
    } else if (projectionSource === 'sleeper' && sleeperProjections) {
      projOf = (id) => pointsFor(sleeperProjections.lines[id], settings, viewPlayers[id]?.pos);
      draftable = pool.filter((p) => projOf(p.id) > 0);
    } else {
      // No stats yet: estimate from the data source's own relevance order, position by position.
      const positions = nflLeague ? NFL_POSITIONS : league.positions;
      const top = (pos: string) => FALLBACK_TOP[pos] ?? 200;
      const est = new Map<string, number>();
      for (const pos of positions) {
        pool
          .filter((p) => p.pos === pos && p.rank < 9_999_999)
          .sort((a, b) => a.rank - b.rank)
          .slice(0, 80)
          .forEach((p, i) => est.set(p.id, Math.round(top(pos) * Math.pow(0.965, i))));
      }
      projOf = (id) => est.get(id) ?? 0;
      draftable = pool.filter((p) => est.has(p.id));
    }

    const list = rankPlayers(draftable, projOf, settings, (id) => adp?.entries.get(id));
    return { ranked: list, byId: new Map(list.map((p) => [p.id, p])) };
  }, [viewPlayers, model, sleeperProjections, settings, projectionSource, adp, league, nflLeague]);

  const startSitResults = useMemo(() => {
    if (!nflLeague || !matchups?.available) return new Map<string, StartSitResult>();
    const entries = [...model]
      .filter(([id]) => ['QB', 'RB', 'WR', 'TE'].includes(viewPlayers[id]?.pos ?? ''))
      .map(([id, m]) => ({
        id,
        pos: viewPlayers[id].pos,
        pts: pointsFor(m.week, settings),
        mult: matchups.players[id]?.mult,
        availability: m.availability,
      }));
    return startSit(entries, settings);
  }, [matchups, model, viewPlayers, settings, nflLeague]);

  const seasonPoints = useCallback(
    (id: string) => pointsFor(stats?.lines[id], settings, viewPlayers[id]?.pos),
    [stats, settings, viewPlayers],
  );
  const weekPoints = useCallback(
    (id: string) => {
      const m = model.get(id);
      return m ? pointsFor(m.week, settings, viewPlayers[id]?.pos) : null;
    },
    [model, settings, viewPlayers],
  );

  const inSeason = nflLeague ? nfl?.season_type === 'regular' || nfl?.season_type === 'post' : espnState?.inSeason ?? false;

  const support: LeagueSupport = {
    adp: nflLeague,
    trending: nflLeague,
    nextManUp: nflLeague,
    sleeperImport: nflLeague,
    weekly: nflLeague,
  };

  const value: DataState = {
    settings,
    setSettings,
    league,
    setLeague,
    chosen,
    ready,
    scoring,
    support,
    season: nflLeague ? nfl?.league_season || nfl?.season || null : stats?.season ?? espnState?.season ?? null,
    week: nflLeague ? nfl?.week ?? null : espnState?.week ?? null,
    inSeason,
    gamesSoFar: nflLeague ? (inSeason ? Math.max(0, (nfl?.week ?? 1) - 1) : 0) : providerGamesSoFar,
    seasonGames: nflLeague ? SEASON_GAMES : league.seasonGames,
    coverage,
    nfl,
    players: viewPlayers,
    sleeperProjections,
    stats,
    model,
    healthyModel,
    modelProgress,
    projectionSource,
    adpYear: adp?.year ?? null,
    ranked,
    byId,
    seasonPoints,
    weekPoints,
    matchups,
    startSitResults,
    dataUpdatedAt,
    news,
    newsByPlayer,
    newsStatus,
    newsLoading,
    refreshNews,
    loading,
    error,
    refresh,
  };
  return <DataContext.Provider value={value}>{children}</DataContext.Provider>;
}

export function useData(): DataState {
  const ctx = useContext(DataContext);
  if (!ctx) throw new Error('useData must be used inside DataProvider');
  return ctx;
}

/** For shared components that may also be rendered outside the provider. */
export function useDataSafe(): DataState | null {
  return useContext(DataContext);
}

export function sourceLabel(source: ProjectionSource, league?: LeagueDef): string {
  switch (source) {
    case 'model':
      return 'Fantasy Scout projections';
    case 'provider':
      return `Fantasy Scout projections from ${league?.name ?? 'league'} stats`;
    case 'sleeper':
      return 'Sleeper projections';
    default:
      return 'estimated values';
  }
}

export { DEFAULT_LEAGUE };

/** Hosted model file: per player, the projection plus this week's line with everyone healthy. */
interface HostedModel {
  players: Record<string, PlayerProjection & { healthyWeek: PlayerProjection['week'] }>;
}

async function loadHostedModel() {
  const data = await staticJson<HostedModel>('model.json');
  const model = new Map<string, PlayerProjection>();
  const healthy = new Map<string, PlayerProjection>();
  for (const [id, p] of Object.entries(data.players)) {
    const { healthyWeek, ...proj } = p;
    model.set(id, proj);
    healthy.set(id, { ...proj, week: healthyWeek });
  }
  return { model, healthy };
}

export interface MatchupData {
  available: boolean;
  reason?: string;
  season: number;
  week: number;
  generatedAt?: string;
  players: Record<string, PlayerMatchup>;
}
