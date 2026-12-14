import AsyncStorage from '@react-native-async-storage/async-storage';
import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import { getAdp, type AdpEntry } from './adp';
import { getAllNews, type SourceStatus } from './news';
import { buildNameIndex, byPlayer, organize, type NewsItem } from './newsParse';
import { rankPlayers } from './draftEngine';
import { projectAll, type GameLog, type PlayerProjection } from './projectionEngine';
import type { PlayerMatchup } from './matchups';
import type { Horizon, PlayerNotesData } from './types';
import { PLAYOFF_WEEKS } from './types';
import { startSit, type StartSitResult } from './startSit';
import { applyLiveStatuses, fetchLiveStatuses } from './liveStatus';
import { STATIC_WEB, staticJson } from './staticData';
import { defaultSettings, pointsFor } from './scoring';
import {
  getGameLogs, getNflState, getPlayers, getProjections, getSeasonStats, type NflState, type SeasonData,
} from './sleeper';
import { POSITIONS, type LeagueSettings, type Player, type Position, type RankedPlayer } from './types';

const SETTINGS_KEY = 'league-settings-v1';
const SEASON_GAMES = 17;
/** Last week of the NFL regular season. */
const LAST_WEEK = 18;

/** Rough top-of-position season points, used only when no projections are available. */
const FALLBACK_TOP: Record<Position, number> = { QB: 360, RB: 290, WR: 290, TE: 210, K: 150, DEF: 140 };

export type ProjectionSource = 'model' | 'sleeper' | 'estimate';

interface DataState {
  settings: LeagueSettings;
  setSettings: (s: LeagueSettings) => void;
  nfl: NflState | null;
  players: Record<string, Player>;
  /** Sleeper's own season projections, shown for comparison. */
  sleeperProjections: SeasonData | null;
  stats: SeasonData | null;
  /** Fantasy Scout model projections by player id. */
  model: Map<string, PlayerProjection>;
  /** The same projections as if every player were healthy, to measure injury effects. */
  healthyModel: Map<string, PlayerProjection>;
  /** Progress of downloading game logs for the model, or null when done. */
  modelProgress: { done: number; total: number } | null;
  projectionSource: ProjectionSource;
  adpYear: number | null;
  /**
   * Whether average draft position is steering the board. Preseason ADP describes how
   * people drafted in August; once the season is under way it is a record of the past,
   * not a guide to today, so the draft stops using it.
   */
  adpInUse: boolean;
  /** Players ranked for the current league settings (draft board order). */
  ranked: RankedPlayer[];
  byId: Map<string, RankedPlayer>;
  seasonPoints: (id: string) => number;
  weekPoints: (id: string) => number | null;
  /** This week's matchups (Start/Sit), built hourly by the website's data workflow. */
  matchups: MatchupData | null;
  /**
   * A plain-language read and a week-by-week PPR line for every player, written from
   * the game logs by the hourly data build. News feeds only cover the famous; this
   * covers the whole board.
   */
  playerNotes: PlayerNotesData | null;
  /** Sleeper's weekly projections for the weeks still to be played, added up. */
  sleeperRos: SeasonData | null;
  /** Which weeks the board is valuing: everything left, or the fantasy playoffs. */
  horizon: Horizon;
  setHorizon: (h: Horizon) => void;
  /** Weeks the current horizon covers, for labelling. */
  horizonWeeks: number[];
  /** Weeks in the current horizon a player has no game, by player id. */
  byesFor: (id: string) => number[];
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
  const [nfl, setNfl] = useState<NflState | null>(null);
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
  const [playerNotes, setPlayerNotes] = useState<PlayerNotesData | null>(null);
  const [sleeperRos, setSleeperRos] = useState<(SeasonData & { byWeek?: Record<string, Record<number, number>> }) | null>(null);
  const [horizon, setHorizon] = useState<Horizon>('ros');
  const [dataUpdatedAt, setDataUpdatedAt] = useState<number | null>(null);
  /** Website: injury designations read live from Sleeper (game-day backup). */
  const [live, setLive] = useState<{ statuses: Map<string, string | null>; at: number } | null>(null);
  const liveAt = useRef(0);
  /** Players as built (or downloaded); `viewPlayers` below adds live status changes. */
  const players = builtPlayers;
  /** Website only: projections computed by the hourly data workflow. */
  const [hosted, setHosted] = useState<{ model: Map<string, PlayerProjection>; healthy: Map<string, PlayerProjection> } | null>(null);

