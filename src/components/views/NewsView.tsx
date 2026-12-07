import { router, useLocalSearchParams } from 'expo-router';
import { useCallback, useEffect, useMemo, useState } from 'react';
import { RefreshControl, ScrollView, Text, View } from 'react-native';
import { FONT } from '@/components/typography';
import { NewsCard } from '@/components/NewsCard';
import { PlayerRow } from '@/components/PlayerRow';
import { Card, Chip, colors, H2, Screen, styles } from '@/components/ui';
import { findNextManUp } from '@/lib/insights';
import { getTrending, type TrendingEntry } from '@/lib/sleeper';
import { useData } from '@/lib/store';

export type NewsTab = 'headlines' | 'adds' | 'drops' | 'injuries' | 'opportunity';
type Tab = NewsTab;

const TAB_LABELS: Record<Tab, string> = {
  headlines: 'Headlines',
  opportunity: 'Next man up',
  adds: 'Most added',
  drops: 'Most dropped',
  injuries: 'Injuries',
};

/**
 * News and player-movement lists. `tabs` limits which lists show (in the order given);
 * any list the chosen league has no data for is dropped, so a soccer league shows
 * headlines and injuries without empty waiver tabs.
 */
export function NewsView({ tabs: wanted = ['headlines', 'opportunity', 'adds', 'drops', 'injuries'] }: { tabs?: Tab[] }) {
  const { players, ranked, model, healthyModel, settings, league, support, news, newsLoading, refreshNews, newsStatus } = useData();
  const tabs = useMemo(() => {
    const allowed = wanted.filter(
      (t) => (t === 'adds' || t === 'drops' ? support.trending : t === 'opportunity' ? support.nextManUp : true),
    );
    return allowed.length ? allowed : (['headlines'] as Tab[]);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [wanted.join(','), support.trending, support.nextManUp]);
  const params = useLocalSearchParams<{ tab?: string }>();
  const [tab, setTab] = useState<Tab>(tabs[0]);
  // A league switch can take away the list that was open.
  useEffect(() => {
    if (!tabs.includes(tab)) setTab(tabs[0]);
  }, [tabs, tab]);
  // Opened from a link: jump to that list.
  useEffect(() => {
    const wanted = params.tab as Tab | undefined;
    if (wanted && tabs.includes(wanted)) setTab(wanted);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [params.tab]);
  const [playersOnly, setPlayersOnly] = useState(true);
  const [adds, setAdds] = useState<TrendingEntry[]>([]);
  const [drops, setDrops] = useState<TrendingEntry[]>([]);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const load = useCallback(async (force = false) => {
    if (!support.trending) return;
    setLoading(true);
    setError(null);
    try {
      const [a, d] = await Promise.all([getTrending('add', force), getTrending('drop', force)]);
      setAdds(a);
      setDrops(d);
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Could not load trending players.');
    } finally {
      setLoading(false);
    }
  }, [support.trending]);

  useEffect(() => {
    load();
  }, [load]);

  const injuries = useMemo(
    () => ranked.filter((p) => p.injury && p.pos !== 'DEF').slice(0, 60),
    [ranked],
  );

  // Players whose role grows because a teammate is hurt (from the Fantasy Scout model).
  const nextUp = useMemo(
    () => (support.nextManUp ? findNextManUp(players, model, healthyModel, settings) : []),
    [players, model, healthyModel, settings, support.nextManUp],
  );

  const trending = tab === 'adds' ? adds : drops;
  const listTab = tab === 'adds' || tab === 'drops';

  return (
    <Screen>
      <ScrollView
        refreshControl={
          <RefreshControl
            refreshing={tab === 'headlines' ? newsLoading : loading}
            onRefresh={() => (tab === 'headlines' ? refreshNews(true) : load(true))}
            tintColor={colors.accent}
          />
        }
      >
        <View style={{ padding: 14, paddingBottom: 4 }}>
          <View style={[styles.row, { flexWrap: 'wrap' }]}>
            {tabs.length > 1 &&
              tabs.map((t) => <Chip key={t} label={TAB_LABELS[t]} active={tab === t} onPress={() => setTab(t)} />)}
          </View>
          {listTab && (
            <Text style={styles.muted}>
              Last 24 hours across Sleeper leagues. Trending data provided by Sleeper.
            </Text>
          )}
          {tab === 'injuries' && (
            <Text style={styles.muted}>Current injury and availability designations for {league.name} players.</Text>
          )}
          {tab === 'headlines' && (
            <View>
              <Text style={styles.muted}>
                Latest from {newsStatus.filter((x) => x.ok).map((x) => x.source.name).join(', ') || 'news sources'}. Tap a story to read it on the
                publisher's site.
              </Text>
              <View style={[styles.row, { marginTop: 8 }]}>
                <Chip label="Fantasy players only" active={playersOnly} onPress={() => setPlayersOnly(true)} />
                <Chip label={`All ${league.name}`} active={!playersOnly} onPress={() => setPlayersOnly(false)} />
              </View>
            </View>
          )}
          {tab === 'opportunity' && (
            <Text style={styles.muted}>
              Backups and handcuffs stepping in for injured starters at their position: pickup options. "Usually" is
              their projection with the starter healthy.
            </Text>
          )}
          {error && listTab && (
            <Card style={{ marginTop: 12 }}>
              <H2>Couldn't load trends</H2>
              <Text style={styles.muted}>{error} Pull down to retry.</Text>
            </Card>
          )}
        </View>

        {tab === 'headlines' &&
          news
            .filter((n) => !playersOnly || n.playerIds.length > 0)
            .slice(0, 100)
            .map((item) => <NewsCard key={item.id} item={item} players={players} />)}
        {tab === 'headlines' && news.length === 0 && (
          <Text style={[styles.muted, { padding: 20, textAlign: 'center' }]}>
            {newsLoading ? 'Loading headlines…' : 'No headlines right now. Pull down to try again.'}
          </Text>
        )}

        {tab === 'opportunity' &&
          nextUp.map((o) => (
            <View key={o.player.id}>
              <PlayerRow
                player={o.player}
                secondary={{ label: 'usually', value: o.usual.toFixed(1) }}
                primary={{ label: 'this week', value: o.pts.toFixed(1) }}
                onPress={() => router.push({ pathname: '/player/[id]', params: { id: o.player.id } })}
              />
              <Text style={[styles.muted, { paddingHorizontal: 14, paddingBottom: 10, marginTop: -4 }]}>
                <Text style={{ fontFamily: FONT, color: colors.accent, fontWeight: '800' }}>{o.role}. </Text>
                <Text style={{ fontFamily: FONT, color: colors.text, fontWeight: '600' }}>
                  Filling in for {o.causes.map((c) => `${c.name} (${c.injury})`).join(' and ')}.{' '}
                </Text>
                {o.notes.join(' ')}
              </Text>
            </View>
          ))}
        {tab === 'opportunity' && nextUp.length === 0 && (
          <Text style={[styles.muted, { padding: 20, textAlign: 'center' }]}>
            {model.size === 0 ? 'Projections are still loading.' : 'No backups are stepping into a big role this week.'}
          </Text>
        )}

        {listTab &&
          trending.map((t, i) => {
            const p = players[t.player_id];
            if (!p) return null;
            return (
              <PlayerRow
                key={t.player_id}
                player={p}
                index={i + 1}
                primary={{ label: tab === 'adds' ? 'adds' : 'drops', value: t.count.toLocaleString() }}
                onPress={() => router.push({ pathname: '/player/[id]', params: { id: p.id } })}
              />
            );
          })}

        {tab === 'injuries' &&
          injuries.map((p) => (
            <View key={p.id}>
              <PlayerRow
                player={p}
                primary={{ label: 'proj', value: p.proj.toFixed(0) }}
                onPress={() => router.push({ pathname: '/player/[id]', params: { id: p.id } })}
              />
              {p.injuryNotes && (
                <Text style={[styles.muted, { paddingHorizontal: 14, paddingBottom: 8, marginTop: -4 }]}>{p.injuryNotes}</Text>
              )}
            </View>
          ))}
      </ScrollView>
    </Screen>
  );
}
