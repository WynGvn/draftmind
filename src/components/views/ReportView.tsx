import AsyncStorage from '@react-native-async-storage/async-storage';
import Ionicons from '@expo/vector-icons/Ionicons';
import { router } from 'expo-router';
import { useCallback, useEffect, useMemo, useState } from 'react';
import { Pressable, ScrollView, Text, TextInput, View } from 'react-native';
import { FONT } from '@/components/typography';
import { Headshot } from '@/components/Headshot';
import { PlayerPicker } from '@/components/PlayerPicker';
import { Button, Card, Chip, colors, H2, Screen, styles } from '@/components/ui';
import { findNextManUp } from '@/lib/insights';
import { loadEspnLeague, loadSleeperLeague, matchRosterText, SyncError, type SyncedLeague } from '@/lib/leagueSync';
import { gradeTeam, type GroupGrade, type Letter, type PickReview } from '@/lib/reportCard';
import { formatLabel } from '@/lib/scoring';
import { findUser, getUserLeagues, type SleeperLeague } from '@/lib/sleeper';
import { useData } from '@/lib/store';
import type { Player } from '@/lib/types';
import { useTradeValues } from '@/lib/useTradeValues';

const MY_TEAM_KEY = 'my-team-v1';

interface MyTeam {
  source: 'sleeper' | 'espn' | 'manual';
  leagueId?: string;
  season?: string;
  teamId?: string;
  teamName?: string;
  playerIds?: string[];
}

const GRADE_COLOR: Record<Letter, string> = {
  'A+': '#0F7A4B', A: '#0F7A4B', B: '#3F7A2A', C: '#4A5568', D: '#9A5B00', F: '#C32B22',
};

export function ReportView() {
  const { support, league: fantasyLeague } = useData();
  const [myTeam, setMyTeam] = useState<MyTeam | null | undefined>(undefined);

  useEffect(() => {
    AsyncStorage.getItem(MY_TEAM_KEY)
      .then((raw) => setMyTeam(raw ? (JSON.parse(raw) as MyTeam) : null))
      .catch(() => setMyTeam(null));
  }, []);

  const save = (t: MyTeam | null) => {
    setMyTeam(t);
    if (t) AsyncStorage.setItem(MY_TEAM_KEY, JSON.stringify(t)).catch(() => {});
    else AsyncStorage.removeItem(MY_TEAM_KEY).catch(() => {});
  };

  // The report card grades a weekly starting lineup against the rest of the season,
  // and syncs from Sleeper, ESPN or a pasted roster — all football leagues.
  if (!support.weekly) {
    return (
      <Screen>
        <Card style={{ margin: 14 }}>
          <H2>Not available in the {fantasyLeague.name}</H2>
          <Text style={styles.muted}>
            The report card grades a team against a week-by-week schedule, and syncs rosters from the football
            services. In this league, Trades values any deal and Players ranks the whole pool for your scoring.
          </Text>
        </Card>
      </Screen>
    );
  }

  return (
    <Screen>
      {myTeam === undefined ? null : myTeam ? <Report team={myTeam} onChange={() => save(null)} /> : <Setup onDone={save} />}
    </Screen>
  );
}

// ---------- Connect a team ----------

