import { Stack } from 'expo-router';
import { useCallback, useEffect, useMemo, useState } from 'react';
import { Pressable, ScrollView, Text, View } from 'react-native';
import { Headshot } from '@/components/Headshot';
import RosterScan from '@/components/RosterScan';
import { FONT } from '@/components/typography';
import { Card, colors, H2, Screen, styles } from '@/components/ui';
import { rosterSize } from '@/lib/scoring';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { loadEspnLeague, loadFantraxNfl, loadSleeperLeague, type SyncedLeague } from '@/lib/leagueSync';
import { getTrending, type TrendingEntry } from '@/lib/sleeper';
import { useData } from '@/lib/store';
import { cannotPlay } from '@/lib/availability';
import { worthIt } from '@/lib/wins';
import { freeAgents, waiverTargets, type TargetPlayer } from '@/lib/waiverTargets';

/**
 * Who to pick up, worked out from the team you already have.
 *
 * The trending list answers "who is everyone adding", which is a different question
 * from "who should I add". This one starts from the roster: fill the lineup, find the
 * weakest man holding a starting place, and show who beats him and by how much.
 */
export default function PickupsScreen() {
  const { players, ranked, byId, settings, nfl } = useData();
  const [rosterIds, setRosterIds] = useState<string[]>([]);
  const [adds, setAdds] = useState<TrendingEntry[]>([]);
  const [league, setLeague] = useState<SyncedLeague | null>(null);
  const [loadingLeague, setLoadingLeague] = useState(true);

  useEffect(() => {
    getTrending('add').then(setAdds).catch(() => {});
  }, []);

  /**
   * Use the league if one is connected.
   *
   * It carries every team's roster, which answers the one question a screenshot cannot:
   * who is actually free. It also already knows which team is yours, so there is
   * nothing to scan.
   */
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
        setLeague(loaded);
        const mine = loaded.teams.find((t) => t.id === team.teamId);
        if (mine) setRosterIds(mine.playerIds);
      } catch {
        // A league that will not load is not an error here: scanning still works.
      } finally {
        if (live) setLoadingLeague(false);
      }
    })();
    return () => { live = false; };
  }, [players]);

  const scanPool = useMemo(
    () => Object.values(players).filter((p) => p.pos !== 'DEF' && p.team).map((p) => ({ id: p.id, name: p.name, pos: p.pos, team: p.team })),
    [players],
  );

  const addCount = useMemo(() => new Map(adds.map((a) => [a.player_id, a.count])), [adds]);

  /**
   * A scanned player, with his projection where there is one.
   *
   * Deliberately built from the player list rather than the ranked board: the board
   * leaves out anyone on IR, and reading the roster through it quietly deleted the two
   * injured men from a scanned team. That is the worst possible pair to lose — an
   * injured starter is the whole reason somebody is looking for a pickup — and it left
   * the reader looking at a roster that was not theirs. No projection means no claim on
   * a starting place, which is the right answer for a man who is not playing.
   */
  const asTarget = useCallback(
    (id: string): TargetPlayer | null => {
      const p = players[id];
      if (!p) return null;
      const r = byId.get(id);
      return {
        id, name: p.name, pos: p.pos, team: p.team,
        projection: r?.proj ?? 0,
        adds: addCount.get(id) ?? 0,
        out: cannotPlay(p.injury) || p.update?.playing === false,
      };
    },
    [players, byId, addCount],
  );

  /**
   * Weeks a pickup can still earn you something.
   *
   * Most leagues finish in week 17, so a claim in week 15 is buying three games, not a
   * season. Pricing it as a season would flatter every late pickup.
   */
  const weeksLeft = useMemo(() => Math.max(0, 17 - (nfl?.week ?? 17) + 1), [nfl?.week]);

  const roster = useMemo(
    () => rosterIds.map(asTarget).filter((p): p is TargetPlayer => p !== null),
    [rosterIds, asTarget],
  );

  /**
   * Players who could plausibly be free.
   *
   * Everyone-not-on-your-roster is not a waiver list: it offered Justin Jefferson as a
   * pickup, which is not advice, it is noise. In a league of this size the first
   * teams × roster-size players on the board are all on somebody's team, so the
   * candidates start below that line — plus anyone being added in numbers right now,
   * since being added is proof he was available.
   */
  const pool = useMemo(() => {
    const everyone = ranked.filter((r) => r.team);
    // With a league connected there is nothing to estimate: anyone on none of its
    // rosters is free, which is the same list the league's own waiver page shows.
    if (league) {
      return freeAgents(everyone, league.teams)
        .map((r) => asTarget(r.id))
        .filter((p): p is TargetPlayer => p !== null);
    }
    const draftedDepth = settings.teams * rosterSize(settings);
    return everyone
      .filter((r, i) => i >= draftedDepth || (addCount.get(r.id) ?? 0) > 0)
      .map((r) => asTarget(r.id))
      .filter((p): p is TargetPlayer => p !== null);
  }, [ranked, asTarget, settings, addCount, league]);

  const targets = useMemo(
    () => (roster.length ? waiverTargets(roster, pool, settings.slots as Record<string, number>, { limit: 10 }) : []),
    [roster, pool, settings.slots],
  );

  return (
    <Screen>
      <Stack.Screen options={{ title: 'Who to pick up' }} />
      <ScrollView contentContainerStyle={{ padding: 14, paddingBottom: 40 }}>
        <Card>
          <H2>{league ? league.name : 'Start with your team'}</H2>
          <Text style={[styles.text, { marginTop: 6, lineHeight: 20 }]}>
            {league
              ? 'Your league is connected, so these are the players nobody has rostered — not a guess at who might be free. Figures are points a week, and what that is worth in wins.'
              : 'Screenshot your roster and this works out who is worth a claim — measured against the weakest man currently in your starting lineup, not against a league-wide leaderboard. Figures are points a week, and what that is worth in wins.'}
          </Text>
          {!league && !loadingLeague && (
            <>
              <RosterScan pool={scanPool} onFound={(found) => setRosterIds((ids) => [...new Set([...ids, ...found])])} />
              <Text style={[styles.muted, { fontSize: 12, marginTop: 10, lineHeight: 17 }]}>
                Connect your league in Report Card and this gets exact: it can then see every team&apos;s roster
                and tell you who is genuinely unowned.
              </Text>
            </>
          )}
        </Card>

        {roster.length > 0 && (
          <Card style={{ marginTop: 14 }}>
            <H2>Your team, as read</H2>
            <Text style={[styles.muted, { marginBottom: 8, fontSize: 12 }]}>
              Tap anyone who should not be here.
            </Text>
            {roster.map((p) => (
              <Pressable
                key={p.id}
                onPress={() => setRosterIds((ids) => ids.filter((x) => x !== p.id))}
                style={[styles.row, { paddingVertical: 6 }]}
              >
                {players[p.id] && <Headshot player={players[p.id]} size={28} />}
                <Text style={[styles.text, { flex: 1, marginLeft: 8 }]}>{p.name}</Text>
                <Text style={styles.muted}>
                  {p.pos} · {players[p.id]?.injury ? players[p.id].injury : p.projection.toFixed(1)}
                </Text>
                <Text style={{ fontFamily: FONT, color: colors.muted, marginLeft: 10 }}>✕</Text>
              </Pressable>
            ))}
          </Card>
        )}

        {targets.length > 0 && (
          <Card style={{ marginTop: 14 }}>
            <H2>Worth a claim</H2>
            <Text style={[styles.muted, { marginBottom: 10, fontSize: 12, lineHeight: 17 }]}>
              {league
                ? `Free in ${league.name} as of now — nobody in the league has them.`
                : 'Availability is the one thing this cannot see — a screenshot of your team says nothing about who else is rostered. Check each man is actually free in your league.'}
            </Text>
            {targets.map((t) => (
              <View key={t.player.id} style={{ paddingVertical: 9, borderTopWidth: 1, borderTopColor: colors.border }}>
                <View style={{ flexDirection: 'row', alignItems: 'center' }}>
                  {players[t.player.id] && <Headshot player={players[t.player.id]} size={34} />}
                  <View style={{ flex: 1, marginLeft: 9 }}>
                    <Text style={{ fontFamily: FONT, color: colors.text, fontWeight: '800', fontSize: 15 }}>
                      {t.player.name}
                    </Text>
                    <Text style={[styles.muted, { fontSize: 12, marginTop: 1 }]}>
                      {t.player.pos} · {t.player.team}
                      {t.replaces ? ` · over ${t.replaces.name}` : ' · fills an empty spot'}
                    </Text>
                  </View>
                  <View style={{ alignItems: 'flex-end' }}>
                    <Text style={{ fontFamily: FONT, color: colors.accent, fontWeight: '800', fontSize: 16 }}>
                      +{t.gain.toFixed(1)}
                    </Text>
                    <Text style={[styles.muted, { fontSize: 11 }]}>pts a week</Text>
                  </View>
                </View>
                <Text style={[styles.muted, { fontSize: 11, marginTop: 4 }]}>
                  {worthIt(t.gain, weeksLeft)}
                </Text>
                {t.adds > 0 && (
                  <Text style={[styles.muted, { fontSize: 11, marginTop: 2 }]}>
                    Added in {t.adds.toLocaleString()} leagues today — likely gone soon.
                  </Text>
                )}
              </View>
            ))}
          </Card>
        )}

        {roster.length > 0 && targets.length === 0 && (
          <Card style={{ marginTop: 14 }}>
            <H2>Nothing worth a claim</H2>
            <Text style={[styles.text, { marginTop: 6, lineHeight: 20 }]}>
              Nobody available projects better than what you are already starting. That is a good problem.
            </Text>
          </Card>
        )}
      </ScrollView>
    </Screen>
  );
}
