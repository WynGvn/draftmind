import { router, useLocalSearchParams } from 'expo-router';
import { useCallback, useEffect, useMemo, useState } from 'react';
import { RefreshControl, ScrollView, Text, View } from 'react-native';
import { FONT } from '@/components/typography';
import { NewsCard } from '@/components/NewsCard';
import { PlayerRow } from '@/components/PlayerRow';
import { Card, Chip, colors, H2, Screen, styles } from '@/components/ui';
import { useFavouriteTeam } from '@/lib/favouriteTeam';
import { findNextManUp } from '@/lib/insights';
import { isAboutTeam, TEAM_NAME, TEAMS, TOPIC_LABELS, TOPIC_ORDER, topicsOf, type Topic } from '@/lib/newsTopics';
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
 * Version 1 "news": what fantasy managers are doing (Sleeper trending adds/drops) and the
 * current injury report. Written news articles need a licensed news feed (see README).
 */
/** News and player-movement lists. `tabs` limits which lists show (in the order given). */
export function NewsView({ tabs = ['headlines', 'opportunity', 'adds', 'drops', 'injuries'] }: { tabs?: Tab[] }) {
  const { players, ranked, model, healthyModel, settings, news, newsLoading, refreshNews, newsStatus } = useData();
  const params = useLocalSearchParams<{ tab?: string }>();
  const [tab, setTab] = useState<Tab>(tabs[0]);
  // Opened from a link: jump to that list.
  useEffect(() => {
    const wanted = params.tab as Tab | undefined;
    if (wanted && tabs.includes(wanted)) setTab(wanted);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [params.tab]);
  const [playersOnly, setPlayersOnly] = useState(true);
  /** Which kind of headline to show. null is everything, which is the default. */
  const [topic, setTopic] = useState<Topic | null>(null);
  /** The club filter, separate from topic so the two can be combined. */
  const [teamOnly, setTeamOnly] = useState(false);
  const [picking, setPicking] = useState(false);
  const [favourite, setFavourite] = useFavouriteTeam();
  const [adds, setAdds] = useState<TrendingEntry[]>([]);
  const [drops, setDrops] = useState<TrendingEntry[]>([]);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const load = useCallback(async (force = false) => {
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
  }, []);

  useEffect(() => {
    load();
  }, [load]);

  const injuries = useMemo(
    () => ranked.filter((p) => p.injury && p.pos !== 'DEF').slice(0, 60),
    [ranked],
  );

  // Players whose role grows because a teammate is hurt (from the Fantasy Scout model).
  const nextUp = useMemo(() => findNextManUp(players, model, healthyModel, settings), [players, model, healthyModel, settings]);

  // A story counts as a club's when it names them or names one of their players, so
  // "Mahomes ruled out" reaches someone following Kansas City without the word Chiefs.
  const lookupPlayer = useCallback(
    (id: string) => {
      const p = players[id];
      return p ? { team: p.team, name: p.name } : null;
    },
    [players],
  );
  const headlines = useMemo(() => {
    let list = news.filter((n) => !playersOnly || n.playerIds.length > 0);
    if (teamOnly && favourite) list = list.filter((n) => isAboutTeam(n, favourite, lookupPlayer));
    else if (topic) list = list.filter((n) => topicsOf(n).includes(topic));
    return list;
  }, [news, playersOnly, topic, teamOnly, favourite, lookupPlayer]);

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
            <Text style={styles.muted}>Current injury designations for fantasy-relevant players.</Text>
          )}
          {tab === 'headlines' && (
            <View>
              <Text style={styles.muted}>
                Latest from {newsStatus.filter((x) => x.ok).map((x) => x.source.name).join(', ') || 'news sources'}. Tap a story to read it on the
                publisher's site.
              </Text>
              <View style={[styles.row, { marginTop: 8 }]}>
                <Chip label="Fantasy players only" active={playersOnly} onPress={() => setPlayersOnly(true)} />
                <Chip label="All NFL" active={!playersOnly} onPress={() => setPlayersOnly(false)} />
              </View>
              {/* What the story is about, which is a different question from whose it is. */}
              <ScrollView horizontal showsHorizontalScrollIndicator={false} style={{ marginTop: 8 }}>
                <View style={styles.row}>
                  <Chip
                    label="All"
                    active={topic === null && !teamOnly}
                    onPress={() => { setTopic(null); setTeamOnly(false); }}
                  />
                  {TOPIC_ORDER.map((t) => (
                    <Chip
                      key={t}
                      label={TOPIC_LABELS[t]}
                      active={topic === t}
                      onPress={() => { setTopic(topic === t ? null : t); setTeamOnly(false); }}
                    />
                  ))}
                  <Chip
                    label={favourite ? TEAM_NAME[favourite].split(' ').slice(-1)[0] : 'My team'}
                    active={teamOnly}
                    onPress={() => {
                      if (!favourite) { setPicking(true); return; }
                      setTeamOnly(!teamOnly);
                      setTopic(null);
                    }}
                  />
                  {favourite && <Chip label="Change" active={false} onPress={() => setPicking(true)} />}
                </View>
              </ScrollView>

              {picking && (
                <Card style={{ marginTop: 10 }}>
                  <H2>Follow a team</H2>
                  <Text style={[styles.muted, { marginTop: 4, marginBottom: 8, lineHeight: 19 }]}>
                    Kept on this device. No account, no email, nothing sent anywhere.
                  </Text>
                  <View style={[styles.row, { flexWrap: 'wrap' }]}>
                    {TEAMS.map((t) => (
                      <Chip
                        key={t.abbr}
                        label={t.nickname}
                        active={favourite === t.abbr}
                        onPress={() => {
                          const next = favourite === t.abbr ? null : t.abbr;
                          setFavourite(next);
                          setTeamOnly(!!next);
                          setTopic(null);
                          setPicking(false);
                        }}
                      />
                    ))}
                  </View>
                </Card>
              )}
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

        {tab === 'headlines' && (
          <>
            {headlines.slice(0, 100).map((item) => <NewsCard key={item.id} item={item} players={players} />)}
            {news.length > 0 && headlines.length === 0 && (
              <Text style={[styles.muted, { padding: 20, textAlign: 'center', lineHeight: 20 }]}>
                Nothing under {teamOnly && favourite ? TEAM_NAME[favourite] : TOPIC_LABELS[topic!]} right now.
                {'\n'}Try another filter — the stories are still there.
              </Text>
            )}
            {news.length === 0 && (
              <Text style={[styles.muted, { padding: 20, textAlign: 'center' }]}>
                {newsLoading ? 'Loading headlines…' : 'No headlines right now. Pull down to try again.'}
              </Text>
            )}
          </>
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

        {/*
          The injury detail belongs to the man above it, so it goes inside his row.
          Hung underneath as its own line it fell on the far side of the divider and
          read as a label on the next player — the list said Bucky Irving, Back.
        */}
        {tab === 'injuries' &&
          injuries.map((p) => (
            <PlayerRow
              key={p.id}
              player={p}
              note={p.injuryNotes ?? undefined}
              primary={{ label: 'proj', value: p.proj.toFixed(0) }}
              onPress={() => router.push({ pathname: '/player/[id]', params: { id: p.id } })}
            />
          ))}
      </ScrollView>
    </Screen>
  );
}
