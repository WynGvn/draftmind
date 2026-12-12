/**
 * A game, play by play, as something you can watch rather than read.
 *
 * The play descriptions in the data are NFL gamebook text — accurate, complete and
 * written for a statistician: "(12:14) (Shotgun) 8-K.Cousins pass deep left to
 * 3-J.Addison to NE 21 for 23 yards (7-C.Davis)." A list of those is a transcript, not
 * a game. What makes a drive legible is seeing where the ball was and how far it went,
 * which the data also carries exactly, in `yardline_100`.
 *
 * So this module turns each play into two things: a position on the field, for drawing,
 * and a short line naming who did what to whom, for reading. The gamebook text is kept
 * underneath for anyone who wants the full detail.
 *
 * Source: nflverse play-by-play, CC BY 4.0. It is published after games rather than
 * during them, so this shows a game that has been played, not one in progress.
 */

export interface Play {
  id: number;
  /** 1-4, or 5 for overtime. */
  qtr: number;
  /** Clock at the snap, "12:14". */
  clock: string;
  /** Team with the ball. */
  team: string | null;
  down: number | null;
  toGo: number | null;
  /** Yards from the opponent's goal line at the snap: 75 means his own 25. */
  yardsToGoal: number | null;
  yards: number;
  kind: string;
  /** The gamebook sentence. */
  text: string;
  scoring: 'touchdown' | 'field-goal' | null;
  turnover: 'interception' | 'fumble' | null;
  passer: string | null;
  receiver: string | null;
  rusher: string | null;
  intercepter: string | null;
  /** Punts and kickoffs: how far the kick travelled, and how far it came back. */
  kickYards: number | null;
  returnYards: number | null;
  returner: string | null;
  /**
   * Where the ball finished, in yards from this team's own goal line, read off the
   * following play rather than worked out.
   *
   * Set for kicks and turnovers, where arithmetic cannot get there: a kickoff's
   * `posteam` is the receiving team, an interception's return is credited to nobody in
   * the yardage column, and a touchback is placed by a rule that changes between
   * seasons. The next snap's field position is the league's own answer to all three.
   */
  endsAt: number | null;
  /** A pass that was caught. The intended receiver is named either way, so this decides. */
  complete: boolean | null;
  sacked: boolean;
}

export interface GameMeta {
  id: string;
  week: number;
  home: string;
  away: string;
  homeScore: number | null;
  awayScore: number | null;
  date: string | null;
}

/** Where a play starts and ends, as a fraction of the field from the offense's own goal line. */
export interface FieldSpan {
  /** 0 at the offense's own goal line, 1 at the opponent's. */
  from: number;
  to: number;
  /** True when the play lost ground, so it can be drawn differently. */
  backwards: boolean;
  /**
   * Kicks only: where the ball came down, between `from` and `to`.
   *
   * A kick is two journeys, not one — the ball goes one way and the returner brings it
   * back the other — so drawing it as a single arrow from the kicking team's spot puts
   * it in the wrong place by the length of the return.
   */
  landed?: number;
}

/**
 * The stretch of field a play covers.
 *
 * `yardsToGoal` counts down toward the opponent's end zone, so the offense always moves
 * left to right here whichever way they are really facing. That is a deliberate lie:
 * drawing the true direction would mean the picture flips at half-time and between
 * possessions, and nobody reading it cares which way the stadium points.
 */
export function fieldSpan(play: Play): FieldSpan | null {
  if (play.yardsToGoal == null) return null;
  const start = 100 - play.yardsToGoal;
  const clamp = (n: number) => Math.max(0, Math.min(100, n));

  if ((play.kind === 'punt' || play.kind === 'kickoff') && play.kickYards != null) {
    // A punt is charged to the kicking team, so the ball flies forwards. A kickoff is
    // charged to the *receiving* team, so the very same column means the ball flies
    // backwards, toward the goal they are defending. Getting this the wrong way round
    // draws every kickoff at the wrong end of the field.
    const kicking = play.kind === 'punt';
    const landed = clamp(kicking ? start + play.kickYards : start - play.kickYards);
    const ret = play.returnYards ?? 0;
    const back = play.endsAt ?? clamp(kicking ? landed - ret : landed + ret);
    return { from: start / 100, to: back / 100, backwards: false, landed: landed / 100 };
  }

  if (play.turnover) {
    // The pass or run gained nothing; the ball moved because the other side carried it.
    return { from: start / 100, to: (play.endsAt ?? start) / 100, backwards: false };
  }

  const end = play.endsAt ?? clamp(start + play.yards);
  return { from: start / 100, to: end / 100, backwards: play.yards < 0 };
}

