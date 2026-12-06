import { test } from 'node:test';
import assert from 'node:assert/strict';
import type { NewsItem } from '../src/lib/newsParse.ts';
import { applyStatus, statusFromNews } from '../src/lib/newsStatus.ts';
import type { Player } from '../src/lib/types.ts';

const now = Date.parse('2026-12-06T17:00:00Z');
const p = (id: string, name: string, injury: string | null): Player =>
  ({ id, name, pos: 'WR', team: 'X', age: 25, exp: 3, injury, injuryNotes: null, rank: 1, depth: 1 });
const item = (title: string, ids: string[], hoursAgo: number): NewsItem => ({
  id: title, sourceId: 's', sourceName: 'Source', title, summary: '', url: `https://x/${encodeURIComponent(title)}`,
  publishedAt: now - hoursAgo * 3600e3, playerIds: ids,
});

const players = {
  a: p('a', 'Tyreek Hill', 'Questionable'),
  b: p('b', 'Rashee Rice', 'Questionable'),
  c: p('c', 'Puka Nacua', 'Questionable'),
  d: p('d', 'Ja\'Marr Chase', null),
  e: p('e', 'Marvin Harrison Jr.', 'Questionable'),
};

test('reads cleared and ruled-out headlines for listed players only', () => {
  const news = [
    item('Tyreek Hill (ankle) cleared to play Sunday vs. Jets', ['a'], 1),
    item('Rashee Rice ruled out for Week 14', ['b'], 2),
    item('Puka Nacua unlikely to play, per report', ['c'], 1),
    item("Ja'Marr Chase will play", ['d'], 1),
    item('Harrison Jr. is active vs. Rams', ['e'], 3),
  ];
  const u = statusFromNews(players, news, {}, now);
  assert.equal(u.get('a')?.playing, true);
  assert.equal(u.get('b')?.playing, false);
  assert.equal(u.get('c')?.playing, false, '"unlikely to play" is not playing');
  assert.equal(u.has('d'), false, 'healthy players need no update');
  assert.equal(u.get('e')?.playing, true, 'name suffixes are ignored');
  const applied = applyStatus(players, u);
  assert.equal(applied.a.injury, null);
  assert.equal(applied.b.injury, 'Out');
  assert.equal(applied.a.update?.listed, 'Questionable');
});

test('ignores old news, news older than the latest listing, and headlines about someone else', () => {
  const news = [
    item('Tyreek Hill cleared to play', ['a'], 48),
    item('Rashee Rice cleared to play', ['b'], 5),
    item('Dolphins rule out Waddle; Hill questionable', ['a'], 1),
  ];
  const u = statusFromNews(players, news, { b: now - 1 * 3600e3 }, now);
  assert.equal(u.has('a'), false);
  assert.equal(u.has('b'), false);
});

import { applyLiveStatuses } from '../src/lib/liveStatus.ts';

test('live Sleeper statuses update tags and rescale weekly projections', () => {
  const base: Record<string, Player> = {
    a: p('a', 'Tyreek Hill', 'Questionable'),
    b: { ...p('b', 'Rashee Rice', null), update: { playing: true, text: 'Rice cleared', source: 'S', url: 'u', at: 1, listed: 'Questionable' } },
  };
  const proj = (avail: number) => ({ id: 'x', perGame: { pts_ppr: 20, rec: 6 }, week: { pts_ppr: 20 * avail, rec: 6 * avail }, season: {}, availability: avail, expectedGames: 16, notes: [] });
  const model = new Map([['a', proj(0.75)], ['b', proj(1)]]);
  const live = new Map<string, string | null>([['a', null], ['b', 'Questionable']]);
  const r = applyLiveStatuses(base, model, live);
  assert.equal(r.players.a.injury, null);
  assert.equal(r.model.get('a')!.week.pts_ppr, 20);
  // Sleeper still says Questionable for b, same as when the news update was made: keep the news update.
  assert.equal(r.players.b.update?.playing, true);
  assert.equal(r.changed, 1);
});