function Setup({ onDone }: { onDone: (t: MyTeam) => void }) {
  const { players, nfl } = useData();
  const [source, setSource] = useState<'sleeper' | 'espn' | 'manual'>('sleeper');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  // Sleeper
  const [username, setUsername] = useState('');
  const [sleeperUserId, setSleeperUserId] = useState<string | null>(null);
  const [leagues, setLeagues] = useState<SleeperLeague[] | null>(null);
  // ESPN
  const [espnInput, setEspnInput] = useState('');
  const season = nfl?.season ?? String(new Date().getFullYear());
  // Either platform: the loaded league, to pick your team
  const [league, setLeague] = useState<SyncedLeague | null>(null);
  // Other site
  const [paste, setPaste] = useState('');
  const [manualIds, setManualIds] = useState<string[]>([]);
  const [unmatched, setUnmatched] = useState<string[]>([]);
  const [picking, setPicking] = useState(false);

  const run = async (fn: () => Promise<void>) => {
    setBusy(true);
    setError(null);
    try {
      await fn();
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Something went wrong.');
    } finally {
      setBusy(false);
    }
  };

  const findSleeperLeagues = () =>
    run(async () => {
      const user = await findUser(username);
      setSleeperUserId(user.user_id);
      const list = await getUserLeagues(user.user_id, season);
      if (!list.length) throw new Error(`No ${season} leagues found for ${user.display_name}.`);
      setLeagues(list);
    });

  return (
    <ScrollView contentContainerStyle={{ padding: 14, paddingBottom: 40 }} keyboardShouldPersistTaps="handled">
      <Card>
        <H2>Grade your team</H2>
        <Text style={styles.muted}>
          Connect your league to see how your team and draft stack up against every other team, with your strengths, weaknesses, trade
          ideas and free agents to grab.
        </Text>
      </Card>

      <View style={[styles.row, { flexWrap: 'wrap' }]}>
        <Chip label="Sleeper" active={source === 'sleeper'} onPress={() => { setSource('sleeper'); setLeague(null); setError(null); }} />
        <Chip label="ESPN" active={source === 'espn'} onPress={() => { setSource('espn'); setLeague(null); setError(null); }} />
        <Chip label="Yahoo, NFL, CBS or other" active={source === 'manual'} onPress={() => { setSource('manual'); setLeague(null); setError(null); }} />
      </View>

      {source === 'sleeper' && !league && (
        <Card>
          <Text style={[styles.text, { fontFamily: FONT, fontWeight: '700', marginBottom: 8 }]}>Your Sleeper username</Text>
          <TextInput value={username} onChangeText={setUsername} placeholder="username" placeholderTextColor={colors.muted} autoCapitalize="none" autoCorrect={false} onSubmitEditing={findSleeperLeagues} style={[styles.input, { marginBottom: 10 }]} />
          <Button label="Find my leagues" onPress={findSleeperLeagues} loading={busy && !leagues} disabled={!username.trim()} />
          {leagues?.map((l) => (
            <Pressable
              key={l.league_id}
              onPress={() => run(async () => setLeague(await loadSleeperLeague(l.league_id)))}
              accessibilityRole="button"
              style={{ marginTop: 10, padding: 12, borderRadius: 12, borderWidth: 1, borderColor: colors.border, backgroundColor: colors.cardAlt }}
            >
              <Text style={[styles.text, { fontFamily: FONT, fontWeight: '700' }]}>{l.name}</Text>
              <Text style={styles.muted}>{l.season} · {l.total_rosters} teams</Text>
            </Pressable>
          ))}
        </Card>
      )}

      {source === 'espn' && !league && (
        <Card>
          <Text style={[styles.text, { fontFamily: FONT, fontWeight: '700', marginBottom: 4 }]}>ESPN league ID or link</Text>
          <Text style={[styles.muted, { marginBottom: 8 }]}>
            Open your league on espn.com and copy the web address; the ID is the number after "leagueId=". Your league must be set to
            public (League → Settings → Basic Settings → Make League Viewable to Public).
          </Text>
          <TextInput value={espnInput} onChangeText={setEspnInput} placeholder="e.g. 12345678" placeholderTextColor={colors.muted} autoCapitalize="none" autoCorrect={false} style={[styles.input, { marginBottom: 10 }]} />
          <Button label="Load league" onPress={() => run(async () => setLeague(await loadEspnLeague(espnInput, season, players)))} loading={busy} disabled={!espnInput.trim()} />
        </Card>
      )}

      {league && (
        <Card>
          <H2>{league.name}</H2>
          <Text style={[styles.muted, { marginBottom: 6 }]}>Which team is yours?</Text>
          {[...league.teams]
            .sort((a, b) => Number(b.ownerId === sleeperUserId) - Number(a.ownerId === sleeperUserId))
            .map((t) => (
              <Pressable
                key={t.id}
                onPress={() => onDone({ source: league.source, leagueId: league.leagueId, season: league.season, teamId: t.id, teamName: t.name })}
                accessibilityRole="button"
                style={({ pressed }) => [styles.row, { paddingVertical: 12, borderTopWidth: 1, borderTopColor: colors.border, opacity: pressed ? 0.6 : 1 }]}
              >
                <Ionicons name={t.ownerId && t.ownerId === sleeperUserId ? 'person-circle' : 'shield-outline'} size={22} color={colors.accent} />
                <Text style={[styles.text, { fontFamily: FONT, flex: 1, marginLeft: 10, fontWeight: t.ownerId === sleeperUserId ? '800' : '500' }]}>
                  {t.name}
                  {t.ownerId && t.ownerId === sleeperUserId ? '  (you)' : ''}
                </Text>
                <Text style={styles.muted}>{t.playerIds.length} players</Text>
              </Pressable>
            ))}
        </Card>
      )}

      {source === 'manual' && (
        <Card>
          <Text style={[styles.text, { fontFamily: FONT, fontWeight: '700', marginBottom: 4 }]}>Paste your roster</Text>
          <Text style={[styles.muted, { marginBottom: 8 }]}>
            In your fantasy app, select your roster, copy it and paste it here. One player per line works best; positions, teams and
            stats around the names are fine. Your scoring and league size come from the My League tab.
          </Text>
          <TextInput
            value={paste}
            onChangeText={setPaste}
            placeholder={'Josh Allen QB BUF\nBijan Robinson RB ATL\n…'}
            placeholderTextColor={colors.muted}
            multiline
            autoCorrect={false}
            style={[styles.input, { minHeight: 120, textAlignVertical: 'top', marginBottom: 10 }]}
          />
          <Button
            label="Find these players"
            kind="secondary"
            onPress={() => {
              const r = matchRosterText(paste, players);
              setManualIds((ids) => [...new Set([...ids, ...r.ids])]);
              setUnmatched(r.unmatched);
            }}
            disabled={!paste.trim()}
          />
          {unmatched.length > 0 && (
            <Text style={[styles.muted, { marginTop: 8, color: colors.warn }]}>Not recognized: {unmatched.slice(0, 6).join(', ')}. Add them with "Add a player".</Text>
          )}
          {manualIds.map((id) => players[id] && (
            <View key={id} style={[styles.row, { paddingVertical: 6 }]}>
              <Headshot player={players[id]} size={30} />
              <Text style={[styles.text, { flex: 1, marginLeft: 8 }]}>{players[id].name} <Text style={styles.muted}>{players[id].pos}</Text></Text>
              <Pressable onPress={() => setManualIds((ids) => ids.filter((x) => x !== id))} hitSlop={10} accessibilityRole="button" accessibilityLabel={`Remove ${players[id].name}`}>
                <Ionicons name="close-circle" size={20} color={colors.muted} />
              </Pressable>
            </View>
          ))}
          <Pressable onPress={() => setPicking(true)} accessibilityRole="button" style={[styles.row, { paddingVertical: 10 }]}>
            <Ionicons name="add" size={20} color={colors.accent} />
            <Text style={{ fontFamily: FONT, color: colors.accent, fontWeight: '700', marginLeft: 4 }}>Add a player</Text>
          </Pressable>
          <Button label={`Grade my team (${manualIds.length} players)`} onPress={() => onDone({ source: 'manual', playerIds: manualIds })} disabled={manualIds.length < 5} />
        </Card>
      )}

      {error && <Text style={[styles.text, { color: colors.danger, marginTop: 4 }]}>{error}</Text>}

      <PlayerPicker
        visible={picking}
        title="Add a player on your team"
        exclude={new Set(manualIds)}
        onPick={(p) => {
          setManualIds((ids) => [...ids, p.id]);
          setPicking(false);
        }}
        onClose={() => setPicking(false)}
      />
    </ScrollView>
  );
}

