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
import { colors, compactCount, styles } from '@/components/ui';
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

const QUICK: { label: string; icon: IconName; color: string; to: Href }[] = [
  { label: 'Start / Sit', icon: 'checkmark-circle', color: '#189BC4', to: { pathname: '/week', params: { view: 'startsit' } } },
  { label: 'Waivers', icon: 'trending-up', color: '#12A76B', to: { pathname: '/week', params: { view: 'waivers' } } },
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
        bg={colors.brand}
        subtitle={subtitle}
        onSearch={() => router.navigate(withStamp({ pathname: '/players', params: { focus: '1' } }))}
      />

      {/* This week's edge */}
      <View style={{ marginTop: -34, marginHorizontal: 16, backgroundColor: colors.card, borderRadius: 18, borderWidth: 1, borderColor: colors.border, paddingTop: 14, shadowColor: '#000000', shadowOpacity: 0.4, shadowRadius: 14, shadowOffset: { width: 0, height: 6 }, elevation: 4 }}>
        <Text style={{ fontFamily: FONT, fontSize: 18, fontWeight: '800', color: colors.text, paddingHorizontal: 16, marginBottom: 4 }}>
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
                <Text style={{ fontFamily: FONT, color: e.color, fontWeight: '800', fontSize: 12, marginLeft: 4 }}>{e.label}</Text>
              </View>
              <Text style={{ fontFamily: FONT, color: colors.text, fontWeight: '700', fontSize: 16, marginTop: 1 }} numberOfLines={1}>
                {e.player.name} <Text style={{ fontFamily: FONT, color: colors.muted, fontWeight: '600', fontSize: 13 }}>{e.player.pos === 'DEF' ? 'DEF' : `${e.player.pos} ${e.player.team ?? 'FA'}`}</Text>
              </Text>
              <Text style={styles.muted} numberOfLines={1}>{e.reason}</Text>
            </View>
            <View style={{ alignItems: 'flex-end', marginLeft: 8 }}>
              <Text style={{ fontFamily: FONT, fontSize: 18, fontWeight: '900', color: colors.text }}>{e.value}</Text>
              {!!e.unit && <Text style={{ fontFamily: FONT, fontSize: 11, color: colors.muted }}>{e.unit}</Text>}
            </View>
          </Pressable>
        ))}
      </View>

      {/* The one setting that makes every other number on this screen right. */}
      <LeagueConnect settings={settings} />

      {/* Quick links */}
      <View style={{ flexDirection: 'row', gap: 8, paddingHorizontal: 16, marginTop: 16 }}>
        {QUICK.map((q) => (
          <Pressable
            key={q.label}
            onPress={() => router.navigate(withStamp(q.to))}
            accessibilityRole="button"
            style={({ pressed }) => ({
              flex: 1,
              alignItems: 'center',
              paddingVertical: 12,
              borderRadius: 14,
              backgroundColor: colors.card,
              borderWidth: 1,
              borderColor: colors.border,
              opacity: pressed ? 0.7 : 1,
            })}
          >
            <Ionicons name={q.icon} size={24} color={q.color} />
            <Text style={{ fontFamily: FONT, color: colors.text, fontSize: 12, fontWeight: '700', marginTop: 4 }} numberOfLines={1}>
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

      {/* Watch a game back, with the ball drawn on the field. */}
      <Pressable
        onPress={() => router.push('/games')}
        accessibilityRole="link"
        style={{ marginHorizontal: 16, marginTop: 12, padding: 14, backgroundColor: colors.card, borderRadius: 14, borderWidth: 1, borderColor: colors.border }}
      >
        <Text style={{ fontFamily: FONT, fontSize: 16, fontWeight: '800', color: colors.text }}>Game replays</Text>
        <Text style={[styles.muted, { marginTop: 2 }]}>Every play on the field, drive by drive</Text>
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