/**
 * "1st & 10 at MIN 25", the way it would be said aloud.
 *
 * Both team names are needed, not just one: a spot inside the offense's own half is
 * named after them, and a spot in the other half after whoever they are playing.
 */
export function situation(play: Play, home: string, away: string): string | null {
  if (play.down == null || play.yardsToGoal == null) return null;
  const ordinal = ['', '1st', '2nd', '3rd', '4th'][play.down] ?? `${play.down}th`;
  const yard = play.yardsToGoal > 50 ? 100 - play.yardsToGoal : play.yardsToGoal;
  const side = play.yardsToGoal > 50 ? (play.team ?? '') : play.team === home ? away : home;
  const spot = play.yardsToGoal === 50 ? 'the 50' : `${side} ${yard}`.trim();
  const distance = play.toGo != null && play.toGo >= play.yardsToGoal ? 'goal' : play.toGo;
  return `${ordinal} & ${distance} at ${spot}`;
}

/**
 * One line saying who did what.
 *
 * Deliberately not a rewrite of the gamebook sentence, which is already correct and
 * sits underneath. This is the version you can read at a glance down a list of sixty
 * plays: the two or three names that matter and the number.
 */
export function playSummary(play: Play): string {
  const yards = (n: number) => `${n > 0 ? '+' : ''}${n} yd${Math.abs(n) === 1 ? '' : 's'}`;

  if (play.turnover === 'interception') {
    const by = play.intercepter ? ` by ${play.intercepter}` : '';
    return `Intercepted${by}${play.passer ? ` off ${play.passer}` : ''}`;
  }
  if (play.turnover === 'fumble') return `Fumble lost${play.rusher ? ` by ${play.rusher}` : ''}`;
  if (play.scoring === 'field-goal') return `Field goal, ${play.yards ? `${play.yards} yds` : 'good'}`;

  const score = play.scoring === 'touchdown' ? ' — touchdown' : '';
  // A sack is filed as a pass play with the quarterback as the passer, so it has to be
  // caught before the pass branches, or it reads as a throw that went nowhere.
  if (play.sacked) return `${play.passer ?? 'QB'} sacked, ${yards(play.yards)}`;
  // The intended receiver is named on an incompletion too, so the completion flag is the
  // only thing separating "caught it" from "threw at him". Going by the receiver's name
  // turns every incompletion into a nought-yard catch.
  if (play.kind === 'pass' && play.complete === false) {
    return play.receiver ? `${play.passer ?? 'Pass'} incomplete to ${play.receiver}` : `${play.passer ?? 'Pass'} incomplete`;
  }
  if (play.passer && play.receiver) return `${play.passer} → ${play.receiver}, ${yards(play.yards)}${score}`;
  if (play.passer && play.kind === 'pass') return `${play.passer} incomplete`;
  if (play.rusher) return `${play.rusher} ${yards(play.yards)}${score}`;

  if (play.kind === 'punt' || play.kind === 'kickoff') {
    const what = play.kind === 'punt' ? 'Punt' : 'Kickoff';
    const kick = play.kickYards ? `${what} ${play.kickYards} yds` : what;
    if (play.returner && play.returnYards) return `${kick}, ${play.returner} back ${play.returnYards}`;
    return kick;
  }

  switch (play.kind) {
    case 'extra_point': return 'Extra point';
    case 'no_play': return 'Penalty';
    case 'qb_kneel': return 'Kneel';
    case 'qb_spike': return 'Spike';
    default: return play.kind ? play.kind.replace(/_/g, ' ') : 'Play';
  }
}

/** Plays grouped into drives: a new drive starts when possession changes. */
export function drives(plays: Play[]): { team: string | null; plays: Play[] }[] {
  const out: { team: string | null; plays: Play[] }[] = [];
  for (const play of plays) {
    // Kickoffs belong to the kicking team but read as the start of the receiving
    // team's drive, so they are left to open whichever drive follows them.
    const last = out[out.length - 1];
    if (!last || (play.team && last.team && play.team !== last.team)) {
      out.push({ team: play.team, plays: [play] });
    } else {
      last.plays.push(play);
      if (!last.team) last.team = play.team;
    }
  }
  return out;
}