// ---------- The report ----------

function Report({ team, onChange }: { team: MyTeam; onChange: () => void }) {
  const { players, settings: appSettings, setSettings, model, healthyModel, loading: dataLoading } = useData();
  const [league, setLeague] = useState<SyncedLeague | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(team.source !== 'manual');

  const load = useCallback(async () => {
    if (team.source === 'manual') return;
    setBusy(true);
    setError(null);
    try {
      const l = team.source === 'sleeper' ? await loadSleeperLeague(team.leagueId!) : await loadEspnLeague(team.leagueId!, team.season!, players);
      setLeague(l);
    } catch (e) {
      setError(e instanceof SyncError || e instanceof Error ? e.message : "Couldn't load your league.");
    } finally {
      setBusy(false);
    }
  }, [team, players]);

  useEffect(() => {
    if (Object.keys(players).length) load();
  }, [load, players]);

  const settings = league?.settings ?? appSettings;
  const { values, gamesLeft } = useTradeValues(league?.settings);

  const card = useMemo(() => {
    if (!values.size) return null;
    if (team.source === 'manual') {
      const ids = team.playerIds ?? [];
      return gradeTeam({ myTeamId: 'me', teams: [{ id: 'me', name: 'My team', playerIds: ids }], players, values, settings, leagueKnown: false });
    }
    if (!league) return null;
    return gradeTeam({ myTeamId: team.teamId!, teams: league.teams, players, values, settings, picks: league.picks, leagueKnown: true });
  }, [team, league, players, values, settings]);

  const pickups = useMemo(() => {
    if (!card || card.waiverTargets.length || !card.weakPositions.length) return [];
    return findNextManUp(players, model, healthyModel, settings).filter((n) => card.weakPositions.includes(n.player.pos)).slice(0, 4);
  }, [card, players, model, healthyModel, settings]);

  if (busy || dataLoading) return <Text style={[styles.muted, { padding: 20 }]}>Grading your team…</Text>;
  if (error || !card) {
    return (
      <View style={{ padding: 16 }}>
        <Text style={[styles.text, { color: colors.danger, marginBottom: 12 }]}>{error ?? "Couldn't grade this team yet."}</Text>
        <Button label="Try again" onPress={load} />
        <View style={{ height: 10 }} />
        <Button label="Connect a different team" kind="secondary" onPress={onChange} />
      </View>
    );
  }

  const name = team.source === 'manual' ? 'My team' : team.teamName ?? 'My team';
  const o = card.overall;

  return (
    <ScrollView contentContainerStyle={{ padding: 14, paddingBottom: 40 }}>
      <Card style={{ alignItems: 'center', borderColor: GRADE_COLOR[o.grade], borderWidth: 2 }}>
        <Text style={styles.muted}>{league ? `${league.name} · ` : ''}{formatLabel(settings)}</Text>
        <Text style={[styles.h2, { marginTop: 4 }]}>{name}</Text>
        <Text style={{ fontFamily: FONT, fontSize: 64, fontWeight: '900', color: GRADE_COLOR[o.grade], lineHeight: 72 }}>{o.grade}</Text>
        <Text style={[styles.text, { textAlign: 'center' }]}>
          {o.rank && o.of ? `${o.rank} of ${o.of} teams · ` : ''}
          {o.points.toLocaleString()} projected starter points for the rest of the season ({gamesLeft} game{gamesLeft === 1 ? '' : 's'})
        </Text>
        <Text style={styles.muted}>{o.rank ? 'League' : 'Typical team'} average: {o.average.toLocaleString()}</Text>
      </Card>

      <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8, marginBottom: 12 }}>
        {card.groups.map((g) => (
          <GroupTile key={g.pos} g={g} />
        ))}
      </View>

      <Section title="Strengths" icon="trending-up" color={colors.good} items={card.strengths} />
      <Section title="Weaknesses" icon="trending-down" color={colors.danger} items={card.weaknesses} />
      {card.alerts.length > 0 && <Section title="Watch out" icon="alert-circle" color={colors.warn} items={card.alerts} />}
      {card.tradeIdeas.length > 0 && <Section title="Trade ideas" icon="swap-horizontal" color={colors.info} items={card.tradeIdeas} />}

      {(card.waiverTargets.length > 0 || pickups.length > 0) && (
        <Card>
          <H2>{card.waiverTargets.length ? 'Free agents to grab' : 'Pickup ideas'}</H2>
          <Text style={[styles.muted, { marginBottom: 6 }]}>
            {card.waiverTargets.length ? 'Not on any roster in your league, at your weakest spots.' : 'Backups stepping into bigger roles at your weakest spots. Check if they are available in your league.'}
          </Text>
          {(card.waiverTargets.length ? card.waiverTargets : pickups.map((p) => p.player)).map((p) => (
            <PlayerLine key={p.id} player={p} right={`${Math.round(values.get(p.id)?.ros ?? 0)} pts`} />
          ))}
        </Card>
      )}

      {card.draft && (
        <Card>
          <View style={[styles.row, { marginBottom: 6 }]}>
            <Text style={{ fontFamily: FONT, fontSize: 34, fontWeight: '900', color: GRADE_COLOR[card.draft.grade], width: 54 }}>{card.draft.grade}</Text>
            <View style={{ flex: 1 }}>
              <H2>Draft grade</H2>
              <Text style={styles.muted}>
                How your draft looks now: {card.draft.rank} of {card.draft.of} by the current value of the players each team drafted.
                {league?.draftDate ? ` From your ${league.source === 'espn' ? 'ESPN' : 'Sleeper'} draft on ${new Date(league.draftDate).toLocaleDateString()}.` : ''}
              </Text>
            </View>
          </View>
          {card.draft.steals.length > 0 && <Text style={[styles.text, { fontFamily: FONT, fontWeight: '800', color: colors.good, marginTop: 6 }]}>Steals</Text>}
          {card.draft.steals.map((r) => <PickLine key={r.player.id} r={r} />)}
          {card.draft.misses.length > 0 && <Text style={[styles.text, { fontFamily: FONT, fontWeight: '800', color: colors.danger, marginTop: 6 }]}>Misses</Text>}
          {card.draft.misses.map((r) => <PickLine key={r.player.id} r={r} />)}
          <Text style={[styles.text, { fontFamily: FONT, fontWeight: '800', marginTop: 10 }]}>All your picks</Text>
          {card.draft.picks.map((r) => <PickLine key={`${r.pickNo}`} r={r} compact />)}
        </Card>
      )}

      {league && league.source === 'espn' && (
        <View style={{ marginBottom: 10 }}>
          <Button label="Use this league's scoring across the app" kind="secondary" onPress={() => setSettings(league.settings)} />
        </View>
      )}
      <Button label="Refresh" kind="secondary" onPress={load} />
      <View style={{ height: 10 }} />
      <Button label="Connect a different team" kind="secondary" onPress={onChange} />
      <Text style={[styles.muted, { marginTop: 12 }]}>
        Grades compare rest-of-season Fantasy Scout projections: each position group's starters, and your five most valuable bench players.
        {team.source === 'manual' ? ' Without your league synced, you are compared with a typical team in your format.' : ''}
      </Text>
    </ScrollView>
  );
}

