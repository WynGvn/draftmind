import Ionicons from '@expo/vector-icons/Ionicons';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { Stack, router } from 'expo-router';
import { useCallback, useEffect, useMemo, useState } from 'react';
import { Pressable, ScrollView, Text, View } from 'react-native';
import { Headshot } from '@/components/Headshot';
import RosterScan from '@/components/RosterScan';
import { FONT } from '@/components/typography';
import { Card, colors, H2, radius, Screen, styles } from '@/components/ui';
import { cannotPlay } from '@/lib/availability';
import { loadEspnLeague, loadFantraxNfl, loadSleeperLeague } from '@/lib/leagueSync';
import { bestLineup, closeCalls, type Seat } from '@/lib/lineup';
import { useData } from '@/lib/store';
import type { TargetPlayer } from '@/lib/waiverTargets';

/**
 * The whole lineup, decided at once.
 *
 * Start/sit here used to be a duel — add two players, find out which is better — which
 * answers the question a manager asks last. The first one is "who do I start", with the
 * whole roster in front of them, and answering that by duelling takes nine comparisons
 * and a good memory.
 *
 * The roster comes from a connected league if there is one, because then it is exact and
 * there is nothing to type. Otherwise a screenshot of the team is read on the phone.
 */
const SLOT_LABEL: Record<string, string> = {
  QB: 'QB', RB: 'RB', WR: 'WR', TE: 'TE', FLEX: 'FLEX', SUPER_FLEX: 'SUPERFLEX', K: 'K', DEF: 'DEF',
};

export default function LineupScreen() {
  const { players, byId, settings, startSitResults, matchups } = useData();
  const [rosterIds, setRosterIds] = useState<string[]>([]);
  const [source, setSource] = useState<'league' | 'scan' | null>(null);
  const [checking, setChecking] = useState(true);

  useEffect(() => {
    let live = true;
    (async () => {
      try {
        const raw = await AsyncStorage.getItem('my-team-v1');
        const team = raw ? JSON.parse(raw) : null;
        if (!team?.leagueId || team.source === 'manual' || team.source === 'draft') return;
        const loaded =
          team.source === 'sleeper' ? await loadSleeperLeague(team.leagueId)
          : team.source === 'espn' ? await loadEspnLeague(team.leagueId, team.season ?? '', players)
          : await loadFantraxNfl(team.leagueId, players);
        if (!live) return;
        const mine = loaded.teams.find((t) => t.id === team.teamId);
        if (mine?.playerIds.length) {
          setRosterIds(mine.playerIds);
          setSource('league');
        }
      } catch {
        // A league that will not load is not fatal here — the screenshot path still works.
      } finally {
        if (live) setChecking(false);
      }
    })();
    return () => { live = false; };
  }, [players]);

  const scanPool = useMemo(
    () => Object.values(players).filter((p) => p.pos !== 'DEF' && p.team).map((p) => ({ id: p.id, name: p.name, pos: p.pos, team: p.team })),
    [players],
  );

  /**
   * A rostered player with the number this screen actually decides on.
   *
   * Not the raw projection — the matchup-adjusted one, which is the whole reason a
   * start/sit call differs from a ranking. A receiver's season average does not know he
   * is facing the defence that has allowed the fewest points to receivers all year.
   */
  const asPlayer = useCallback(
    (id: string): TargetPlayer | null => {
      const p = players[id];
      if (!p) return null;
      const adjusted = startSitResults.get(id)?.adjusted;
      return {
        id, name: p.name, pos: p.pos, team: p.team,
        projection: adjusted ?? byId.get(id)?.proj ?? 0,
        out: cannotPlay(p.injury) || p.update?.playing === false,
      };
    },
    [players, byId, startSitResults],
  );

  const roster = useMemo(
    () => rosterIds.map(asPlayer).filter((p): p is TargetPlayer => p !== null),
    [rosterIds, asPlayer],
  );

  const slots = useMemo(() => {
    const { BN, ...starting } = settings.slots as Record<string, number>;
    return Object.fromEntries(Object.entries(starting).filter(([, n]) => (n ?? 0) > 0)) as Record<string, number>;
  }, [settings.slots]);

  const lineup = useMemo(() => (roster.length ? bestLineup(roster, slots) : null), [roster, slots]);
  const calls = useMemo(() => (lineup ? closeCalls(lineup, slots) : []), [lineup, slots]);

  const adjusted = matchups?.available === true;

  return (
    <Screen>
      <Stack.Screen options={{ title: 'Who to start' }} />
      <ScrollView contentContainerStyle={{ padding: 14, paddingBottom: 40 }}>
        {!roster.length && (
          <Card>
            <H2>Who should I start?</H2>
            <Text style={[styles.muted, { marginTop: 4, marginBottom: 12, lineHeight: 19 }]}>
              {checking
                ? 'Checking for a connected league…'
                : 'Screenshot your team and this fills the whole lineup — every slot, best man first, with the close calls flagged. Connect a league in My Team and it does it without the screenshot.'}
            </Text>
            <RosterScan pool={scanPool} onFound={(ids) => { setRosterIds(ids); setSource('scan'); }} label="Scan my team" />
          </Card>
        )}

        {lineup && (
          <>
            <Card>
              <View style={{ flexDirection: 'row', alignItems: 'baseline', justifyContent: 'space-between' }}>
                <H2>Start these</H2>
                <Text style={{ fontFamily: FONT, color: colors.accent, fontWeight: '700', fontSize: 18 }}>
                  {lineup.total.toFixed(1)}
                </Text>
              </View>
              <Text style={[styles.muted, { marginTop: 2, marginBottom: 10, fontSize: 12 }]}>
                {adjusted
                  ? 'Projected points, adjusted for each matchup.'
                  : "Projected points. This week's matchup adjustments aren't loaded, so these are straight projections."}
                {source === 'scan' ? ' Read from your screenshot.' : source === 'league' ? ' From your connected league.' : ''}
              </Text>
              {lineup.starters.map((seat, i) => (
                <SeatRow key={`${seat.slot}-${i}`} seat={seat} />
              ))}
            </Card>

            {calls.length > 0 && (
              <Card>
                <H2>Close calls</H2>
                <Text style={[styles.muted, { marginTop: 2, marginBottom: 10, fontSize: 12, lineHeight: 18 }]}>
                  Inside two points, which is smaller than these projections can actually resolve. Your own read on
                  a snap count or a weather report is worth more than the gap here.
                </Text>
                {calls.map((c) => (
                  <Text key={c.starter.id} style={[styles.muted, { marginBottom: 7, lineHeight: 18 }]}>
                    <Text style={{ fontFamily: FONT, color: colors.text, fontWeight: '600' }}>{c.starter.name}</Text>
                    {' over '}
                    <Text style={{ fontFamily: FONT, color: colors.text, fontWeight: '600' }}>{c.over.name}</Text>
                    {` at ${SLOT_LABEL[c.slot] ?? c.slot} by ${c.margin.toFixed(1)}.`}
                  </Text>
                ))}
              </Card>
            )}

            {lineup.bench.length > 0 && (
              <Card>
                <H2>Bench</H2>
                <View style={{ marginTop: 6 }}>
                  {lineup.bench.map((p) => (
                    <SeatRow key={p.id} seat={{ slot: 'BN', player: p }} dim />
                  ))}
                </View>
              </Card>
            )}

            <Pressable
              onPress={() => router.push({ pathname: '/week', params: { view: 'startsit' } })}
              accessibilityRole="link"
              style={({ pressed }) => ({
                flexDirection: 'row',
                alignItems: 'center',
                padding: 13,
                borderRadius: radius.lg,
                backgroundColor: pressed ? colors.cardAlt : colors.card,
                marginBottom: 12,
              })}
            >
              <Ionicons name="git-compare" size={18} color={colors.accent} />
              <Text style={{ fontFamily: FONT, color: colors.text, fontWeight: '600', fontSize: 14, flex: 1, marginLeft: 10 }}>
                Weighing two players against each other?
              </Text>
              <Ionicons name="chevron-forward" size={16} color={colors.muted} />
            </Pressable>

            {lineup.empty.length > 0 && (
              <Card>
                <H2>Nobody to start</H2>
                <Text style={[styles.muted, { marginTop: 4, lineHeight: 19 }]}>
                  No one on this roster can fill {lineup.empty.map((s) => SLOT_LABEL[s] ?? s).join(', ')}.
                  {source === 'scan' ? ' If that looks wrong, the screenshot may have missed a name — scan it again.' : ''}
                </Text>
              </Card>
            )}
          </>
        )}
      </ScrollView>
    </Screen>
  );
}

