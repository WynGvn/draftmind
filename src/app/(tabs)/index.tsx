import Ionicons from '@expo/vector-icons/Ionicons';
import { router, useFocusEffect, type Href } from 'expo-router';
import { setStatusBarStyle } from 'expo-status-bar';
import { useCallback, useEffect, useMemo, useState } from 'react';
import { Pressable, RefreshControl, ScrollView, Text, useWindowDimensions, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { Headshot } from '@/components/Headshot';
import { NewsCard } from '@/components/NewsCard';
import { colors, styles } from '@/components/ui';
import { findNextManUp } from '@/lib/insights';
import { timeAgo } from '@/lib/newsParse';
import { formatLabel } from '@/lib/scoring';
import { getTrending, type TrendingEntry } from '@/lib/sleeper';
import { useData } from '@/lib/store';
import type { Player } from '@/lib/types';

type IconName = React.ComponentProps<typeof Ionicons>['name'];

const withStamp = (to: Href): Href =>
  typeof to === 'string' ? to : { ...to, params: { ...(to.params ?? {}), t: String(Date.now()) } };

const TOOLS: { title: string; sub: string; icon: IconName; color: string; to: Href }[] = [
  { title: 'Start / Sit', sub: 'Matchups and who to play', icon: 'checkmark-circle', color: '#167A99', to: '/startsit' },
  { title: 'Mock Draft', sub: 'Draft against real ADP', icon: 'flash', color: '#0E7C4A', to: '/draft' },
  { title: 'Trade Analyzer', sub: 'See who wins a deal', icon: 'swap-horizontal', color: '#7A3FC4', to: '/trade' },
  { title: 'Rankings', sub: 'Value in your format', icon: 'list', color: '#1F6FD1', to: { pathname: '/players', params: { sort: 'value' } } },
  { title: 'Next Man Up', sub: 'Handcuffs worth a pickup', icon: 'people', color: '#B9740A', to: { pathname: '/news', params: { tab: 'opportunity' } } },
  { title: 'Injuries', sub: "This week's report", icon: 'medkit', color: '#C8372D', to: { pathname: '/news', params: { tab: 'injuries' } } },
  { title: 'Trending', sub: 'Hot waiver adds', icon: 'trending-up', color: '#16A36A', to: { pathname: '/news', params: { tab: 'adds' } } },
  { title: 'My League', sub: 'Sync Sleeper or set scoring', icon: 'trophy', color: '#A07A00', to: '/league' },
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

export default function HomeScreen() {
  const insets = useSafeAreaInsets();
  const { width } = useWindowDimensions();
  const { players, ranked, settings, nfl, model, healthyModel, weekPoints, news, newsLoading, refreshNews, refresh, loading, dataUpdatedAt } = useData();
  const [adds, setAdds] = useState<TrendingEntry[]>([]);

  useFocusEffect(
    useCallback(() => {
      setStatusBarStyle('light');
      return () => setStatusBarStyle('dark');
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
        key: 'up', label: `Next man up · ${up.role.toLowerCase()}`, icon: 'people', color: '#B9740A', player: up.player,
        reason: `Filling in for ${up.causes[0].name} (${up.causes[0].injury})`, value: up.pts.toFixed(1), unit: 'proj pts',
      });
    }
    // Each player appears once, so the card always shows four different names.
    const used = () => new Set(out.map((e) => e.player.id));
    const hot = adds.find((a) => players[a.player_id] && !used().has(a.player_id));
    if (hot) {
      out.push({
        key: 'hot', label: 'Waiver pickup', icon: 'trending-up', color: '#16A36A', player: players[hot.player_id],
        reason: `Added in ${hot.count.toLocaleString()} Sleeper leagues today`,
        value: hot.count >= 1000 ? `${(hot.count / 1000).toFixed(1)}k` : String(hot.count), unit: 'adds',
      });
    }
    const hurt = ranked.find((p) => p.injury && p.pos !== 'DEF' && !used().has(p.id));
    if (hurt) {
      const chance = model.get(hurt.id)?.availability;
      out.push({
        key: 'hurt', label: 'Injury watch', icon: 'medkit', color: '#C8372D', player: hurt,
        reason: hurt.injuryNotes ? `${hurt.injury} · ${hurt.injuryNotes}` : `${hurt.injury} on the injury report`,
        value: chance !== undefined ? `${Math.round(chance * 100)}%` : hurt.injury ?? '', unit: chance !== undefined ? 'to play' : '',
      });
    }
    const pool = ranked.filter((p) => !used().has(p.id));
    const top = inSeason ? [...pool].sort((a, b) => (weekPoints(b.id) ?? 0) - (weekPoints(a.id) ?? 0))[0] : pool[0];
    if (top) {
      const pts = inSeason ? weekPoints(top.id) ?? top.proj : top.proj;
      out.push({
        key: 'top', label: inSeason ? 'Top projection' : 'Top draft value', icon: 'star', color: '#1F6FD1', player: top,
        reason: inSeason ? `Highest projected player in ${formatLabel(settings)}` : `+${top.vor.toFixed(0)} over a replacement ${top.pos}`,
        value: pts.toFixed(inSeason ? 1 : 0), unit: inSeason ? 'proj pts' : 'season pts',
      });
    }
    return out;
  }, [players, model, healthyModel, settings, adds, ranked, inSeason, weekPoints]);

  const half = (Math.min(width, 700) - 16 * 2 - 10) / 2;
  const subtitle = [
    inSeason ? `Week ${nfl?.week}` : nfl ? `${nfl.league_season || nfl.season} season` : null,
    settings.leagueId ? settings.name : null,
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
      {/* Turf header with yard lines */}
      <View style={{ backgroundColor: colors.brand, paddingTop: insets.top + 12, paddingHorizontal: 18, paddingBottom: 54, overflow: 'hidden' }}>
        <YardLines width={width} />
        <View style={[styles.row, { justifyContent: 'space-between' }]}>
          <View style={styles.row}>
            <Ionicons name="american-football" size={24} color={colors.gold} />
            <Text style={{ color: '#FFFFFF', fontSize: 24, fontWeight: '900', marginLeft: 8, letterSpacing: -0.5 }}>DraftMind</Text>
          </View>
          <Pressable
            onPress={() => router.navigate('/league')}
            accessibilityRole="button"
            accessibilityLabel={`League format ${formatLabel(settings)}. Change`}
            style={{ flexDirection: 'row', alignItems: 'center', borderWidth: 1.5, borderColor: 'rgba(255,255,255,0.55)', borderRadius: 999, paddingHorizontal: 12, paddingVertical: 6 }}
          >
            <Text style={{ color: '#FFFFFF', fontWeight: '700', marginRight: 4 }}>{formatLabel(settings)}</Text>
            <Ionicons name="chevron-down" size={14} color="#FFFFFF" />
          </Pressable>
        </View>
        {!!subtitle && <Text style={{ color: 'rgba(255,255,255,0.75)', marginTop: 6, fontSize: 15 }}>{subtitle}</Text>}
        {!settings.leagueId && (
          <Pressable onPress={() => router.navigate('/league')} accessibilityRole="link" style={{ marginTop: 6 }}>
            <Text style={{ color: colors.gold, fontWeight: '700', fontSize: 15 }}>Import your Sleeper league →</Text>
          </Pressable>
        )}

        <Pressable
          onPress={() => router.navigate(withStamp({ pathname: '/players', params: { focus: '1' } }))}
          accessibilityRole="search"
          style={{ marginTop: 16, backgroundColor: '#FFFFFF', borderRadius: 14, paddingHorizontal: 14, paddingVertical: 13, flexDirection: 'row', alignItems: 'center' }}
        >
          <Ionicons name="search" size={20} color={colors.muted} />
          <Text style={{ color: colors.muted, fontSize: 16, marginLeft: 10 }}>Find a player, stats or news</Text>
        </Pressable>
      </View>

      {/* This week's edge */}
      <View style={{ marginTop: -34, marginHorizontal: 16, backgroundColor: colors.card, borderRadius: 18, borderWidth: 1, borderColor: colors.border, paddingTop: 14, shadowColor: '#0F3D2E', shadowOpacity: 0.12, shadowRadius: 14, shadowOffset: { width: 0, height: 6 }, elevation: 4 }}>
        <Text style={{ fontSize: 18, fontWeight: '800', color: colors.text, paddingHorizontal: 16, marginBottom: 4 }}>
          {inSeason ? "This week's edge" : 'Draft prep'}
        </Text>
        {edges.length === 0 && (
          <Text style={[styles.muted, { padding: 16 }]}>{loading ? 'Loading the latest players…' : 'Pull down to refresh.'}</Text>
        )}
        {edges.map((e, i) => (
          <Pressable
            key={e.key}
            onPress={() => router.push({ pathname: '/player/[id]', params: { id: e.player.id } })}
            accessibilityRole="button"
            accessibilityLabel={`${e.label}: ${e.player.name}. ${e.reason}`}
            style={({ pressed }) => [
              styles.row,
              { paddingHorizontal: 16, paddingVertical: 12, borderTopWidth: i ? 1 : 0, borderTopColor: colors.border, backgroundColor: pressed ? colors.cardAlt : 'transparent' },
            ]}
          >
            <Headshot player={e.player} size={46} />
            <View style={{ flex: 1, marginLeft: 12 }}>
              <View style={styles.row}>
                <Ionicons name={e.icon} size={13} color={e.color} />
                <Text style={{ color: e.color, fontWeight: '800', fontSize: 12, marginLeft: 4 }}>{e.label}</Text>
              </View>
              <Text style={{ color: colors.text, fontWeight: '700', fontSize: 16, marginTop: 1 }} numberOfLines={1}>
                {e.player.name} <Text style={{ color: colors.muted, fontWeight: '600', fontSize: 13 }}>{e.player.pos === 'DEF' ? 'DEF' : `${e.player.pos} ${e.player.team ?? 'FA'}`}</Text>
              </Text>
              <Text style={styles.muted} numberOfLines={1}>{e.reason}</Text>
            </View>
            <View style={{ alignItems: 'flex-end', marginLeft: 8 }}>
              <Text style={{ fontSize: 18, fontWeight: '900', color: colors.text }}>{e.value}</Text>
              {!!e.unit && <Text style={{ fontSize: 11, color: colors.muted }}>{e.unit}</Text>}
            </View>
          </Pressable>
        ))}
      </View>

      {/* Tools */}
      <Text style={{ fontSize: 18, fontWeight: '800', color: colors.text, marginTop: 24, marginBottom: 10, marginHorizontal: 16 }}>Tools</Text>
      <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 10, paddingHorizontal: 16 }}>
        {TOOLS.map((t) => (
          <Pressable
            key={t.title}
            onPress={() => router.navigate(withStamp(t.to))}
            accessibilityRole="button"
            style={({ pressed }) => ({
              width: half,
              backgroundColor: colors.card,
              borderRadius: 14,
              borderWidth: 1,
              borderColor: colors.border,
              padding: 12,
              flexDirection: 'row',
              alignItems: 'center',
              opacity: pressed ? 0.7 : 1,
            })}
          >
            <View style={{ width: 40, height: 40, borderRadius: 10, backgroundColor: t.color + '1F', alignItems: 'center', justifyContent: 'center' }}>
              <Ionicons name={t.icon} size={22} color={t.color} />
            </View>
            <View style={{ flex: 1, marginLeft: 10 }}>
              <Text style={{ color: colors.text, fontWeight: '700', fontSize: 14 }} numberOfLines={1} adjustsFontSizeToFit minimumFontScale={0.8}>
                {t.title}
              </Text>
              <Text style={{ color: colors.muted, fontSize: 12 }} numberOfLines={2}>{t.sub}</Text>
            </View>
          </Pressable>
        ))}
      </View>

      {/* Latest news */}
      <View style={[styles.row, { justifyContent: 'space-between', marginTop: 24, marginBottom: 10, marginHorizontal: 16 }]}>
        <Text style={{ fontSize: 18, fontWeight: '800', color: colors.text }}>Latest news</Text>
        <Pressable onPress={() => router.navigate(withStamp({ pathname: '/news', params: { tab: 'headlines' } }))} accessibilityRole="link" hitSlop={8}>
          <Text style={{ color: colors.accent, fontWeight: '700' }}>See all</Text>
        </Pressable>
      </View>
      <View style={{ backgroundColor: colors.card, marginHorizontal: 16, borderRadius: 14, borderWidth: 1, borderColor: colors.border, overflow: 'hidden' }}>
        {news.filter((n) => n.playerIds.length > 0).slice(0, 5).map((item) => (
          <NewsCard key={item.id} item={item} players={players} />
        ))}
        {news.length === 0 && (
          <Text style={[styles.muted, { padding: 18, textAlign: 'center' }]}>{newsLoading ? 'Loading headlines…' : 'No headlines yet.'}</Text>
        )}
      </View>
    </ScrollView>
  );
}

/** Faint yard lines and numbers across the header, like a field seen from above. */
function YardLines({ width }: { width: number }) {
  const gap = 56;
  const count = Math.ceil(width / gap) + 1;
  return (
    <View pointerEvents="none" style={{ position: 'absolute', top: 0, bottom: 0, left: 0, right: 0 }}>
      {Array.from({ length: count }, (_, i) => (
        <View key={i} style={{ position: 'absolute', top: 0, bottom: 0, left: 12 + i * gap, width: i % 2 ? 1 : 2, backgroundColor: colors.brandLine }} />
      ))}
      {Array.from({ length: Math.floor(count / 2) }, (_, i) => (
        <Text
          key={`n${i}`}
          style={{ position: 'absolute', bottom: 8, left: 12 + i * 2 * gap - 9, color: 'rgba(255,255,255,0.14)', fontWeight: '900', fontSize: 14 }}
        >
          {[10, 20, 30, 40, 50, 40, 30, 20, 10][i] ?? ''}
        </Text>
      ))}
    </View>
  );
}