function GroupTile({ g }: { g: GroupGrade }) {
  return (
    <View style={{ flexGrow: 1, minWidth: 92, backgroundColor: colors.card, borderRadius: 12, borderWidth: 1, borderColor: colors.border, padding: 10, alignItems: 'center' }}>
      <Text style={{ fontFamily: FONT, color: colors.muted, fontWeight: '700' }}>{g.pos}</Text>
      <Text style={{ fontFamily: FONT, fontSize: 28, fontWeight: '900', color: GRADE_COLOR[g.grade] }}>{g.grade}</Text>
      <Text style={{ fontFamily: FONT, color: colors.muted, fontSize: 12 }}>{g.rank && g.of ? `${g.rank} of ${g.of}` : g.score >= g.average ? 'above avg' : 'below avg'}</Text>
    </View>
  );
}

function Section({ title, icon, color, items }: { title: string; icon: React.ComponentProps<typeof Ionicons>['name']; color: string; items: string[] }) {
  if (!items.length) return null;
  return (
    <Card>
      <View style={[styles.row, { marginBottom: 4 }]}>
        <Ionicons name={icon} size={20} color={color} />
        <Text style={[styles.h2, { marginBottom: 0, marginLeft: 8 }]}>{title}</Text>
      </View>
      {items.map((t) => (
        <Text key={t} style={[styles.text, { marginTop: 6, lineHeight: 21 }]}>• {t}</Text>
      ))}
    </Card>
  );
}

