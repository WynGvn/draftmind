/**
 * Whether a player's designation means he will not play.
 *
 * Fantasy sites use a short vocabulary of statuses, and only some of them actually
 * rule a man out. Questionable is the loud one and the least decisive — most
 * questionable players suit up — so it is deliberately not here. The rest are the
 * designations under which nobody starts him.
 */
const CANNOT_PLAY = new Set(['out', 'ir', 'injured reserve', 'pup', 'sus', 'suspended', 'na', 'dnr', 'doubtful', 'cov']);

export function cannotPlay(injury: string | null | undefined): boolean {
  if (!injury) return false;
  return CANNOT_PLAY.has(injury.trim().toLowerCase());
}
