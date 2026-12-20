import { Redirect } from 'expo-router';
import { FONT } from '@/components/typography';
import { useSport } from '@/lib/sportContext';
import { SportHome } from '@/components/sport/SportHome';
import Ionicons from '@expo/vector-icons/Ionicons';
import { router, useFocusEffect, type Href } from 'expo-router';
import { setStatusBarStyle } from 'expo-status-bar';
import { useCallback, useEffect, useMemo, useState } from 'react';
import { Pressable, RefreshControl, ScrollView, Text, View } from 'react-native';
import { AppHeader } from '@/components/AppHeader';
import { Headshot } from '@/components/Headshot';
import { NewsCard } from '@/components/NewsCard';
import { colors, compactCount, iconTile, radius, styles } from '@/components/ui';
import { findNextManUp } from '@/lib/insights';
import LeagueConnect from '@/components/LeagueConnect';
import { timeAgo } from '@/lib/newsParse';
import { formatLabel } from '@/lib/scoring';
import { getTrending, type TrendingEntry } from '@/lib/sleeper';
import { useData } from '@/lib/store';
import type { Player } from '@/lib/types';

type IconName = React.ComponentProps<typeof Ionicons>['name'];

const withStamp = (to: Href): Href =>
  typeof to === 'string' ? to : { ...to, params: { ...(to.params ?? {}), t: String(Date.now()) } };

/** Deck card width. Narrow enough that the next card peeks and the swipe is obvious. */
const EDGE_CARD = 258;

const QUICK: { label: string; icon: IconName; color: string; to: Href }[] = [
  { label: 'Start / Sit', icon: 'checkmark-circle', color: '#189BC4', to: { pathname: '/week', params: { view: 'startsit' } } },
  { label: 'Pickups', icon: 'trending-up', color: '#12A76B', to: { pathname: '/pickups' } },
  { label: 'Report Card', icon: 'ribbon', color: '#E06B63', to: { pathname: '/team', params: { view: 'report' } } },
  { label: 'Trades', icon: 'swap-horizontal', color: '#A57CDA', to: { pathname: '/team', params: { view: 'trade' } } },
];

interface Edge {
  key: string;
  label: string;
  icon: IconName;
  color: string;
  player: Player;
  reason: string;
  value: string;
  unit: string;
}

