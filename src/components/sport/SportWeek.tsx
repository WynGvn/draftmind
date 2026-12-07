import { FONT } from '@/components/typography';
import { plural } from '@/lib/multi/project';
import Ionicons from '@expo/vector-icons/Ionicons';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { useEffect, useMemo, useState } from 'react';
import { Pressable, ScrollView, Text, View } from 'react-native';
import { Button, Card, Chip, colors, H2, styles } from '@/components/ui';
import { weekValue } from '@/lib/multi/engine';
import type { SPlayer } from '@/lib/multi/types';
import { EmptyNote, pts, SPlayerPicker, SPlayerRow, SportGate, useSportBundle } from './common';

// ---------- Start / Sit ----------

export function SportStartSit() {
  const { sportId, sport, data, error, refresh, byId } = useSportBundle();
  const [ids, setIds] = useState<string[]>([]);
  const [picking, setPicking] = useState(false);
  const [pos, setPos] = useState('ALL');
  const key = `sport-startsit-${sportId}`;

  useEffect(() => {
    AsyncStorage.getItem(key)
      .then((v) => setIds(v ? (JSON.parse(v) as string[]) : []))
      .catch(() => setIds([]));
  }, [key]);
  const save = (next: string[]) => {
    setIds(next);
    AsyncStorage.setItem(key, JSON.stringify(next)).catch(() => {});
  };

  const inSeason = data?.phase === 'in season';
  const compared = useMemo(
    () => ids.map((id) => byId.get(id)).filter((p): p is SPlayer => !!p).sort((a, b) => weekValue(b) - weekValue(a)),
    [ids, byId],
  );
  const best = useMemo(
    () => (data ? [...data.players].filter((p) => pos === 'ALL' || p.positions.includes(pos)).sort((a, b) => weekValue(b) - weekValue(a)).slice(0, 25) : []),
    [data, pos],
  );

  return (
    <SportGate data={data} error={error} refresh={() => refresh(true)}>
      {() => (
        <ScrollView contentContainerStyle={{ padding: 14, paddingBottom: 40 }}>
          <Card>
            <H2>Who should I start?</H2>
            <Text style={[styles.muted, { marginBottom: 10 }]}>
              {inSeason
                ? `Add the players you're deciding between. Verdicts use this week's projection: ${plural(sport.periodLabel)} on the schedule, recent form and injury status.`
                : `${sport.name} is in its offseason, so this compares projected points per ${sport.periodLabel} for next season.`}
            </Text>
            {compared.map((p, i) => {
              const v = weekValue(p);
              const verdict = p.availability === 0 ? 'Out' : inSeason && !p.week.games ? 'No games' : i === 0 ? 'Start' : v >= weekValue(compared[0]) * 0.9 ? 'Close call' : 'Sit';
              const color = verdict === 'Start' ? colors.good : verdict === 'Close call' ? colors.warn : colors.danger;
              return (
                <View key={p.id} style={{ borderTopWidth: 1, borderTopColor: colors.border }}>
                  <SPlayerRow
                    player={p}
                    sport={sport}
                    sub={inSeason ? `${p.week.games} ${p.week.games === 1 ? sport.periodLabel : plural(sport.periodLabel)}${p.week.opp.length ? `: ${p.week.opp.join(', ')}` : ''}` : `${pts(p.projPerGame)} per ${sport.periodLabel}`}
                    right={
                      <View style={{ alignItems: 'flex-end' }}>
                        <Text style={{ fontFamily: FONT, fontWeight: '900', fontSize: 17, color: colors.text }}>{pts(v)}</Text>
                        <Text style={{ fontFamily: FONT, color, fontWeight: '800', fontSize: 12 }}>{verdict}</Text>
                      </View>
                    }
                  />
                  <View style={[styles.row, { paddingHorizontal: 14, paddingBottom: 8, justifyContent: 'space-between' }]}>
                    <Text style={[styles.muted, { flex: 1 }]} numberOfLines={2}>{p.note}{p.status ? ` · ${p.status}, ${Math.round(p.availability * 100)}% to play` : ''}</Text>
                    <Pressable onPress={() => save(ids.filter((x) => x !== p.id))} hitSlop={10} accessibilityRole="button" accessibilityLabel={`Remove ${p.name}`}>
                      <Ionicons name="close-circle" size={20} color={colors.muted} />
                    </Pressable>
                  </View>
                </View>
              );
            })}
            <View style={{ height: 8 }} />
            <Button label={compared.length ? 'Add another player' : 'Add players to compare'} onPress={() => setPicking(true)} kind={compared.length ? 'secondary' : 'primary'} />
            {compared.length > 0 && (
              <Pressable onPress={() => save([])} accessibilityRole="button" style={{ alignSelf: 'center', marginTop: 10 }}>
                <Text style={{ fontFamily: FONT, color: colors.muted, fontWeight: '600' }}>Clear</Text>
              </Pressable>
            )}
          </Card>

          <H2>{inSeason ? 'Best plays this week' : 'Best per game'}</H2>
          <ScrollView horizontal showsHorizontalScrollIndicator={false} style={{ marginBottom: 4 }}>
            {['ALL', ...sport.positions].map((p) => (
              <Chip key={p} label={p} active={pos === p} onPress={() => setPos(p)} />
            ))}
          </ScrollView>
          <View style={{ backgroundColor: colors.card, borderRadius: 14, borderWidth: 1, borderColor: colors.border, overflow: 'hidden' }}>
            {best.map((p) => (
              <SPlayerRow key={p.id} player={p} sport={sport} sub={inSeason ? `${p.week.games}× ${p.week.opp.slice(0, 3).join(' ')}` : undefined} right={pts(weekValue(p))} />
            ))}
          </View>

          <SPlayerPicker
            visible={picking}
            title="Add a player"
            players={data!.players}
            sport={sport}
            exclude={new Set(ids)}
            right={(p) => pts(weekValue(p))}
            onPick={(p) => {
              save([...ids, p.id]);
              setPicking(false);
            }}
            onClose={() => setPicking(false)}
          />
        </ScrollView>
      )}
    </SportGate>
  );
}

