import { FONT } from '@/components/typography';
import { plural } from '@/lib/multi/project';
import Ionicons from '@expo/vector-icons/Ionicons';
import { router, useFocusEffect, type Href } from 'expo-router';
import { setStatusBarStyle } from 'expo-status-bar';
import { useCallback, useMemo } from 'react';
import { Pressable, RefreshControl, ScrollView, Text, View } from 'react-native';
import { AppHeader } from '@/components/AppHeader';
import { colors, compactCount, styles } from '@/components/ui';
import { weekValue } from '@/lib/multi/engine';
import type { SPlayer } from '@/lib/multi/types';
import { timeAgo } from '@/lib/newsParse';
import { pts, SportGate, SPhoto, useSportBundle } from './common';
import { SNewsCard } from './SNewsCard';

type IconName = React.ComponentProps<typeof Ionicons>['name'];

const withStamp = (to: Href): Href => (typeof to === 'string' ? to : { ...to, params: { ...(to.params ?? {}), t: String(Date.now()) } });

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
  player: SPlayer;
  reason: string;
  value: string;
  unit: string;
}

export function SportHome() {
  const { sport, data, error, refresh, loading, teams, byId } = useSportBundle();

  useFocusEffect(
    useCallback(() => {
      setStatusBarStyle('light');
      return () => setStatusBarStyle('light');
    }, []),
  );

  const edges = useMemo(() => {
    if (!data) return [];
    const out: Edge[] = [];
    const used = () => new Set(out.map((e) => e.player.id));
    const inSeason = data.phase === 'in season';
    const starters = teams * sport.slots.reduce((n, s) => n + s.count, 0);
    // Hot pickup: platform adds first, then strong recent form from outside the starters.
    const hot =
      [...data.players].filter((p) => (p.adds ?? 0) > 0).sort((a, b) => (b.adds ?? 0) - (a.adds ?? 0))[0] ??
      data.players.filter((p) => p.rank > starters && p.recent != null && p.recent > p.fppg * 1.25 && p.availability > 0.5).sort((a, b) => (b.recent ?? 0) - (a.recent ?? 0))[0];
    if (hot && inSeason) {
      out.push({
        key: 'hot', label: 'Waiver pickup', icon: 'trending-up', color: '#12A76B', player: hot,
        reason: hot.adds ? `${hot.adds.toLocaleString()} ${sport.id === 'epl' ? 'FPL transfers in' : 'Sleeper adds'} this round` : `${pts(hot.recent ?? 0)} pts per ${sport.periodLabel} lately, ${pts(hot.fppg)} on the season`,
        value: hot.adds ? compactCount(hot.adds) : pts(hot.recent ?? 0),
        unit: hot.adds ? 'adds' : 'recent',
      });
    }
    const hurt = data.players.find((p) => p.status && p.availability < 0.8 && p.rank <= starters && !used().has(p.id));
    if (hurt) {
      out.push({
        key: 'hurt', label: 'Injury watch', icon: 'medkit', color: colors.danger, player: hurt,
        reason: `${hurt.status}${hurt.injury ? ` · ${hurt.injury}` : ''}`.slice(0, 70),
        value: `${Math.round(hurt.availability * 100)}%`, unit: 'to play',
      });
    }
    const top = [...data.players].filter((p) => !used().has(p.id)).sort((a, b) => weekValue(b) - weekValue(a))[0];
    if (top) {
      out.push({
        key: 'top', label: inSeason ? 'Top projection this week' : 'Top player', icon: 'star', color: '#4790E8', player: top,
        reason: inSeason && top.week.games ? `${top.week.games} ${top.week.games === 1 ? sport.periodLabel : plural(sport.periodLabel)}: ${top.week.opp.join(', ')}` : `#1 for ${data.season}: ${pts(top.fppg)} pts per ${sport.periodLabel}`,
        value: pts(inSeason ? weekValue(top) : top.fppg), unit: inSeason ? 'proj pts' : `per ${sport.periodLabel}`,
      });
    }
    if (inSeason) {
      // Busy schedule: most games this week among players outside the top group.
      const busiest = Math.max(0, ...data.players.map((p) => p.week.games));
      const busy = data.players.filter((p) => p.week.games === busiest && busiest > 1 && p.rank > starters * 0.6 && p.availability > 0.6 && !used().has(p.id)).sort((a, b) => weekValue(b) - weekValue(a))[0];
      if (busy) {
        out.push({
          key: 'busy', label: `${busiest}-${sport.periodLabel} week`, icon: 'calendar', color: '#CC7E06', player: busy,
          reason: `Plays ${busy.week.opp.join(', ')}`, value: pts(weekValue(busy)), unit: 'proj pts',
        });
      }
    }
    return out;
  }, [data, sport, teams]);

  return (
    <View style={{ flex: 1, backgroundColor: colors.bg }}>
      <ScrollView
        contentContainerStyle={{ paddingBottom: 30 }}
        refreshControl={<RefreshControl refreshing={loading && !!data} onRefresh={() => refresh(true)} tintColor="#FFFFFF" />}
      >
        <AppHeader
          sport={sport.id}
          bg={colors.brand}
          subtitle={data ? `${sport.name} ${data.season} · ${data.phase === 'in season' ? 'in season' : 'offseason'} · updated ${timeAgo(Date.parse(data.generatedAt))}` : sport.name}
          onSearch={() => router.push('/players')}
        />

        <View style={{ marginTop: -40, paddingHorizontal: 14 }}>
          <SportGate data={data} error={error} refresh={() => refresh(true)}>
            {() => (
              <>
                <View style={{ backgroundColor: colors.card, borderRadius: 16, borderWidth: 1, borderColor: colors.border, paddingVertical: 6, marginBottom: 12 }}>
                  <Text style={[styles.h2, { paddingHorizontal: 14, paddingTop: 8 }]}>{data!.phase === 'in season' ? "This week's edge" : 'Get ready for next season'}</Text>
                  {edges.map((e) => (
                    <Pressable
                      key={e.key}
                      onPress={() => router.push({ pathname: '/sp/[id]', params: { id: e.player.id } })}
                      accessibilityRole="button"
                      style={({ pressed }) => [styles.row, { paddingHorizontal: 14, paddingVertical: 10, borderTopWidth: 1, borderTopColor: colors.border, backgroundColor: pressed ? colors.cardAlt : 'transparent' }]}
                    >
                      <SPhoto player={e.player} sport={sport} size={46} />
                      <View style={{ flex: 1, marginLeft: 10 }}>
                        <View style={styles.row}>
                          <Ionicons name={e.icon} size={13} color={e.color} />
                          <Text style={{ fontFamily: FONT, color: e.color, fontWeight: '800', fontSize: 12, marginLeft: 4 }}>{e.label}</Text>
                        </View>
                        <Text style={[styles.text, { fontFamily: FONT, fontWeight: '800' }]} numberOfLines={1}>
                          {e.player.name} <Text style={styles.muted}>{e.player.pos} {e.player.team ?? ''}</Text>
                        </Text>
                        <Text style={styles.muted} numberOfLines={1}>{e.reason}</Text>
                      </View>
                      <View style={{ alignItems: 'flex-end', marginLeft: 8 }}>
                        <Text style={{ fontFamily: FONT, fontSize: 20, fontWeight: '900', color: colors.text }}>{e.value}</Text>
                        <Text style={{ fontFamily: FONT, color: colors.muted, fontSize: 11 }}>{e.unit}</Text>
                      </View>
                    </Pressable>
                  ))}
                </View>

                <View style={{ flexDirection: 'row', gap: 8, marginBottom: 14 }}>
                  {QUICK.map((q) => (
                    <Pressable
                      key={q.label}
                      onPress={() => router.navigate(withStamp(q.to))}
                      accessibilityRole="button"
                      style={({ pressed }) => ({ flex: 1, backgroundColor: colors.card, borderRadius: 14, borderWidth: 1, borderColor: colors.border, paddingVertical: 12, alignItems: 'center', opacity: pressed ? 0.7 : 1 })}
                    >
                      <Ionicons name={q.icon} size={22} color={q.color} />
                      <Text style={{ fontFamily: FONT, fontSize: 12, fontWeight: '700', color: colors.text, marginTop: 4 }} numberOfLines={1}>{q.label}</Text>
                    </Pressable>
                  ))}
                </View>

                <View style={[styles.row, { justifyContent: 'space-between', marginBottom: 6 }]}>
                  <Text style={[styles.h2, { marginBottom: 0 }]}>Latest news</Text>
                  <Pressable onPress={() => router.push('/snews')} accessibilityRole="button" hitSlop={10}>
                    <Text style={{ fontFamily: FONT, color: colors.accent, fontWeight: '700' }}>See all</Text>
                  </Pressable>
                </View>
                <View style={{ backgroundColor: colors.card, borderRadius: 14, borderWidth: 1, borderColor: colors.border, overflow: 'hidden' }}>
                  {data!.news.slice(0, 5).map((n) => (
                    <SNewsCard key={n.id} item={n} byId={byId} />
                  ))}
                  {!data!.news.length && <Text style={[styles.muted, { padding: 14 }]}>No news right now.</Text>}
                </View>
              </>
            )}
          </SportGate>

          <Pressable onPress={() => router.push('/about')} accessibilityRole="link" hitSlop={8} style={{ marginTop: 22, marginBottom: 6 }}>
            <Text style={[styles.muted, { textAlign: 'center' }]}>About, sources and your privacy</Text>
          </Pressable>
        </View>
      </ScrollView>
    </View>
  );
}