function PlayerLine({ player, right }: { player: Player; right: string }) {
  return (
    <Pressable onPress={() => router.push({ pathname: '/player/[id]', params: { id: player.id } })} accessibilityRole="button" style={[styles.row, { paddingVertical: 8, borderTopWidth: 1, borderTopColor: colors.border }]}>
      <Headshot player={player} size={34} />
      <Text style={[styles.text, { fontFamily: FONT, flex: 1, marginLeft: 10, fontWeight: '600' }]}>
        {player.name} <Text style={styles.muted}>{player.pos} {player.team ?? ''}</Text>
      </Text>
      <Text style={{ fontFamily: FONT, fontWeight: '800', color: colors.text }}>{right}</Text>
    </Pressable>
  );
}

function PickLine({ r, compact }: { r: PickReview; compact?: boolean }) {
  const better = r.delta > 0;
  return (
    <Pressable onPress={() => router.push({ pathname: '/player/[id]', params: { id: r.player.id } })} accessibilityRole="button" style={[styles.row, { paddingVertical: compact ? 5 : 8 }]}>
      <Text style={[styles.muted, { width: 52 }]}>Rd {r.round}</Text>
      <Text style={[styles.text, { flex: 1 }]} numberOfLines={1}>
        {r.player.name} <Text style={styles.muted}>{r.player.pos}</Text>
      </Text>
      <Text style={{ fontFamily: FONT, fontSize: 12, color: Math.abs(r.delta) < 10 ? colors.muted : better ? colors.good : colors.danger, fontWeight: '700' }}>
        pick {r.pickNo} · now #{r.valueRank}
      </Text>
    </Pressable>
  );
}
