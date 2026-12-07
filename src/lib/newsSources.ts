/**
 * News feeds the app reads. Add or remove sources here.
 *
 * The app shows each article's headline and summary exactly as the feed provides them,
 * credits the source, and opens the full article on the source's own site. It never
 * copies article text into the app.
 *
 * Before a public or paid release, check each source's feed terms. ESPN, for example,
 * allows its feeds in news aggregators but not with ads placed in its content or with
 * its headlines, summaries or links changed. Some team and blog feeds are personal-use only.
 * Feeds marked "unverified" weren't confirmed when this list was made; a feed that
 * fails is simply skipped (see the News sources card on the My League tab).
 *
 * Each league outside the NFL carries its own feeds in src/lib/sports.ts, and also gets
 * ESPN's league news, which tags the players every article is about.
 */
import type { LeagueDef } from './sports';

export interface NewsSource {
  id: string;
  name: string;
  url: string;
  kind: 'news' | 'fantasy';
}

/** The NFL feeds. */
export const NEWS_SOURCES: NewsSource[] = [
  { id: 'espn', name: 'ESPN', url: 'https://www.espn.com/espn/rss/nfl/news', kind: 'news' },
  { id: 'athletic', name: 'The Athletic', url: 'https://www.nytimes.com/athletic/rss/nfl/', kind: 'news' },
  { id: 'sbnation', name: 'SB Nation', url: 'https://www.sbnation.com/rss/nfl/index.xml', kind: 'news' },
  { id: 'cbs', name: 'CBS Sports', url: 'https://www.cbssports.com/rss/headlines/nfl/', kind: 'news' }, // unverified
  { id: 'pft', name: 'Pro Football Talk', url: 'https://profootballtalk.nbcsports.com/feed/', kind: 'news' }, // unverified
  { id: 'pff', name: 'PFF', url: 'https://www.pff.com/feed', kind: 'fantasy' },
  { id: 'fftoday', name: 'FFToday', url: 'https://www.fftoday.com/rss/news.xml', kind: 'fantasy' },
  { id: 'rotoviz', name: 'RotoViz', url: 'https://www.rotoviz.com/feed', kind: 'fantasy' },
  { id: 'playerprofiler', name: 'PlayerProfiler', url: 'https://www.playerprofiler.com/feed', kind: 'fantasy' },
  { id: 'dlf', name: 'Dynasty League Football', url: 'https://dynastyleaguefootball.com/feed', kind: 'fantasy' },
  { id: 'rotoballer', name: 'RotoBaller', url: 'https://www.rotoballer.com/category/nfl/feed', kind: 'fantasy' }, // unverified
  { id: 'walterpicks', name: 'WalterPicks', url: 'https://walterpicks.beehiiv.com/feed', kind: 'fantasy' }, // unverified
];

/** Every RSS feed the app should read for one league. */
export function sourcesFor(league: LeagueDef): NewsSource[] {
  return league.id === 'nfl' ? NEWS_SOURCES : league.feeds;
}

/**
 * Sources without a feed the app may use: shown as "More on…" links on player pages.
 * FantasyPros' player news is only available to apps through a personal-use API.
 */
export function moreLinks(name: string, league: LeagueDef): { label: string; url: string }[] {
  const slug = name
    .toLowerCase()
    .normalize('NFD')
    .replace(/[̀-ͯ]/g, '')
    .replace(/['.]/g, '')
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-|-$/g, '');
  const search = encodeURIComponent(name);
  const withLeague = encodeURIComponent(`${name} ${league.name}`);
  const espn = { label: 'ESPN', url: `https://www.espn.com/search/_/q/${search}` };
  if (league.id === 'nfl') {
    return [
      { label: 'FantasyPros', url: `https://www.fantasypros.com/nfl/news/${slug}.php` },
      espn,
      { label: 'WalterPicks', url: `https://www.google.com/search?q=${search}+WalterPicks` },
    ];
  }
  return [
    espn,
    league.sport === 'soccer'
      ? { label: 'Fantasy scouting', url: `https://www.google.com/search?q=${withLeague}+fantasy` }
      : { label: 'RotoBaller', url: `https://www.google.com/search?q=${withLeague}+rotoballer` },
    { label: 'Latest news', url: `https://news.google.com/search?q=${withLeague}` },
  ];
}