function SeatRow({ seat, dim }: { seat: Seat; dim?: boolean }) {
  const { players } = useData();
  const p = seat.player;
  return (
    <View style={{ flexDirection: 'row', alignItems: 'center', paddingVertical: 7 }}>
      <View style={{ width: 44 }}>
        <Text style={{ fontFamily: FONT, color: colors.muted, fontWeight: '700', fontSize: 11 }}>
          {SLOT_LABEL[seat.slot] ?? seat.slot}
        </Text>
      </View>
      {p ? (
        <>
          <Headshot player={players[p.id] ?? ({ id: p.id, name: p.name, pos: p.pos, team: p.team } as never)} size={32} />
          <View style={{ flex: 1, marginLeft: 9 }}>
            <Text style={{ fontFamily: FONT, color: dim ? colors.textSoft : colors.text, fontWeight: '600', fontSize: 14 }} numberOfLines={1}>
              {p.name}
            </Text>
            <Text style={{ fontFamily: FONT, color: colors.muted, fontSize: 11 }} numberOfLines={1}>
              {p.pos}{p.team ? ` · ${p.team}` : ''}{p.out ? ' · out' : ''}
            </Text>
          </View>
          <Text style={{ fontFamily: FONT, color: p.out ? colors.danger : dim ? colors.muted : colors.text, fontWeight: '700', fontSize: 15, fontVariant: ['tabular-nums'] }}>
            {p.out ? '—' : p.projection.toFixed(1)}
          </Text>
        </>
      ) : (
        <Text style={[styles.muted, { flex: 1, marginLeft: 9 }]}>Nobody available</Text>
      )}
    </View>
  );
}