// ---------- Waivers ----------

type WaiverTab = 'trending' | 'hot' | 'schedule' | 'drops';

export function SportWaivers() {
  const { sport, data, error, refresh, teams } = useSportBundle();
  const hasAdds = !!data?.players.some((p) => p.adds);
  const [tab, setTab] = useState<WaiverTab>('trending');
  useEffect(() => {
    if (data && !hasAdds && tab === 'trending') setTab('hot');
  }, [data, hasAdds, tab]);

  const starters = teams * sport.slots.reduce((n, s) => n + s.count, 0);
  const list = useMemo(() => {
    if (!data) return [] as { p: SPlayer; right: string; sub: string }[];
    const ps = data.players;
    if (tab === 'trending')
      return ps.filter((p) => p.adds).sort((a, b) => (b.adds ?? 0) - (a.adds ?? 0)).slice(0, 30)
        .map((p) => ({ p, right: (p.adds ?? 0).toLocaleString(), sub: `${p.owned != null ? `${p.owned}% owned · ` : ''}${pts(weekValue(p))} proj` }));
    if (tab === 'drops')
      return ps.filter((p) => p.drops).sort((a, b) => (b.drops ?? 0) - (a.drops ?? 0)).slice(0, 30)
        .map((p) => ({ p, right: (p.drops ?? 0).toLocaleString(), sub: p.status ?? `${pts(p.fppg)} per ${sport.periodLabel}` }));
    if (tab === 'schedule') {
      const most = Math.max(0, ...ps.map((p) => p.week.games));
      return ps.filter((p) => p.week.games >= Math.max(2, most - 1) && p.rank > starters * 0.7 && p.availability > 0.5)
        .sort((a, b) => weekValue(b) - weekValue(a)).slice(0, 30)
        .map((p) => ({ p, right: pts(weekValue(p)), sub: `${p.week.games} ${plural(sport.periodLabel)}: ${p.week.opp.join(', ')}` }));
    }
    // Hot: playing better lately than his season numbers, outside the obvious starters.
    return ps.filter((p) => p.recent != null && p.rank > starters * 0.7 && p.availability > 0.5 && p.recent > p.fppg)
      .sort((a, b) => (b.recent ?? 0) - b.fppg - ((a.recent ?? 0) - a.fppg)).slice(0, 30)
      .map((p) => ({ p, right: pts(p.recent ?? 0), sub: `${pts(p.recent ?? 0)} lately vs ${pts(p.fppg)} season` }));
  }, [data, tab, starters, sport.periodLabel]);

  const tabs: { v: WaiverTab; label: string }[] = [
    ...(hasAdds ? [{ v: 'trending' as const, label: sport.id === 'epl' ? 'Most transferred in' : 'Most added' }] : []),
    { v: 'hot', label: 'Hot lately' },
    ...(data?.phase === 'in season' && sport.group !== 'Soccer' ? [{ v: 'schedule' as const, label: 'Busy schedule' }] : []),
    ...(data?.players.some((p) => p.drops) ? [{ v: 'drops' as const, label: sport.id === 'epl' ? 'Most transferred out' : 'Most dropped' }] : []),
  ];

  return (
    <SportGate data={data} error={error} refresh={() => refresh(true)}>
      {() => (
        <ScrollView contentContainerStyle={{ paddingBottom: 40 }}>
          <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ paddingHorizontal: 14, paddingTop: 10 }}>
            {tabs.map((t) => (
              <Chip key={t.v} label={t.label} active={tab === t.v} onPress={() => setTab(t.v)} />
            ))}
          </ScrollView>
          <Text style={[styles.muted, { paddingHorizontal: 14, marginBottom: 6 }]}>
            {tab === 'trending'
              ? sport.id === 'epl' ? 'Players Fantasy Premier League managers are bringing in for the next gameweek.' : 'Players added most in Sleeper leagues in the last day.'
              : tab === 'drops' ? 'Players being let go the most.'
              : tab === 'schedule' ? `Players outside the usual starters with the most ${plural(sport.periodLabel)} this week: more chances to score.`
              : `Players outside the usual starters scoring more over the last two weeks than their season average.`}
          </Text>
          <View style={{ backgroundColor: colors.card, borderTopWidth: 1, borderBottomWidth: 1, borderColor: colors.border }}>
            {list.map(({ p, right, sub }) => (
              <SPlayerRow key={p.id} player={p} sport={sport} sub={sub} right={right} />
            ))}
            {!list.length && <EmptyNote text={data!.phase === 'in season' ? 'Nothing here right now.' : `${sport.name} is in its offseason; waiver activity starts with the new season.`} />}
          </View>
        </ScrollView>
      )}
    </SportGate>
  );
}

// ---------- Injuries ----------

export function SportInjuries() {
  const { sport, data, error, refresh } = useSportBundle();
  const list = useMemo(() => (data ? data.players.filter((p) => p.status).slice(0, 80) : []), [data]);
  return (
    <SportGate data={data} error={error} refresh={() => refresh(true)}>
      {() => (
        <ScrollView contentContainerStyle={{ paddingBottom: 40 }}>
          <Text style={[styles.muted, { padding: 14, paddingBottom: 6 }]}>
            Injured and doubtful players, most valuable first, with our chance they play this {sport.periodLabel === 'match' ? 'round' : 'week'}.
          </Text>
          <View style={{ backgroundColor: colors.card, borderTopWidth: 1, borderBottomWidth: 1, borderColor: colors.border }}>
            {list.map((p) => (
              <SPlayerRow key={p.id} player={p} sport={sport} sub={p.injury ?? p.status ?? ''} right={`${Math.round(p.availability * 100)}%`} />
            ))}
            {!list.length && <EmptyNote text="No injuries listed right now." />}
          </View>
        </ScrollView>
      )}
    </SportGate>
  );
}
