import Ionicons from '@expo/vector-icons/Ionicons';
import { Redirect, router, useFocusEffect, type Href } from 'expo-router';
import { setStatusBarStyle } from 'expo-status-bar';
import { useCallback, useEffect, useMemo, useState } from 'react';
import { Pressable, RefreshControl, ScrollView, Text, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { FONT } from '@/components/typography';
import { Headshot } from '@/components/Headshot';
import { NewsCard } from '@/components/NewsCard';
import { colors, elev, Metric, radius, Rule, space, styles } from '@/components/ui';
import { findNextManUp } from '@/lib/insights';
import { timeAgo } from '@/lib/newsParse';
import { formatLabel } from '@/lib/scoring';
import { getTrending, type TrendingEntry } from '@/lib/sleeper';
import { scoreWith, sportById } from '@/lib/sports';
import { useData } from '@/lib/store';
import type { Player } from '@/lib/types';

type IconName = React.ComponentProps<typeof Ionicons>['name'];

const withStamp = (to: Href): Href =>
  typeof to === 'string' ? to : { ...to, params: { ...(to.params ?? {}), t: String(Date.now()) } };

interface Quick {
  label: string;
  icon: IconName;
  color: string;
  to: Href;
}

/** The four shortcuts, which differ where a league has no week-by-week season. */
function quickLinks(weekly: boolean): Quick[] {
  if (weekly) {
    return [
      { label: 'Start / Sit', icon: 'checkmark-circle', color: colors.accent, to: { pathname: '/week', params: { view: 'startsit' } } },
      { label: 'Waivers', icon: 'trending-up', color: colors.accent, to: { pathname: '/week', params: { view: 'waivers' } } },
      { label: 'Report Card', icon: 'ribbon', color: colors.accent, to: { pathname: '/team', params: { view: 'report' } } },
      { label: 'Trades', icon: 'swap-horizontal', color: colors.accent, to: { pathname: '/team', params: { view: 'trade' } } },
    ];
  }
  return [
    { label: 'Rankings', icon: 'list', color: colors.accent, to: { pathname: '/players', params: { sort: 'value' } } },
    { label: 'Best Form', icon: 'flame', color: colors.accent, to: { pathname: '/players', params: { sort: 'week' } } },
    { label: 'Injuries', icon: 'medkit', color: colors.accent, to: { pathname: '/week', params: { view: 'injuries' } } },
    { label: 'Trades', icon: 'swap-horizontal', color: colors.accent, to: { pathname: '/team', params: { view: 'trade' } } },
  ];
}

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
  const {
    players, ranked, settings, league, scoring, support, season, week, inSeason, chosen, ready,
    model, healthyModel, weekPoints, news, newsLoading, refreshNews, refresh, loading, dataUpdatedAt,
  } = useData();
  const [adds, setAdds] = useState<TrendingEntry[]>([]);
  const sport = sportById(league.sport);

  useFocusEffect(
    useCallback(() => {
      setStatusBarStyle('light');
      return () => setStatusBarStyle('dark');
    }, []),
  );

  useEffect(() => {
    if (!support.trending) {
      setAdds([]);
      return;
    }
    getTrending('add').then(setAdds).catch(() => setAdds([]));
  }, [support.trending]);

  const edges = useMemo(() => {
    const out: Edge[] = [];
    if (support.nextManUp) {
      const up = findNextManUp(players, model, healthyModel, settings, 1)[0];
      if (up) {
        out.push({
          key: 'up', label: `Next man up · ${up.role.toLowerCase()}`, icon: 'people', color: colors.warn, player: up.player,
          reason: `Filling in for ${up.causes[0].name} (${up.causes[0].injury})`, value: up.pts.toFixed(1), unit: 'proj pts',
        });
      }
    }
    // Each player appears once, so the card always shows four different names.
    const used = () => new Set(out.map((e) => e.player.id));
    if (support.trending) {
      const hot = adds.find((a) => players[a.player_id] && !used().has(a.player_id));
      if (hot) {
        out.push({
          key: 'hot', label: 'Waiver pickup', icon: 'trending-up', color: colors.good, player: players[hot.player_id],
          reason: `Added in ${hot.count.toLocaleString()} Sleeper leagues today`,
          value: hot.count >= 1000 ? `${(hot.count / 1000).toFixed(1)}k` : String(hot.count), unit: 'adds',
        });
      }
    } else {
      // In form: the best fantasy points per game in the league right now.
      const form = [...model.entries()]
        .map(([id, proj]) => ({ id, ppg: scoreWith(scoring, proj.perGame, players[id]?.pos) }))
        .filter((x) => players[x.id] && !used().has(x.id))
        .sort((a, b) => b.ppg - a.ppg)[0];
      if (form && form.ppg > 0) {
        out.push({
          key: 'form', label: 'In form', icon: 'flame', color: colors.good, player: players[form.id],
          reason: `Most fantasy points per game in the ${league.name}`,
          value: form.ppg.toFixed(1), unit: 'pts per game',
        });
      }
    }
    const hurt = ranked.find((p) => p.injury && p.pos !== 'DEF' && !used().has(p.id));
    if (hurt) {
      const chance = model.get(hurt.id)?.availability;
      out.push({
        key: 'hurt', label: 'Injury watch', icon: 'medkit', color: colors.danger, player: hurt,
        reason: hurt.injuryNotes ? `${hurt.injury} · ${hurt.injuryNotes}` : `${hurt.injury} on the injury report`,
        value: chance !== undefined ? `${Math.round(chance * 100)}%` : hurt.injury ?? '', unit: chance !== undefined ? 'to play' : '',
      });
    }
    const pool = ranked.filter((p) => !used().has(p.id));
    const top = inSeason ? [...pool].sort((a, b) => (weekPoints(b.id) ?? 0) - (weekPoints(a.id) ?? 0))[0] : pool[0];
    if (top) {
      const pts = inSeason ? weekPoints(top.id) ?? top.proj : top.proj;
      out.push({
        key: 'top', label: inSeason ? 'Top projection' : 'Top draft value', icon: 'star', color: colors.info, player: top,
        reason: inSeason ? `Highest projected player in ${formatLabel(settings)}` : `+${top.vor.toFixed(0)} over a replacement ${top.pos}`,
        value: pts.toFixed(inSeason ? 1 : 0), unit: inSeason ? 'proj pts' : 'season pts',
      });
    }
    return out;
  }, [players, model, healthyModel, settings, adds, ranked, inSeason, weekPoints, support, scoring, league]);

  // First run: choose a fantasy before anything is loaded.
  if (ready && !chosen) return <Redirect href="/start" />;

  const quick = quickLinks(support.weekly);
  const subtitle = [
    support.weekly && inSeason && week ? `Week ${week}` : season ? `${season} season` : null,
    settings.leagueId ? settings.name : league.region,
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
            if (support.trending) getTrending('add', true).then(setAdds).catch(() => {});
          }}
          tintColor="#FFFFFF"
        />
      }
    >
      {/* The board. Ink chrome, identical in every league; the one sport mark is the plate. */}
      <View style={{ backgroundColor: colors.brand, paddingTop: insets.top + 10, paddingHorizontal: space.lg, paddingBottom: 52 }}>
        <View style={[styles.row, { justifyContent: 'space-between' }]}>
          <View style={[styles.row, { flexShrink: 1 }]}>
            <View
              style={{
                width: 28, height: 28, borderRadius: radius.sm, backgroundColor: sport.color,
                alignItems: 'center', justifyContent: 'center',
              }}
            >
              <Ionicons name={sport.icon as IconName} size={17} color="#FFFFFF" />
            </View>
            <Text style={{ fontFamily: FONT, color: '#FFFFFF', fontSize: 16, fontWeight: '800', marginLeft: space.sm, letterSpacing: -0.2 }}>Fantasy Scout</Text>
          </View>
          <Pressable
            onPress={() => router.push('/league')}
            accessibilityRole="button"
            accessibilityLabel={`League format ${formatLabel(settings)}. Change`}
            hitSlop={8}
            style={({ pressed }) => ({
              flexDirection: 'row', alignItems: 'center', borderWidth: 1, borderColor: 'rgba(255,255,255,0.32)',
              borderRadius: radius.pill, paddingHorizontal: space.md, paddingVertical: 7,
              backgroundColor: pressed ? 'rgba(255,255,255,0.14)' : 'transparent',
            })}
          >
            <Text style={{ fontFamily: FONT, color: '#FFFFFF', fontWeight: '700', fontSize: 13, letterSpacing: -0.1, marginRight: space.xxs }}>{formatLabel(settings)}</Text>
            <Ionicons name="chevron-down" size={13} color={colors.brandText} />
          </Pressable>
        </View>

        <Rule tone="dark" lead={colors.gold} style={{ marginTop: 12 }} />

        {/* The league in play is the state the header exists to show, so it carries the display size. */}
        <Pressable
          onPress={() => router.push('/start')}
          accessibilityRole="button"
          accessibilityLabel={`Playing ${league.fullName}. Change league`}
          hitSlop={6}
          style={({ pressed }) => [styles.row, { marginTop: 14, alignSelf: 'flex-start', opacity: pressed ? 0.65 : 1 }]}
        >
          <Text style={[styles.display, { color: '#FFFFFF' }]} numberOfLines={1}>{league.name}</Text>
          <Text style={{ fontFamily: FONT, color: colors.brandText, marginLeft: space.sm, fontSize: 14, fontWeight: '600' }}>{sport.name}</Text>
          <Ionicons name="swap-horizontal" size={16} color={colors.gold} style={{ marginLeft: space.xs }} />
        </Pressable>

        {!!subtitle && <Text style={{ fontFamily: FONT, color: colors.brandText, marginTop: space.xxs, fontSize: 14, lineHeight: 20 }}>{subtitle}</Text>}
        {support.sleeperImport && !settings.leagueId && (
          <Pressable onPress={() => router.push('/league')} accessibilityRole="link" hitSlop={8} style={{ marginTop: space.sm, alignSelf: 'flex-start' }}>
            <Text style={{ fontFamily: FONT, color: colors.gold, fontWeight: '700', fontSize: 14 }}>Import your Sleeper league →</Text>
          </Pressable>
        )}

        {/* Paper on the board. */}
        <Pressable
          onPress={() => router.navigate(withStamp({ pathname: '/players', params: { focus: '1' } }))}
          accessibilityRole="search"
          style={({ pressed }) => ({
            marginTop: 18, backgroundColor: pressed ? colors.cardAlt : colors.card, borderRadius: radius.md,
            paddingHorizontal: 13, minHeight: 46, flexDirection: 'row', alignItems: 'center',
          })}
        >
          <Ionicons name="search" size={18} color={colors.muted} />
          <Text style={{ fontFamily: FONT, color: colors.muted, fontSize: 15, marginLeft: space.sm }}>Find a player, stats or news</Text>
        </Pressable>
      </View>

      {/* The one surface in the app allowed to float. */}
      <View
        style={[
          {
            marginTop: -32, marginHorizontal: space.lg, backgroundColor: colors.card, borderRadius: radius.xl,
            borderWidth: 1, borderColor: colors.border, paddingTop: 14, overflow: 'hidden',
          },
          elev.lift,
        ]}
      >
        <Text style={[styles.h2, { paddingHorizontal: space.lg, marginBottom: 0 }]}>
          {inSeason ? "This week's edge" : 'Draft prep'}
        </Text>
        <Rule lead={colors.accent} style={{ marginTop: 11, marginHorizontal: space.lg, width: 'auto' }} />
        {edges.length === 0 && (
          <Text style={[styles.muted, { padding: space.lg }]}>
            {loading ? `Loading the latest ${league.name} players…` : 'Pull down to refresh.'}
          </Text>
        )}
        {edges.map((e, i) => (
          <Pressable
            key={e.key}
            onPress={() => router.push({ pathname: '/player/[id]', params: { id: e.player.id } })}
            accessibilityRole="button"
            accessibilityLabel={`${e.label}: ${e.player.name}. ${e.reason}`}
            style={({ pressed }) => [
              styles.row,
              {
                paddingHorizontal: space.lg, paddingVertical: 12,
                borderTopWidth: i ? 1 : 0, borderTopColor: colors.border,
                backgroundColor: pressed ? colors.cardAlt : 'transparent',
              },
            ]}
          >
            <Headshot player={e.player} size={44} />
            <View style={{ flex: 1, marginLeft: space.md }}>
              <View style={styles.row}>
                <Ionicons name={e.icon} size={12} color={e.color} />
                <Text style={{ fontFamily: FONT, color: e.color, fontWeight: '800', fontSize: 11, letterSpacing: 0.1, marginLeft: space.xxs }} numberOfLines={1}>
                  {e.label}
                </Text>
              </View>
              <Text style={{ fontFamily: FONT, color: colors.text, fontWeight: '700', fontSize: 16, letterSpacing: -0.2, marginTop: 2 }} numberOfLines={1}>
                {e.player.name} <Text style={{ fontFamily: FONT, color: colors.muted, fontWeight: '600', fontSize: 13, letterSpacing: 0 }}>{e.player.pos === 'DEF' ? 'DEF' : `${e.player.pos} ${e.player.team ?? 'FA'}`}</Text>
              </Text>
              <Text style={styles.muted} numberOfLines={1}>{e.reason}</Text>
            </View>
            <Metric value={e.value} unit={e.unit} />
          </Pressable>
        ))}
      </View>

      {/* Quick links: one ruled board, not four coloured tiles. */}
      <View style={[styles.board, { marginHorizontal: space.lg, marginTop: space.lg, flexDirection: 'row' }, elev.low]}>
        {quick.map((q, i) => (
          <Pressable
            key={q.label}
            onPress={() => router.navigate(withStamp(q.to))}
            accessibilityRole="button"
            style={({ pressed }) => ({
              flex: 1,
              alignItems: 'center',
              paddingVertical: 13,
              paddingHorizontal: space.xxs,
              borderLeftWidth: i ? 1 : 0,
              borderLeftColor: colors.border,
              backgroundColor: pressed ? colors.cardAlt : 'transparent',
            })}
          >
            <Ionicons name={q.icon} size={21} color={q.color} />
            <Text style={{ fontFamily: FONT, color: colors.text, fontSize: 12, fontWeight: '700', letterSpacing: -0.1, marginTop: space.xs }} numberOfLines={1}>
              {q.label}
            </Text>
          </Pressable>
        ))}
      </View>

      {/* Latest news */}
      <View style={{ marginTop: 26, marginHorizontal: space.lg }}>
        <View style={[styles.row, { justifyContent: 'space-between' }]}>
          <Text style={[styles.h2, { marginBottom: 0 }]}>Latest news</Text>
          <Pressable onPress={() => router.push('/news')} accessibilityRole="link" hitSlop={10}>
            <Text style={{ fontFamily: FONT, color: colors.accent, fontWeight: '700', fontSize: 14 }}>See all</Text>
          </Pressable>
        </View>
        <Rule lead={colors.accent} style={{ marginTop: 9 }} />
      </View>
      <View style={[styles.board, { marginHorizontal: space.lg, marginTop: 10 }]}>
        {news.filter((n) => n.playerIds.length > 0).slice(0, 4).map((item) => (
          <NewsCard key={item.id} item={item} players={players} />
        ))}
        {news.length === 0 && (
          <Text style={[styles.muted, { padding: 18, textAlign: 'center' }]}>{newsLoading ? 'Loading headlines…' : 'No headlines yet.'}</Text>
        )}
      </View>
    </ScrollView>
  );
}
