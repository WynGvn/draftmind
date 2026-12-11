import { test } from 'node:test';
import assert from 'node:assert/strict';
import { buildNameIndex, byPlayer, matchPlayers, organize, parseFeed, snippet } from '../src/lib/newsParse.ts';
import type { Player, Position } from '../src/lib/types.ts';

const RSS = `<?xml version="1.0"?><rss><channel><title>Test</title>
<item><title><![CDATA[Ja'Marr Chase limited at practice]]></title>
<link>https://example.com/a</link><pubDate>Fri, 04 Dec 2026 18:00:00 GMT</pubDate>
<description><![CDATA[<p>The Bengals WR was a &quot;limited&quot; participant &amp; is questionable.</p>]]></description></item>
<item><title>Marvin Harrison Jr. scores twice</title><link>https://example.com/b</link>
<pubDate>Sat, 05 Dec 2026 10:00:00 GMT</pubDate><description>Big day for the Cardinals.</description></item>
<item><title>No link here</title></item>
</channel></rss>`;

const ATOM = `<feed xmlns="http://www.w3.org/2005/Atom"><entry><title>Josh Allen and the Bills roll</title>
<link rel="alternate" href="https://example.com/c"/><updated>2026-12-03T12:00:00Z</updated>
<summary>Allen threw for 300 yards.</summary></entry></feed>`;

function p(id: string, name: string, pos: Position, rank = 10): Player {
  return { id, name, pos, team: 'X', age: 25, exp: 3, injury: null, injuryNotes: null, rank, depth: 1 };
}

const players: Record<string, Player> = {
  chase: p('chase', "Ja'Marr Chase", 'WR'),
  mhj: p('mhj', 'Marvin Harrison Jr.', 'WR'),
  allen: p('allen', 'Josh Allen', 'QB'),
  chaseb: p('chaseb', 'Chase Brown', 'RB'),
};

test('parses RSS and Atom feeds, skipping items without links', () => {
  const rss = parseFeed(RSS, 'src', 'Source');
  assert.equal(rss.length, 2);
  assert.equal(rss[0].title, "Ja'Marr Chase limited at practice");
  assert.equal(rss[0].summary, 'The Bengals WR was a "limited" participant & is questionable.');
  assert.equal(rss[0].url, 'https://example.com/a');
  assert.ok(rss[0].publishedAt > 0);
  const atom = parseFeed(ATOM, 'a', 'Atom');
  assert.equal(atom.length, 1);
  assert.equal(atom[0].url, 'https://example.com/c');
});

test('matches full names, apostrophes and suffixes, but not last names alone', () => {
  const index = buildNameIndex(players);
  assert.deepEqual(matchPlayers('Ja’Marr Chase is questionable', index), ['chase']);
  assert.deepEqual(matchPlayers('JaMarr Chase out', index), ['chase']);
  assert.deepEqual(matchPlayers('Marvin Harrison caught 8 passes', index), ['mhj']);
  assert.deepEqual(matchPlayers('Bengals chase the playoffs; Allen sits', index), []);
  assert.deepEqual(matchPlayers('Josh Allenby signs', index), []);
});

test('organizes items newest first, removes duplicates and groups by player', () => {
  const index = buildNameIndex(players);
  const dup = parseFeed(RSS, 'other', 'Other'); // same stories from another source
  const items = organize([...parseFeed(RSS, 'src', 'Source'), ...dup, ...parseFeed(ATOM, 'a', 'Atom')], index);
  assert.equal(items.length, 3);
  assert.equal(items[0].title, 'Marvin Harrison Jr. scores twice');
  const map = byPlayer(items);
  assert.equal(map.get('allen')?.length, 1);
  assert.equal(map.get('chase')?.length, 1);
  assert.equal(map.get('chaseb'), undefined);
});

test('a summary is stored as a snippet, not as the article', () => {
  const long = 'A '.repeat(400); // 800 characters of someone else's writing
  const out = snippet(long);
  assert.ok(out.length <= 281, `kept ${out.length} characters`);
  assert.ok(out.endsWith('…'), 'the cut is visible to the reader');
});

test('a short summary is left exactly as the publisher wrote it', () => {
  assert.equal(snippet('Gibbs is questionable with an ankle.'), 'Gibbs is questionable with an ankle.');
});

test('the cut lands on a word, not mid-word', () => {
  const text = `${'word '.repeat(60)}finalword`;
  const out = snippet(text);
  assert.ok(!/\s\S{1,3}…$/.test(out) || out.endsWith('word…'), 'no orphaned fragment');
  assert.ok(!out.includes('  '), 'no trailing whitespace before the ellipsis');
});
