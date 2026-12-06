import { cached } from './cache';
import { NEWS_SOURCES, type NewsSource } from './newsSources';
import { parseFeed, type NewsItem } from './newsParse';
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

/** Fetches every source in parallel; a source that fails is skipped and reported. */
export async function getAllNews(force = false): Promise<{ items: NewsItem[]; status: SourceStatus[] }> {
  if (STATIC_WEB) {
    const data = await staticJson<{ items: NewsItem[]; status: { id: string; ok: boolean; count: number }[] }>('news.json');
    return {
      items: data.items,
      status: data.status
        .map((s) => ({ source: NEWS_SOURCES.find((x) => x.id === s.id)!, ok: s.ok, count: s.count }))
        .filter((s) => s.source),
    };
  }
  const results = await Promise.all(
    NEWS_SOURCES.map(async (source) => {
      try {
        const items = await loadSource(source, force);
        return { source, items, ok: true };
      } catch {
        return { source, items: [] as NewsItem[], ok: false };
      }
    }),
  );
  return {
    items: results.flatMap((r) => r.items),
    status: results.map((r) => ({ source: r.source, ok: r.ok, count: r.items.length })),
  };
}