  useEffect(() => {
    AsyncStorage.getItem(SETTINGS_KEY)
      .then((raw) => raw && setSettingsState(JSON.parse(raw) as LeagueSettings))
      .catch(() => {});
  }, []);

  const setSettings = useCallback((s: LeagueSettings) => {
    setSettingsState(s);
    AsyncStorage.setItem(SETTINGS_KEY, JSON.stringify(s)).catch(() => {});
  }, []);

  const refresh = useCallback(async (force = false) => {
    setLoading(true);
    setError(null);
    let state: NflState;
    try {
      state = await getNflState(force);
      setNfl(state);
      const [p, proj, st] = await Promise.all([
        getPlayers(force),
        getProjections(state, force).catch(() => null),
        getSeasonStats(state, force).catch(() => null),
      ]);
      setPlayers(p);
      setSleeperProjections(proj);
      setStats(st);
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Could not load player data.');
      setLoading(false);
      return;
    }
    setLoading(false);

    if (STATIC_WEB) {
      staticJson<{ generatedAt?: string }>('meta.json')
        .then((m) => setDataUpdatedAt(m.generatedAt ? Date.parse(m.generatedAt) : null))
        .catch(() => {});
    }
    if (STATIC_WEB && Date.now() - liveAt.current > 14 * 60 * 1000) {
      liveAt.current = Date.now();
      fetchLiveStatuses()
        .then((statuses) => setLive({ statuses, at: Date.now() }))
        .catch(() => {});
    }
    staticJson<MatchupData>('matchups.json')
      .then(setMatchups)
      .catch(() => setMatchups(null));
    staticJson<PlayerNotesData>('notes-player.json')
      .then(setPlayerNotes)
      .catch(() => setPlayerNotes(null));
    staticJson<SeasonData & { byWeek?: Record<string, Record<number, number>> }>('sleeper-ros.json')
      .then(setSleeperRos)
      .catch(() => setSleeperRos(null));

    if (STATIC_WEB) {
      try {
        setHosted(await loadHostedModel());
      } catch {
        setHosted(null);
      }
      return;
    }

    // Game logs for the projection model load in the background; the app is usable meanwhile.
    setModelProgress({ done: 0, total: 1 });
    try {
      // Finished weeks are cached for good; recent weeks refresh on their own every 12 hours.
      const loaded = await getGameLogs(state, (done, total) => setModelProgress({ done, total }));
      setLogs(loaded.logs);
    } finally {
      setModelProgress(null);
    }
  }, []);

  useEffect(() => {
    refresh();
  }, [refresh]);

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

