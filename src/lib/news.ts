import { cached } from './cache';
import { getNews as getEspnNews } from './espn';
import { NEWS_SOURCES, sourcesFor, type NewsSource } from './newsSources';
import { parseFeed, type NewsItem } from './newsParse';
import type { LeagueDef } from './sports';
import { STATIC_WEB, staticJson } from './staticData';

export interface SourceStatus {
  source: NewsSource;
  ok: boolean;
  count: number;
}

const FRESH_MS = 15 * 60 * 1000;

async function loadSource(source: NewsSource, force: boolean): Promise<NewsItem[]> {
  return cached(
    `news-${source.id}`,
    FRESH_MS,
    async () => {
      const controller = new AbortController();
      const timer = setTimeout(() => controller.abort(), 12_000);
      try {
        const res = await fetch(source.url, {
          signal: controller.signal,
          headers: { accept: 'application/rss+xml, application/atom+xml, application/xml, text/xml' },
        });
        if (!res.ok) throw new Error(`${source.name}: ${res.status}`);
        const items = parseFeed(await res.text(), source.id, source.name);
        if (items.length === 0) throw new Error(`${source.name}: no articles`);
        return items;
      } finally {
        clearTimeout(timer);
      }
    },
    force,
  );
}

/** ESPN's own league news, which arrives as JSON with the players each story is about. */
function espnSource(league: LeagueDef): NewsSource {
  return {
    id: `espn-${league.id}`,
    name: `ESPN ${league.name}`,
    url: `https://www.espn.com/${league.espn[0]}/`,
    kind: 'news',
  };
}

/**
 * Every source for the chosen league, fetched in parallel. A source that fails is
 * skipped and reported, so one dead feed never costs the user the rest of the news.
 */
export async function getAllNews(league: LeagueDef, force = false): Promise<{ items: NewsItem[]; status: SourceStatus[] }> {
  if (STATIC_WEB && league.id === 'nfl') {
    const data = await staticJson<{ items: NewsItem[]; status: { id: string; ok: boolean; count: number }[] }>('news.json');
    return {
      items: data.items,
      status: data.status
        .map((s) => ({ source: NEWS_SOURCES.find((x) => x.id === s.id)!, ok: s.ok, count: s.count }))
        .filter((s) => s.source),
    };
  }

  const feeds = sourcesFor(league);
  const jobs: Promise<{ source: NewsSource; items: NewsItem[]; ok: boolean }>[] = feeds.map(async (source) => {
    try {
      return { source, items: await loadSource(source, force), ok: true };
    } catch {
      return { source, items: [] as NewsItem[], ok: false };
    }
  });

  // Outside the NFL, ESPN's league news is the source that always covers the league.
  if (league.id !== 'nfl') {
    const source = espnSource(league);
    jobs.unshift(
      (async () => {
        try {
          return { source, items: await getEspnNews(league, force), ok: true };
        } catch {
          return { source, items: [] as NewsItem[], ok: false };
        }
      })(),
    );
  }

  const results = await Promise.all(jobs);
  return {
    items: results.flatMap((r) => r.items),
    status: results.map((r) => ({ source: r.source, ok: r.ok, count: r.items.length })),
  };
}
