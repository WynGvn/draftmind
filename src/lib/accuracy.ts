/**
 * How wrong the projections were.
 *
 * Every fantasy app publishes numbers; almost none of them will tell you how those
 * numbers did. This measures Fantasy Scout against what actually happened, and against
 * ESPN's and Sleeper's projections for the same players in the same week, and publishes
 * the answer whether it flatters the model or not.
 *
 * Nothing here is fed by the user. The build takes a snapshot of what every source
 * projected before a week's games start, and scores it once the results are in.
 */

/**
 * Who made a projection.
 *
 * ESPN stays in this union although nothing produces it any more: weeks scored before
 * December 2026 hold ESPN's numbers, and dropping the name would make that history
 * unreadable rather than make it go away. New weeks carry the model and Sleeper.
 */
export type Source = 'model' | 'espn' | 'sleeper';

/** What each source said about each player, taken before kickoff. */
export interface WeekSnapshot {
  season: number;
  week: number;
  /** When the projections were last updated before the week's first game. */
  takenAt: string;
  /** Player id -> projected PPR points by source. Sources that had no line are absent. */
  players: Record<string, Partial<Record<Source, number>>>;
  /** Frozen once the week's games have started; a frozen snapshot is never rewritten. */
  frozen?: boolean;
}

export interface SourceScore {
  /** Players this source had a line for. */
  n: number;
  /** Mean absolute error, in PPR points. The headline: "typically off by this much". */
  mae: number;
  /** Root mean squared error: like MAE but punishes the badly missed calls. */
  rmse: number;
  /** Mean error: positive means the source projected too high overall. */
  bias: number;
}

export interface WeekScore {
  season: number;
  week: number;
  scoredAt: string;
  /** Players included: everyone a source thought worth starting. */
  n: number;
  overall: Partial<Record<Source, SourceScore>>;
  byPos: Record<string, Partial<Record<Source, SourceScore>>>;
  /**
   * Of the players both the model and that source projected, the share where the model
   * was closer. 0.5 is a coin flip; above it the model won the week.
   */
  modelCloserThan: Partial<Record<Exclude<Source, 'model'>, number>>;
}

/**
 * Players projected below this are not worth scoring.
 *
 * Most of a player file is third-string names nobody starts, all projected near zero
 * and nearly all scoring zero. Including them makes every source look superb and tells
 * a manager nothing, because the question is never "did you know the fourth-string
 * tight end would be quiet".
 */
export const STARTER_POINTS = 5;

function stats(errors: number[]): SourceScore {
  const n = errors.length;
  if (!n) return { n: 0, mae: 0, rmse: 0, bias: 0 };
  let abs = 0, sq = 0, sum = 0;
  for (const e of errors) { abs += Math.abs(e); sq += e * e; sum += e; }
  const r1 = (v: number) => Math.round(v * 100) / 100;
  return { n, mae: r1(abs / n), rmse: r1(Math.sqrt(sq / n)), bias: r1(sum / n) };
}

/**
 * Score one week's snapshot against what the players actually scored.
 *
 * `actual` is every player who recorded a game that week; a player with a projection
 * and no entry did not play, which counts as zero rather than being quietly dropped —
 * missing the fact that somebody sat out is exactly the kind of error that costs a
 * manager a matchup, and a projection that ducks it is not being measured honestly.
 */
export function scoreWeek(
  snap: WeekSnapshot,
  actual: Record<string, number>,
  position: Record<string, string>,
): WeekScore {
  const sources: Source[] = ['model', 'espn', 'sleeper'];
  const errorsBySource = new Map<Source, number[]>(sources.map((s) => [s, []]));
  const errorsByPos = new Map<string, Map<Source, number[]>>();
  let closerEspn = { win: 0, total: 0 };
  let closerSleeper = { win: 0, total: 0 };
  let n = 0;

  for (const [id, lines] of Object.entries(snap.players)) {
    const best = Math.max(...sources.map((s) => lines[s] ?? 0));
    if (best < STARTER_POINTS) continue;
    const real = actual[id] ?? 0;
    n++;
    const pos = position[id] ?? 'UNK';
    if (!errorsByPos.has(pos)) errorsByPos.set(pos, new Map(sources.map((s) => [s, []])));
    for (const s of sources) {
      const proj = lines[s];
      if (proj == null) continue;
      const err = proj - real;
      errorsBySource.get(s)!.push(err);
      errorsByPos.get(pos)!.get(s)!.push(err);
    }
    const mine = lines.model;
    if (mine != null) {
      if (lines.espn != null) {
        closerEspn.total++;
        if (Math.abs(mine - real) < Math.abs(lines.espn - real)) closerEspn.win++;
      }
      if (lines.sleeper != null) {
        closerSleeper.total++;
        if (Math.abs(mine - real) < Math.abs(lines.sleeper - real)) closerSleeper.win++;
      }
    }
  }

  const overall: Partial<Record<Source, SourceScore>> = {};
  for (const s of sources) {
    const e = errorsBySource.get(s)!;
    if (e.length) overall[s] = stats(e);
  }
  const byPos: Record<string, Partial<Record<Source, SourceScore>>> = {};
  for (const [pos, bySource] of errorsByPos) {
    const row: Partial<Record<Source, SourceScore>> = {};
    for (const s of sources) {
      const e = bySource.get(s)!;
      if (e.length) row[s] = stats(e);
    }
    byPos[pos] = row;
  }

  const share = (c: { win: number; total: number }) => (c.total ? Math.round((c.win / c.total) * 1000) / 1000 : undefined);
  const modelCloserThan: WeekScore['modelCloserThan'] = {};
  const vsEspn = share(closerEspn);
  const vsSleeper = share(closerSleeper);
  if (vsEspn != null) modelCloserThan.espn = vsEspn;
  if (vsSleeper != null) modelCloserThan.sleeper = vsSleeper;

  return { season: snap.season, week: snap.week, scoredAt: new Date().toISOString(), n, overall, byPos, modelCloserThan };
}

/** Average of several weeks, weighted by how many players each week scored. */
export function combine(weeks: WeekScore[]): Partial<Record<Source, SourceScore>> {
  const sources: Source[] = ['model', 'espn', 'sleeper'];
  const out: Partial<Record<Source, SourceScore>> = {};
  for (const s of sources) {
    const rows = weeks.map((w) => w.overall[s]).filter((r): r is SourceScore => !!r);
    const n = rows.reduce((a, r) => a + r.n, 0);
    if (!n) continue;
    const r2 = (v: number) => Math.round(v * 100) / 100;
    out[s] = {
      n,
      mae: r2(rows.reduce((a, r) => a + r.mae * r.n, 0) / n),
      // Squared errors average, not the roots.
      rmse: r2(Math.sqrt(rows.reduce((a, r) => a + r.rmse * r.rmse * r.n, 0) / n)),
      bias: r2(rows.reduce((a, r) => a + r.bias * r.n, 0) / n),
    };
  }
  return out;
}
