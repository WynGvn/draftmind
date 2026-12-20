/**
 * What a pickup is actually worth, in the only currency that matters.
 *
 * "+2.3 proj pts" is a number almost nobody can price. Is that worth a claim? Worth
 * dropping a bench stash for? The honest answer is a win total, and there is a
 * published model that gets there: a 12-team half-PPR team scores about 112.4 a week
 * with a standard deviation of about 21.6, so your chance of winning a given week is
 * the chance your opponent lands below your score.
 *
 * Add `gain` points a week and that probability moves from a coin flip to Phi(gain/SD).
 * Multiply the difference by the weeks left and you have the thing a manager can
 * actually weigh.
 *
 * Two honest limits. The spread is calibrated to 12-team half-PPR; a different league
 * size or scoring moves it, so this is an estimate and is presented as one. And it
 * compares your improved score against an average opponent rather than simulating both
 * sides, which is the published model's own simplification, not a refinement of it.
 */

/** Points a week a 12-team half-PPR team scores, give or take. */
export const WEEKLY_SD = 21.62;

/** Abramowitz & Stegun 7.1.26: good to about 1.5e-7, far past what this needs. */
function erf(x: number): number {
  const sign = x < 0 ? -1 : 1;
  const a = Math.abs(x);
  const t = 1 / (1 + 0.3275911 * a);
  const y = 1 - ((((1.061405429 * t - 1.453152027) * t + 1.421413741) * t - 0.284496736) * t + 0.254829592) * t * Math.exp(-a * a);
  return sign * y;
}

/** Probability a normal variable lands below `z` standard deviations. */
export function phi(z: number): number {
  return 0.5 * (1 + erf(z / Math.SQRT2));
}

/** The chance of winning a week, for a team scoring `edge` points above average. */
export function weekWinChance(edge: number, sd = WEEKLY_SD): number {
  return phi(edge / sd);
}

/**
 * Extra wins from carrying `gain` more points a week for `weeks` weeks.
 *
 * Rounded to a tenth, because the model does not support a second decimal and printing
 * one would claim a precision it has not got.
 */
export function winsAdded(gain: number, weeks: number, sd = WEEKLY_SD): number {
  if (weeks <= 0) return 0;
  return Math.round((weekWinChance(gain, sd) - 0.5) * weeks * 10) / 10;
}

/**
 * The same number said in English.
 *
 * A manager deciding whether to burn a claim wants to know what it buys, and "+2.4
 * points a week" is not an answer anybody can price. Wins are. Where the gain is too
 * small to move a win, this says so plainly instead of printing a confident 0.0.
 */
export function worthIt(gain: number, weeksLeft: number): string {
  if (weeksLeft <= 0) return 'The season is over — nothing left to gain.';
  const wins = winsAdded(gain, weeksLeft);
  const span = `over the ${weeksLeft} week${weeksLeft === 1 ? '' : 's'} left`;
  if (wins < 0.1) return `Worth under a tenth of a win ${span} — a marginal claim.`;
  return `Worth about +${wins.toFixed(1)} win${wins === 1 ? '' : 's'} ${span}.`;
}
