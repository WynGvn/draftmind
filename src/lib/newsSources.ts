/**
 * News feeds the app reads. Add or remove sources here.
 *
 * The app shows each article's headline, a snippet of its summary and the source's
 * name, and sends the reader to the publisher's own site for the rest. It never copies
 * article text, and summaries are cut to 280 characters before they are stored — the
 * data file is public, and a few of these feeds put whole paragraphs of a writer's
 * analysis in the description field.
 *
 * Four feeds were removed in December 2026 after the build logged what they were
 * actually returning: RotoViz and Dynasty League Football answered 403, which is a
 * publisher's server declining to be read and the clearest no there is; WalterPicks
 * answered 404; and ESPN's returned nothing at all. Polling any of them again would be
 * both pointless and rude.
 *
 * Three more were removed after reading their terms rather than their status codes:
 *
 * - The Athletic, served from nytimes.com. The NYT terms cover RSS feeds by name, limit
 *   the content to personal and non-commercial use, and prohibit caching or archiving it
 *   except by a search engine's spiders. There is also precedent that is hard to ignore
 *   for an app heading to the App Store: the NYT told Apple that the Pulse News Reader
 *   app made commercial use of their RSS feed in violation of those terms, and Apple
 *   blocked the app.
 * - RotoBaller, whose terms forbid reproducing, republishing, storing or transmitting
 *   their content. This app stores a summary of every item in a public file.
 * - PlayerProfiler, whose terms forbid aggregating, repurposing or republishing their
 *   content, and separately forbid using it to build a competing content service.
 *
 * Feeds marked "unverified" have terms whose operative clause nobody has read yet. That
 * is a tolerable risk while the app is free; it is not once it charges, because almost
 * every publisher's licence turns on exactly that word. Before the membership ships,
 * either these are verified one by one or the news feature stops storing other people's
 * words and keeps only a headline and a link. See SOURCES.md.
 */
export interface NewsSource {
  id: string;
  name: string;
  url: string;
  kind: 'news' | 'fantasy';
}

export const NEWS_SOURCES: NewsSource[] = [
  { id: 'sbnation', name: 'SB Nation', url: 'https://www.sbnation.com/rss/nfl/index.xml', kind: 'news' },
  { id: 'cbs', name: 'CBS Sports', url: 'https://www.cbssports.com/rss/headlines/nfl/', kind: 'news' }, // unverified
  { id: 'pft', name: 'Pro Football Talk', url: 'https://profootballtalk.nbcsports.com/feed/', kind: 'news' }, // unverified
  { id: 'pff', name: 'PFF', url: 'https://www.pff.com/feed', kind: 'fantasy' },
  { id: 'fftoday', name: 'FFToday', url: 'https://www.fftoday.com/rss/news.xml', kind: 'fantasy' },
];

/**
 * Sources without a feed the app may use: shown as "More on…" links on player pages.
 * FantasyPros' player news is only available to apps through a personal-use API.
 */
export function moreLinks(name: string): { label: string; url: string }[] {
  const slug = name
    .toLowerCase()
    .normalize('NFD')
    .replace(/[̀-ͯ]/g, '')
    .replace(/['.]/g, '')
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-|-$/g, '');
  const q = encodeURIComponent(name);
  return [
    { label: 'FantasyPros', url: `https://www.fantasypros.com/nfl/news/${slug}.php` },
    { label: 'ESPN', url: `https://www.espn.com/search/_/q/${q}` },
    { label: 'WalterPicks', url: `https://www.google.com/search?q=${q}+WalterPicks` },
  ];
}
