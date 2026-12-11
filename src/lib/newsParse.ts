/**
 * RSS/Atom parsing and matching articles to players. No app dependencies, so it is
 * testable in Node.
 */
import type { Player } from './types.ts';

export interface NewsItem {
  id: string;
  sourceId: string;
  sourceName: string;
  title: string;
  summary: string;
  url: string;
  /** Milliseconds since epoch; 0 when the feed gave no date. */
  publishedAt: number;
  /** Sleeper ids of players the article mentions. */
  playerIds: string[];
}

const ENTITIES: Record<string, string> = {
  amp: '&', lt: '<', gt: '>', quot: '"', apos: "'", nbsp: ' ', rsquo: '’', lsquo: '‘', ldquo: '“', rdquo: '”',
  hellip: '…', mdash: '—', ndash: '–',
};

export function decodeEntities(text: string): string {
  return text.replace(/&(#x[0-9a-f]+|#\d+|[a-z]+);/gi, (m, code: string) => {
    if (code[0] === '#') {
      const n = code[1] === 'x' || code[1] === 'X' ? parseInt(code.slice(2), 16) : parseInt(code.slice(1), 10);
      return Number.isFinite(n) ? String.fromCodePoint(n) : m;
    }
    return ENTITIES[code.toLowerCase()] ?? m;
  });
}

function unwrapCdata(text: string): string {
  return text.replace(/<!\[CDATA\[([\s\S]*?)\]\]>/g, '$1');
}

/** Removes markup only; the words themselves are left as the publisher wrote them. */
function plainText(html: string): string {
  return decodeEntities(unwrapCdata(html).replace(/<[^>]+>/g, ' ').replace(/&lt;[^&]*&gt;/g, ' '))
    .replace(/\s+/g, ' ')
    .trim();
}

function tag(block: string, names: string[]): string {
  for (const name of names) {
    const m = block.match(new RegExp(`<${name}(?:\\s[^>]*)?>([\\s\\S]*?)</${name}>`, 'i'));
    if (m) return m[1];
  }
  return '';
}

function link(block: string): string {
  const atom = block.match(/<link\b[^>]*\brel=["']alternate["'][^>]*\bhref=["']([^"']+)["']/i) ?? block.match(/<link\b[^>]*\bhref=["']([^"']+)["']/i);
  if (atom) return decodeEntities(atom[1]);
  const rss = plainText(tag(block, ['link']));
  if (rss) return rss;
  const guid = plainText(tag(block, ['guid', 'id']));
  return /^https?:\/\//.test(guid) ? guid : '';
}

/**
 * How much of a feed's description to keep.
 *
 * A headline, a snippet and a link to the publisher is what a feed is for. Storing the
 * whole description is something else: these summaries are published in a data file
 * anyone can download, and some feeds put several paragraphs of a writer's own analysis
 * in that field. At 280 characters a reader gets enough to decide whether to click, and
 * the publisher keeps the article.
 */
const SUMMARY_CHARS = 280;

/** A snippet of the description, cut at a word rather than mid-syllable. */
export function snippet(text: string, limit = SUMMARY_CHARS): string {
  const clean = text.trim();
  if (clean.length <= limit) return clean;
  const cut = clean.slice(0, limit);
  const lastSpace = cut.lastIndexOf(' ');
  return `${(lastSpace > limit * 0.6 ? cut.slice(0, lastSpace) : cut).trimEnd()}…`;
}

/** Parses an RSS 2.0 or Atom feed into items (players not matched yet). */
export function parseFeed(xml: string, sourceId: string, sourceName: string): NewsItem[] {
  const blocks = xml.match(/<item\b[\s\S]*?<\/item>/gi) ?? xml.match(/<entry\b[\s\S]*?<\/entry>/gi) ?? [];
  const items: NewsItem[] = [];
  for (const block of blocks) {
    const title = plainText(tag(block, ['title']));
    const url = link(block);
    if (!title || !/^https?:\/\//.test(url)) continue;
    const date = plainText(tag(block, ['pubDate', 'published', 'updated', 'dc:date']));
    const parsed = date ? Date.parse(date) : NaN;
    items.push({
      id: `${sourceId}:${url}`,
      sourceId,
      sourceName,
      title,
      summary: snippet(plainText(tag(block, ['description', 'summary']))),
      url,
      publishedAt: Number.isFinite(parsed) ? parsed : 0,
      playerIds: [],
    });
  }
  return items;
}

// ---------- Player matching ----------

/** Lowercase, no accents, apostrophes and periods dropped, other punctuation as spaces. */
export function normalizeText(text: string): string {
  return ` ${text
    .toLowerCase()
    .normalize('NFD')
    .replace(/[̀-ͯ]/g, '')
    .replace(/[’'.]/g, '')
    .replace(/[^a-z0-9]+/g, ' ')
    .trim()} `;
}

export interface NameIndex {
  /** Normalized full name (padded with spaces) → player id. */
  names: Map<string, string>;
}

/**
 * Full names of fantasy-relevant players (defenses excluded). Last names alone are never
 * matched, which avoids most false hits ("Chase" the verb, two players named Williams).
 * When two players share a full name, the more relevant one wins.
 */
export function buildNameIndex(players: Record<string, Player>): NameIndex {
  const names = new Map<string, string>();
  for (const p of Object.values(players)) {
    if (p.pos === 'DEF' || !p.team) continue;
    const base = normalizeText(p.name).replace(/ (jr|sr|ii|iii|iv|v) $/, ' ');
    if (base.trim().split(' ').length < 2) continue;
    const existing = names.get(base);
    if (!existing || players[existing].rank > p.rank) names.set(base, p.id);
  }
  return { names };
}

export function matchPlayers(text: string, index: NameIndex): string[] {
  const hay = normalizeText(text);
  const found = new Set<string>();
  for (const [name, id] of index.names) {
    if (hay.includes(name)) found.add(id);
  }
  return [...found];
}

/** Matches players in each item, removes duplicate stories, newest first. */
export function organize(items: NewsItem[], index: NameIndex): NewsItem[] {
  const seen = new Set<string>();
  const out: NewsItem[] = [];
  for (const item of [...items].sort((a, b) => b.publishedAt - a.publishedAt)) {
    const key = normalizeText(item.title);
    if (seen.has(item.url) || seen.has(key)) continue;
    seen.add(item.url);
    seen.add(key);
    out.push({ ...item, playerIds: matchPlayers(`${item.title} ${item.summary}`, index) });
  }
  return out;
}

export function byPlayer(items: NewsItem[]): Map<string, NewsItem[]> {
  const map = new Map<string, NewsItem[]>();
  for (const item of items) {
    for (const id of item.playerIds) {
      const list = map.get(id) ?? [];
      list.push(item);
      map.set(id, list);
    }
  }
  return map;
}

export function timeAgo(ms: number, now = Date.now()): string {
  if (!ms) return '';
  const mins = Math.max(0, Math.round((now - ms) / 60000));
  if (mins < 60) return `${mins}m ago`;
  const hours = Math.round(mins / 60);
  if (hours < 24) return `${hours}h ago`;
  const days = Math.round(hours / 24);
  return days < 30 ? `${days}d ago` : new Date(ms).toLocaleDateString();
}