  // Real-draft ADP for the current format; reloads when the format changes.
  const adpFormatKey = `${settings.scoringPreset}-${settings.teams}-${settings.slots.SUPER_FLEX ?? 0}`;
  useEffect(() => {
    if (!nfl || Object.keys(players).length === 0) return;
    let cancelled = false;
    const seasons = [...new Set([nfl.league_season, nfl.season, nfl.previous_season].filter(Boolean))];
    getAdp(settings, seasons, players)
      .then((result) => !cancelled && setAdp(result))
      .catch(() => !cancelled && setAdp(null));
    return () => {
      cancelled = true;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [adpFormatKey, nfl, players]);

  const refreshNewsRef = useRef<(() => void) | null>(null);
  const refreshNews = useCallback(async (force = false) => {
    setNewsLoading(true);
    try {
      const { items, status } = await getAllNews(force);
      setRawNews(items);
      setNewsStatus(status);
    } finally {
      setNewsLoading(false);
    }
  }, []);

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

  /** Games are being played, so August's draft order no longer describes anything. */
  const seasonUnderway = nfl?.season_type === 'regular' || nfl?.season_type === 'post';
  /**
   * How many games a projection should cover. Before the season that is a full season;
   * once it starts it is the games actually left, because in week 13 nobody cares what a
   * player would do over a fresh seventeen. The trade analyzer always worked this way;
   * the draft board did not, which is why it read like a preseason list in December.
   */
  const horizonGames = nfl?.season_type === 'post'
    ? 1
    : nfl?.season_type === 'regular'
      // Week 14 of an 18-week season has five games left, not four: this week counts.
      ? Math.max(1, LAST_WEEK + 1 - (nfl?.week ?? 1))
      : SEASON_GAMES;
  const adpInUse = !seasonUnderway && !!adp;

  const computedModel = useMemo(
    () => (logs.length && Object.keys(players).length ? projectAll(players, logs, { seasonGames: horizonGames }) : new Map<string, PlayerProjection>()),
    [players, logs, horizonGames],
  );
  const baseModel = hosted?.model ?? computedModel;
  const patched = useMemo(
    () => (live ? applyLiveStatuses(builtPlayers, baseModel, live.statuses) : null),
    [live, builtPlayers, baseModel],
  );
  const model = patched?.model ?? baseModel;
  const viewPlayers = patched?.players ?? builtPlayers;

  const computedHealthy = useMemo(() => {
    if (STATIC_WEB || !logs.length || Object.keys(players).length === 0) return new Map<string, PlayerProjection>();
    const healthy: Record<string, Player> = {};
    for (const [id, p] of Object.entries(players)) healthy[id] = p.injury ? { ...p, injury: null } : p;
    return projectAll(healthy, logs, { seasonGames: horizonGames });
  }, [players, logs, horizonGames]);
  const healthyModel = hosted?.healthy ?? computedHealthy;

  const projectionSource: ProjectionSource =
    model.size >= 100 ? 'model' : sleeperProjections && Object.keys(sleeperProjections.lines).length > 0 ? 'sleeper' : 'estimate';


  /**
   * Weeks ahead in the current window where a player's team has no game.
   *
   * Read from the published schedule, which states it outright. Where the schedule has
   * nothing to say, Sleeper's weekly numbers stand in: it has no row for a player in a
   * week his team is idle, so a missing week means the same thing.
   */
  const byesFor = useCallback(
    (id: string): number[] => {
      const weeks = horizon === 'playoffs' ? PLAYOFF_WEEKS : null;
      // The schedule is the plain answer: his team either has a game that week or it
      // does not. Everything else here is inference from a missing or zero projection.
      //
      // Only byes still to come. The schedule holds the whole season, and a bye in week
      // 5 is not news in December — it is a fact about a game already played, and a
      // badge reading "Bye 5" next to a player you are deciding whether to start is
      // worse than no badge. ESPN's version only ever covered the weeks ahead, so this
      // keeps what the badge has always meant.
      const team = players[id]?.team;
      const scheduled = team ? matchups?.byes?.[team] : undefined;
      if (scheduled?.length) {
        const ahead = scheduled.filter((w) => w >= (matchups?.week ?? 0));
        const window = weeks ? ahead.filter((w) => weeks.includes(w)) : ahead;
        if (window.length) return window;
        if (!weeks) return [];
      }
      const sleeperWeeks = sleeperRos?.byWeek?.[id];
      if (!sleeperWeeks) return [];
      const window = weeks ?? Object.keys(sleeperWeeks).map(Number);
      return window.filter((w) => sleeperWeeks[w] === undefined);
    },
    [matchups, players, sleeperRos, horizon],
  );

  const { ranked, byId } = useMemo(() => {
    const pool = Object.values(viewPlayers);
    /**
     * Sleeper's weekly numbers are PPR. Rescaling off the player's own model
     * line is exact, because the only difference between the presets is what a reception
     * is worth to him.
     */
    const presetScale = (id: string) => {
      const mine = model.get(id);
      if (!mine) return 1;
      const ppr = mine.season.pts_ppr ?? 0;
      const league = pointsFor(mine.season, settings);
      return ppr > 0 && league > 0 ? league / ppr : 1;
    };
    let projOf: (id: string) => number;
    let draftable: Player[];

    if (projectionSource === 'model') {
      // Two projections, averaged across whichever exist. Neither is reliably the better:
      // the model reads this season's role changes well but overrates a player back from
      // injury on six hot games, while Sleeper holds hot-streak veterans closer to earth
      // and was badly late on the same role changes. Averaging beat either alone on every
      // player checked by hand, and anchoring a model to the market is what the published
      // rest-of-season boards do rather than trusting their own numbers outright.
      //
      // This was three until ESPN was removed in December 2026 over its terms. Losing an
      // opinion costs some accuracy, and the accuracy screen is where that shows up.
      projOf = (id) => {
        const parts: number[] = [];
        const mine = model.get(id);
        // Over the fantasy playoffs the model is read per game, times the games he
        // actually has in that window — a bye is a week he scores nothing, not a week
        // scaled down. Over the rest of the season its own total already says this.
        if (mine && horizon === 'playoffs') {
          const byes = byesFor(id).length;
          parts.push(pointsFor(mine.perGame, settings) * Math.max(0, PLAYOFF_WEEKS.length - byes));
        } else if (mine) {
          parts.push(pointsFor(mine.season, settings));
        }
        // Sleeper's weekly projections for the weeks left, added up. Its season-level
        // number is made in the preseason and never revised — in week 14 it still had
        // Matthew Golden down for 170 points on the year, after he had scored 206 — so
        // the share of it that remains is a record of August, not a projection. Fall
        // back to it only out of season, when it is the only thing Sleeper offers.
        const sleeperLine = sleeperRos?.lines[id];
        if (sleeperLine && horizon === 'playoffs') {
          // Their weekly numbers are PPR, so rescale to this league the same way ESPN's
          // are, off the player's own line.
          const weeks = sleeperRos?.byWeek?.[id];
          const sum = weeks ? PLAYOFF_WEEKS.reduce((t, w) => t + (weeks[w] ?? 0), 0) : 0;
          if (sum > 0) parts.push(sum * presetScale(id));
        } else if (sleeperLine) {
          const ros = pointsFor(sleeperLine, settings);
          if (ros > 0) parts.push(ros);
        } else if (!sleeperRos && sleeperProjections?.lines[id]) {
          const ros = pointsFor(sleeperProjections.lines[id], settings) * (horizonGames / SEASON_GAMES);
          if (ros > 0) parts.push(ros);
        }
        if (!parts.length) return 0;
        return parts.reduce((t, v) => t + v, 0) / parts.length;
      };
      draftable = pool.filter((p) => projOf(p.id) > 0);
    } else if (projectionSource === 'sleeper' && sleeperProjections) {
      projOf = (id) => pointsFor(sleeperProjections.lines[id], settings);
      draftable = pool.filter((p) => projOf(p.id) > 0);
    } else {
      // No projections: estimate from Sleeper's rank order within each position.
      const est = new Map<string, number>();
      for (const pos of POSITIONS) {
        pool
          .filter((p) => p.pos === pos && p.rank < 9_999_999)
          .sort((a, b) => a.rank - b.rank)
          .slice(0, 80)
          .forEach((p, i) => est.set(p.id, Math.round(FALLBACK_TOP[pos] * Math.pow(0.965, i))));
      }
      projOf = (id) => est.get(id) ?? 0;
      draftable = pool.filter((p) => est.has(p.id));
    }

    // Preseason ADP is how August drafted, not how today would. Left in during the
    // season it has the computer managers reaching for players whose value has since
    // collapsed and letting this year's breakouts slide, so once games are being played
    // the board and the draft go by rest-of-season value instead.
    const list = rankPlayers(draftable, projOf, settings, adpInUse ? (id) => adp?.entries.get(id) : undefined);
    return { ranked: list, byId: new Map(list.map((p) => [p.id, p])) };
  }, [viewPlayers, model, sleeperProjections, sleeperRos, settings, projectionSource, adp, adpInUse, horizonGames, horizon, byesFor]);

  const startSitResults = useMemo(() => {
    if (!matchups?.available) return new Map<string, StartSitResult>();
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
  }, [matchups, model, viewPlayers, settings]);

  const seasonPoints = useCallback((id: string) => pointsFor(stats?.lines[id], settings), [stats, settings]);
  const weekPoints = useCallback(
    (id: string) => {
      const m = model.get(id);
      return m ? pointsFor(m.week, settings) : null;
    },
    [model, settings],
  );

  const value: DataState = {
    settings, setSettings, nfl, players: viewPlayers, sleeperProjections, stats, model, healthyModel, modelProgress, projectionSource,
    adpYear: adp?.year ?? null,
    adpInUse, ranked, byId, seasonPoints, weekPoints,
    matchups, playerNotes, sleeperRos, horizon, setHorizon,
    horizonWeeks: horizon === 'playoffs' ? PLAYOFF_WEEKS : Array.from({ length: horizonGames }, (_, i) => (nfl?.week ?? 1) + i),
    byesFor, startSitResults, dataUpdatedAt, news, newsByPlayer, newsStatus, newsLoading, refreshNews, loading, error, refresh,
  };
  return <DataContext.Provider value={value}>{children}</DataContext.Provider>;
}

export function useData(): DataState {
  const ctx = useContext(DataContext);
  if (!ctx) throw new Error('useData must be used inside DataProvider');
  return ctx;
}

export function sourceLabel(source: ProjectionSource): string {
  return source === 'model'
    ? 'Fantasy Scout and Sleeper projections averaged'
    : source === 'sleeper'
      ? 'Sleeper projections'
      : 'estimated values';
}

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
  /** Weeks each team has no game, from the published schedule. */
  byes?: Record<string, number[]>;
  /** This season's fixtures with kickoff times, for placing a game in time. */
  schedule?: { week: number; home: string; away: string; kickoff: string | null }[];
}