function HomeScreen() {
  const { players, ranked, settings, nfl, model, healthyModel, weekPoints, news, newsLoading, refreshNews, refresh, loading, dataUpdatedAt } = useData();
  const [adds, setAdds] = useState<TrendingEntry[]>([]);

  useFocusEffect(
    useCallback(() => {
      setStatusBarStyle('light');
      return () => setStatusBarStyle('light');
    }, []),
  );

  useEffect(() => {
    getTrending('add').then(setAdds).catch(() => setAdds([]));
  }, []);

  const inSeason = nfl?.season_type === 'regular' || nfl?.season_type === 'post';

  const edges = useMemo(() => {
    const out: Edge[] = [];
    const up = findNextManUp(players, model, healthyModel, settings, 1)[0];
    if (up) {
      out.push({
        key: 'up', label: `Next man up · ${up.role.toLowerCase()}`, icon: 'people', color: '#CC7E06', player: up.player,
        reason: `Filling in for ${up.causes[0].name} (${up.causes[0].injury})`, value: up.pts.toFixed(1), unit: 'proj pts',
      });
    }
    // Each player appears once, so the card always shows four different names.
    const used = () => new Set(out.map((e) => e.player.id));
    const hot = adds.find((a) => players[a.player_id] && !used().has(a.player_id));
    if (hot) {
      out.push({
        key: 'hot', label: 'Waiver pickup', icon: 'trending-up', color: '#12A76B', player: players[hot.player_id],
        reason: `Added in ${hot.count.toLocaleString()} Sleeper leagues today`,
        value: compactCount(hot.count), unit: 'adds',
      });
    }
    const hurt = ranked.find((p) => p.injury && p.pos !== 'DEF' && !used().has(p.id));
    if (hurt) {
      const chance = model.get(hurt.id)?.availability;
      out.push({
        key: 'hurt', label: 'Injury watch', icon: 'medkit', color: '#E06B63', player: hurt,
        reason: hurt.injuryNotes ? `${hurt.injury} · ${hurt.injuryNotes}` : `${hurt.injury} on the injury report`,
        value: chance !== undefined ? `${Math.round(chance * 100)}%` : hurt.injury ?? '', unit: chance !== undefined ? 'to play' : '',
      });
    }
    const pool = ranked.filter((p) => !used().has(p.id));
    const top = inSeason ? [...pool].sort((a, b) => (weekPoints(b.id) ?? 0) - (weekPoints(a.id) ?? 0))[0] : pool[0];
    if (top) {
      const pts = inSeason ? weekPoints(top.id) ?? top.proj : top.proj;
      out.push({
        key: 'top', label: inSeason ? 'Top projection' : 'Top draft value', icon: 'star', color: '#4790E8', player: top,
        reason: inSeason ? `Highest projected player in ${formatLabel(settings)}` : `+${top.vor.toFixed(0)} over a replacement ${top.pos}`,
        value: pts.toFixed(inSeason ? 1 : 0), unit: inSeason ? 'proj pts' : 'season pts',
      });
    }
    return out;
  }, [players, model, healthyModel, settings, adds, ranked, inSeason, weekPoints]);

  const subtitle = [
    inSeason ? `Week ${nfl?.week}` : nfl ? `${nfl.league_season || nfl.season} season` : null,
    settings.leagueId ? settings.name : formatLabel(settings),
    dataUpdatedAt ? `Updated ${timeAgo(dataUpdatedAt)}` : null,
  ]
    .filter(Boolean)
    .join(' · ');

  return (
    <ScrollView
      style={{ flex: 1, backgroundColor: colors.bg }}
      contentContainerStyle={{ paddingBottom: 28 }}
      refreshControl={
        <RefreshControl
          refreshing={loading || newsLoading}
          onRefresh={() => {
            refresh(true);
            refreshNews(true);
            getTrending('add', true).then(setAdds).catch(() => {});
          }}
          tintColor="#FFFFFF"
        />
      }
    >
      <AppHeader
        sport="nfl"
        subtitle={subtitle}
        onSearch={() => router.navigate(withStamp({ pathname: '/players', params: { focus: '1' } }))}
      />

      {/*
        This week's edge.

        It used to be four rows stacked in one box, which meant four reasons competing
        for the same glance and every one of them truncated to a line. A deck gives each
        read the room to say what it is and why it is on screen, and the number that
        matters is set big enough to take in without stopping to look for it.
      */}
      <View style={{ marginTop: -26, marginBottom: 2 }}>
        <View style={{ flexDirection: 'row', alignItems: 'baseline', justifyContent: 'space-between', paddingHorizontal: 16, marginBottom: 8 }}>
          <Text style={{ fontFamily: FONT, fontSize: 18, fontWeight: '700', color: colors.text, letterSpacing: -0.2 }}>
            {inSeason ? "This week's edge" : 'Draft prep'}
          </Text>
          {edges.length > 1 && (
            <Text style={{ fontFamily: FONT, fontSize: 12, color: colors.muted, fontWeight: '500' }}>
              {edges.length} reads · swipe
            </Text>
          )}
        </View>

        {edges.length === 0 ? (
          <View style={{ marginHorizontal: 16, backgroundColor: colors.card, borderRadius: radius.lg, padding: 16 }}>
            <Text style={styles.muted}>{loading ? 'Loading the latest players…' : 'Pull down to refresh.'}</Text>
          </View>
        ) : (
          <ScrollView
            horizontal
            showsHorizontalScrollIndicator={false}
            decelerationRate="fast"
            snapToInterval={EDGE_CARD + 11}
            snapToAlignment="start"
            /*
              Cards hug their own content. A horizontal list stretches every child to the
              tallest one by default, so a card whose reason runs to one line was being
              padded out to match a card whose reason ran to two — which showed up as a
              pocket of dead space under the short ones.
            */
            contentContainerStyle={{ paddingHorizontal: 16, gap: 11, alignItems: 'flex-start' }}
          >
            {edges.map((e) => (
              <Pressable
                key={e.key}
                onPress={() => router.push({ pathname: '/player/[id]', params: { id: e.player.id } })}
                accessibilityRole="button"
                accessibilityLabel={`${e.label}: ${e.player.name}. ${e.reason}`}
                style={({ pressed }) => ({
                  width: EDGE_CARD,
                  backgroundColor: pressed ? colors.cardAlt : colors.card,
                  borderRadius: radius.lg,
                  padding: 13,
                  overflow: 'hidden',
                })}
              >
                {/* The category reads as a coloured edge rather than an outline around
                    the whole card, so the colour marks the kind of news without boxing
                    it in. */}
                <View style={{ position: 'absolute', left: 0, top: 0, bottom: 0, width: 3, backgroundColor: e.color }} />
                <View style={[styles.row, { marginBottom: 7 }]}>
                  <Ionicons name={e.icon} size={13} color={e.color} />
                  <Text style={{ fontFamily: FONT, color: e.color, fontWeight: '700', fontSize: 11.5, marginLeft: 5, letterSpacing: 0.2 }}>
                    {e.label}
                  </Text>
                </View>
                <View style={{ flexDirection: 'row', alignItems: 'baseline', marginBottom: 6 }}>
                  <Text style={{ fontFamily: FONT, fontSize: 34, fontWeight: '800', color: colors.text, letterSpacing: -0.8 }}>
                    {e.value}
                  </Text>
                  {!!e.unit && (
                    <Text style={{ fontFamily: FONT, fontSize: 11.5, color: colors.muted, marginLeft: 6, fontWeight: '500' }}>
                      {e.unit}
                    </Text>
                  )}
                </View>
                <View style={[styles.row, { marginBottom: 6 }]}>
                  <Headshot player={e.player} size={34} />
                  <View style={{ flex: 1, marginLeft: 9 }}>
                    <Text style={{ fontFamily: FONT, color: colors.text, fontWeight: '600', fontSize: 14.5 }} numberOfLines={1}>
                      {e.player.name}
                    </Text>
                    <Text style={{ fontFamily: FONT, color: colors.muted, fontWeight: '500', fontSize: 11.5 }} numberOfLines={1}>
                      {e.player.pos === 'DEF' ? 'DEF' : `${e.player.pos} · ${e.player.team ?? 'FA'}`}
                    </Text>
                  </View>
                </View>
                <Text style={{ fontFamily: FONT, color: colors.textSoft, fontSize: 12.5, lineHeight: 17 }} numberOfLines={2}>
                  {e.reason}
                </Text>
              </Pressable>
            ))}
          </ScrollView>
        )}
      </View>

      {/* The one setting that makes every other number on this screen right. */}
      <LeagueConnect settings={settings} />

      {/* Quick links */}
      <View style={{ flexDirection: 'row', gap: 8, paddingHorizontal: 16, marginTop: 12 }}>
        {QUICK.map((q) => (
          <Pressable
            key={q.label}
            onPress={() => router.navigate(withStamp(q.to))}
            accessibilityRole="button"
            style={({ pressed }) => ({
              flex: 1,
              // Without this a flex child will not shrink narrower than its own text,
              // so the widest label ("Report Card") pushed the last tile off-screen.
              minWidth: 0,
              alignItems: 'center',
              paddingVertical: 12,
              borderRadius: radius.lg,
              backgroundColor: colors.card,
              borderWidth: 1,
              borderColor: colors.border,
              opacity: pressed ? 0.7 : 1,
            })}
          >
            <View style={iconTile(q.color, 42)}>
              <Ionicons name={q.icon} size={21} color={q.color} />
            </View>
            <Text style={{ fontFamily: FONT, color: colors.text, fontSize: 12, fontWeight: '700', marginTop: 6 }} numberOfLines={1}>
              {q.label}
            </Text>
          </Pressable>
        ))}
      </View>

      {/* What changed since the last look: rulings and real moves, not hourly drift. */}
      <Pressable
        onPress={() => router.push('/changes')}
        accessibilityRole="link"
        style={{ marginHorizontal: 16, marginTop: 24, padding: 14, backgroundColor: colors.card, borderRadius: 14, borderWidth: 1, borderColor: colors.border }}
      >
        <Text style={{ fontFamily: FONT, fontSize: 16, fontWeight: '800', color: colors.text }}>What changed</Text>
        <Text style={[styles.muted, { marginTop: 2 }]}>Rulings and projection moves since you last looked</Text>
      </Pressable>


      {/* Latest news */}
      <View style={[styles.row, { justifyContent: 'space-between', marginTop: 24, marginBottom: 10, marginHorizontal: 16 }]}>
        <Text style={{ fontFamily: FONT, fontSize: 18, fontWeight: '800', color: colors.text }}>Latest news</Text>
        <Pressable onPress={() => router.push('/news')} accessibilityRole="link" hitSlop={8}>
          <Text style={{ fontFamily: FONT, color: colors.accent, fontWeight: '700' }}>See all</Text>
        </Pressable>
      </View>
      <View style={{ backgroundColor: colors.card, marginHorizontal: 16, borderRadius: 14, borderWidth: 1, borderColor: colors.border, overflow: 'hidden' }}>
        {news.filter((n) => n.playerIds.length > 0).slice(0, 4).map((item) => (
          <NewsCard key={item.id} item={item} players={players} />
        ))}
        {news.length === 0 && (
          <Text style={[styles.muted, { padding: 18, textAlign: 'center' }]}>{newsLoading ? 'Loading headlines…' : 'No headlines yet.'}</Text>
        )}
      </View>

      <Pressable onPress={() => router.push('/accuracy')} accessibilityRole="link" hitSlop={8} style={{ marginTop: 22 }}>
        <Text style={[styles.muted, { textAlign: 'center' }]}>How accurate are these projections?</Text>
      </Pressable>
      <Pressable onPress={() => router.push('/about')} accessibilityRole="link" hitSlop={8} style={{ marginTop: 10, marginBottom: 6 }}>
        <Text style={[styles.muted, { textAlign: 'center' }]}>About, sources and your privacy</Text>
      </Pressable>
    </ScrollView>
  );
}

/** Faint yard lines and numbers across the header, like a field seen from above. */

/** Home: the NFL version, or the same screen for the chosen sport. */
export default function Tab() {
  const { sport } = useSport();
  if (sport === undefined) return null;
  if (sport === null) return <Redirect href="/start" />;
  return sport === 'nfl' || sport === null ? <HomeScreen /> : <SportHome key={sport} />;
}
