/**
 * Game-day status from the news. Official injury designations can lag: a player listed
 * Questionable is often reported "active" or "cleared to play" before his listing
 * changes. This reads recent headlines about players who are listed as hurt and, when a
 * headline clearly says he will or won't play, records that update. No app dependencies.
 */
import type { NewsItem } from './newsParse.ts';
import type { Player } from './types.ts';

export interface StatusUpdate {
  playing: boolean;
  /** The headline that says so. */
  text: string;
  source: string;
  url: string;
  at: number;
  /** The official designation before this update. */
  listed: string;
}

// Checked first: phrases that mean he is NOT playing (some contain "to play").
const NOT_PLAYING =
  /\b(ruled out|won'?t play|will not play|not expected to play|unlikely to play|doubtful|inactive|out (?:for|vs\.?|against|this week|sunday|monday|thursday)|placed on (?:ir|injured reserve)|to (?:ir|injured reserve)|season-ending|will miss|to miss|sits out)\b/i;
const PLAYING =
  /\b(will play|expected to play|set to play|plans to play|cleared to play|cleared|is active|active (?:for|vs\.?|against|sunday|monday|thursday)|good to go|will suit up|off (?:the )?injury report|no injury designation|will start|full participant|returns? (?:to|from)|activated)\b/i;

const lastName = (name: string) => name.split(' ').filter((w) => !/^(jr|sr|ii|iii|iv|v)\.?$/i.test(w)).pop() ?? name;

/**
 * For each player with an injury designation, the newest headline (within maxAgeMs and
 * newer than his last listing change, when known) that clearly says he will or won't play.
 */
export function statusFromNews(
  players: Record<string, Player>,
  news: NewsItem[],
  listedAt: Record<string, number | undefined>,
  now = Date.now(),
  maxAgeMs = 36 * 60 * 60 * 1000,
): Map<string, StatusUpdate> {
  const out = new Map<string, StatusUpdate>();
  const newestFirst = [...news].sort((a, b) => b.publishedAt - a.publishedAt);
  for (const item of newestFirst) {
    if (!item.publishedAt || now - item.publishedAt > maxAgeMs) continue;
    for (const id of item.playerIds) {
      const p = players[id];
      if (!p || !p.injury || out.has(id)) continue;
      if ((listedAt[id] ?? 0) > item.publishedAt) continue;
      // Headlines often name several players; only trust one where this player is the subject.
      if (!item.title.toLowerCase().includes(lastName(p.name).toLowerCase())) continue;
      const notPlaying = NOT_PLAYING.test(item.title);
      const playing = !notPlaying && PLAYING.test(item.title);
      if (!notPlaying && !playing) continue;
      out.set(id, { playing, text: item.title, source: item.sourceName, url: item.url, at: item.publishedAt, listed: p.injury });
    }
  }
  return out;
}

/** Players with news updates applied: cleared players lose their tag, ruled-out ones become Out. */
export function applyStatus(players: Record<string, Player>, updates: Map<string, StatusUpdate>): Record<string, Player> {
  const out: Record<string, Player> = { ...players };
  for (const [id, u] of updates) {
    const p = players[id];
    if (!p) continue;
    out[id] = { ...p, injury: u.playing ? null : 'Out', update: u };
  }
  return out;
}
