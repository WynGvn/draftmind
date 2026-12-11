/**
 * Names, stripped to what two sources are likely to agree on.
 *
 * One feed writes "Marvin Harrison Jr." where another writes "Marvin Harrison", and
 * accents, punctuation and generational suffixes are where almost every failed match
 * lives. Lower-cased, de-accented and stripped of both, the two usually meet.
 *
 * This lived in the ESPN fantasy parser until that was removed. It was never about
 * ESPN: every sport in this app joins one source's names onto another's.
 */
export function normalizeName(name: string): string {
  return name
    .toLowerCase()
    .normalize('NFD')
    .replace(/[̀-ͯ]/g, '')
    .replace(/\b(jr|sr|ii|iii|iv|v)\b/g, '')
    .replace(/[^a-z ]/g, '')
    .replace(/\s+/g, ' ')
    .trim();
}
