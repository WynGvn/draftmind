/**
 * Reading a roster out of a screenshot.
 *
 * Text that came from a picture is not text that was typed. A player's name arrives with
 * a zero for an O, an l for an I, an apostrophe dropped, a surname split across a line
 * break, and surrounded by whatever else was on screen: position, team, a bye week, a
 * projection, "FLEX", "Q". Matching that against a list of names by equality finds
 * almost nothing, which is why this does not try.
 *
 * Instead a line is scored against every player, and the best scorer wins if it is good
 * enough and clearly ahead of the runner-up. The runner-up test is the important one: a
 * roster is full of surnames that nearly match other players — Bachmeier reads as his
 * brother, Harrison as his father — and a near-tie means the picture did not actually
 * say which one.
 */

export interface Candidate {
  id: string;
  name: string;
  pos?: string | null;
  team?: string | null;
}

export interface ScanResult {
  ids: string[];
  /** Lines that looked like a player but matched nobody, for showing back to the reader. */
  unmatched: string[];
}

/** Lowercase, unaccented, punctuation gone, single spaces. */
export function normalize(s: string): string {
  return s
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replace(/[^a-z0-9\s]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

const SUFFIX = /\b(jr|sr|ii|iii|iv|v)\b/g;

/** Edit distance, abandoned once it passes `max` — the answer is only needed when small. */
export function editDistance(a: string, b: string, max = 3): number {
  if (a === b) return 0;
  if (Math.abs(a.length - b.length) > max) return max + 1;
  let prev = Array.from({ length: b.length + 1 }, (_, i) => i);
  for (let i = 1; i <= a.length; i++) {
    const row = [i];
    let best = i;
    for (let j = 1; j <= b.length; j++) {
      const cost = a[i - 1] === b[j - 1] ? 0 : 1;
      const v = Math.min(prev[j] + 1, row[j - 1] + 1, prev[j - 1] + cost);
      row.push(v);
      if (v < best) best = v;
    }
    if (best > max) return max + 1;
    prev = row;
  }
  return prev[b.length];
}

/** How many edits a word of this length may absorb before it is a different word. */
function tolerance(len: number): number {
  if (len <= 4) return 0;
  if (len <= 6) return 1;
  if (len <= 10) return 2;
  return 3;
}

const STOP = new Set([
  'qb', 'rb', 'wr', 'te', 'k', 'def', 'dst', 'flex', 'bn', 'bench', 'ir', 'start', 'sit',
  'bye', 'proj', 'pts', 'total', 'opp', 'vs', 'at', 'final', 'q', 'questionable', 'out',
  'doubtful', 'probable', 'starters', 'roster', 'my', 'team', 'points', 'week', 'rank',
]);

/** The words on a line that could be part of somebody's name. */
function wordsOf(line: string): string[] {
  return normalize(line)
    .replace(SUFFIX, ' ')
    .split(' ')
    .filter((w) => w.length > 1 && !STOP.has(w) && !/^\d+$/.test(w));
}

/**
 * Score one line against one player: 0 when it cannot be him, higher when it fits.
 *
 * Surname carries the match because it is the distinctive half; the forename and the
 * team only confirm it. A line that has the surname and nothing else contradicting it
 * is accepted, since screenshots do crop forenames, but it scores below a full match.
 */
export function scoreLine(words: string[], player: Candidate): number {
  const parts = normalize(player.name).replace(SUFFIX, ' ').split(' ').filter(Boolean);
  if (!parts.length) return 0;
  const surname = parts[parts.length - 1];
  const forename = parts.length > 1 ? parts[0] : null;

  let surnameHit = 0;
  for (const w of words) {
    const d = editDistance(w, surname, tolerance(surname.length));
    if (d <= tolerance(surname.length)) {
      surnameHit = Math.max(surnameHit, d === 0 ? 3 : 2);
    }
  }
  if (!surnameHit) return 0;

  let score = surnameHit;
  if (forename) {
    for (const w of words) {
      if (w === forename) { score += 3; break; }
      if (editDistance(w, forename, tolerance(forename.length)) <= tolerance(forename.length)) { score += 2; break; }
      // Screenshots abbreviate: "B. Robinson".
      if (w.length === 1 && w === forename[0]) { score += 1; break; }
    }
  }
  const team = player.team ? normalize(player.team) : null;
  if (team && words.includes(team)) score += 1;
  return score;
}

/**
 * Find the players named in text pulled out of a screenshot.
 *
 * `minScore` is deliberately above a bare surname match plus nothing: a lone fuzzy
 * surname is how a brother, a father or an unrelated namesake gets onto the roster.
 */
export function scanRoster(text: string, pool: Candidate[], minScore = 4): ScanResult {
  const ids: string[] = [];
  const unmatched: string[] = [];
  const taken = new Set<string>();

  for (const rawLine of text.split(/\r?\n/)) {
    const words = wordsOf(rawLine);
    if (words.length === 0) continue;

    let best: { player: Candidate; score: number } | null = null;
    let runnerUp = 0;
    for (const player of pool) {
      if (taken.has(player.id)) continue;
      const score = scoreLine(words, player);
      if (!score) continue;
      if (!best || score > best.score) {
        if (best) runnerUp = best.score;
        best = { player, score };
      } else if (score > runnerUp) {
        runnerUp = score;
      }
    }

    // A near-tie means the picture did not say which man it was.
    if (best && best.score >= minScore && best.score > runnerUp) {
      ids.push(best.player.id);
      taken.add(best.player.id);
    } else if (words.some((w) => w.length > 3)) {
      unmatched.push(rawLine.trim());
    }
  }
  return { ids, unmatched };
}
