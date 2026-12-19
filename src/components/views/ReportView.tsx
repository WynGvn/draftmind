import AsyncStorage from '@react-native-async-storage/async-storage';
import Ionicons from '@expo/vector-icons/Ionicons';
import { router } from 'expo-router';
import { useCallback, useEffect, useMemo, useState } from 'react';
import { Pressable, ScrollView, Text, TextInput, View } from 'react-native';
import { FONT } from '@/components/typography';
import { Headshot } from '@/components/Headshot';
import { Segmented } from '@/components/Segmented';
import { PlayerPicker } from '@/components/PlayerPicker';
import RosterScan from '@/components/RosterScan';
import { Button, Card, colors, H2, Screen, styles } from '@/components/ui';
import { findNextManUp } from '@/lib/insights';
import { loadEspnLeague, loadFantraxNfl, loadSleeperDraft, loadSleeperLeague, matchRosterText, SyncError, type SyncedLeague } from '@/lib/leagueSync';
import { gradeTeam, type GroupGrade, type Letter, type PickReview } from '@/lib/reportCard';
import { formatLabel } from '@/lib/scoring';
import { findUser, getUserLeagues, type SleeperLeague } from '@/lib/sleeper';
import { useData } from '@/lib/store';
import type { Player } from '@/lib/types';
import { useTradeValues } from '@/lib/useTradeValues';
import { explainTrade, findTrades } from '@/lib/tradeFinder';
import { platformsFor, type PlatformId } from '@/lib/platforms';
import { Modal } from 'react-native';

const MY_TEAM_KEY = 'my-team-v1';

interface MyTeam {
  /** 'draft' grades one Sleeper draft from its link; leagueId holds the link. */
  source: 'sleeper' | 'espn' | 'fantrax' | 'manual' | 'draft';
  /** Where a pasted roster came from (Yahoo, CBS…), for labels. */
  platform?: PlatformId;
  /** Your Sleeper account, to find your team (owner or co-owner) again. */
  sleeperUserId?: string;
  leagueId?: string;
  season?: string;
  teamId?: string;
  teamName?: string;
  playerIds?: string[];
}

/** Every team in the league with its first draft picks, so you can spot yours. */
function TeamList({ league, userId, players, onPick, current }: { league: SyncedLeague; userId: string | null | undefined; players: Record<string, Player>; onPick: (t: { id: string; name: string }) => void; current?: string }) {
  return (
    <>
      {[...league.teams]
        .sort((a, b) => Number(isMine(b, userId ?? null)) - Number(isMine(a, userId ?? null)))
        .map((t) => {
          const mine = isMine(t, userId ?? null);
          const first = league.picks
            .filter((p) => p.teamId === t.id)
            .sort((a, b) => a.pickNo - b.pickNo)
            .slice(0, 3)
            .map((p) => players[p.playerId]?.name)
            .filter(Boolean);
          const top = first.length ? first : t.playerIds.map((id) => players[id]).filter(Boolean).sort((a, b) => a.rank - b.rank).slice(0, 3).map((p) => p.name);
          return (
            <Pressable
              key={t.id}
              onPress={() => onPick(t)}
              accessibilityRole="button"
              style={({ pressed }) => [styles.row, { paddingVertical: 10, borderTopWidth: 1, borderTopColor: colors.border, opacity: pressed ? 0.6 : 1 }]}
            >
              <Ionicons name={mine ? 'person-circle' : current === t.id ? 'checkmark-circle' : 'shield-outline'} size={22} color={colors.accent} />
              <View style={{ flex: 1, marginLeft: 10 }}>
                <Text style={[styles.text, { fontFamily: FONT, fontWeight: mine || current === t.id ? '800' : '600' }]}>
                  {t.name}
                  {mine ? '  (you)' : ''}
                </Text>
                {top.length > 0 && (
                  <Text style={styles.muted} numberOfLines={1}>
                    {t.draftSlot ? `Draft slot ${t.draftSlot} · ` : ''}
                    {first.length ? 'Drafted ' : ''}
                    {top.join(', ')}
                  </Text>
                )}
              </View>
              <Ionicons name="chevron-forward" size={18} color={colors.muted} />
            </Pressable>
          );
        })}
    </>
  );
}

function isMine(t: { ownerId?: string; ownerIds?: string[] }, userId: string | null) {
  return !!userId && (t.ownerId === userId || !!t.ownerIds?.includes(userId));
}

const GRADE_COLOR: Record<Letter, string> = {
  'A+': '#0EA35F', A: '#0EA35F', B: '#59A12C', C: '#9099A8', D: '#DE8C06', F: '#E7665D',
};

export function ReportView() {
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

  return (
    <Screen>
      {myTeam === undefined ? null : myTeam ? <Report team={myTeam} onChange={() => save(null)} onSwitch={(teamId, teamName) => save({ ...myTeam, teamId, teamName })} /> : <Setup onDone={save} />}
    </Screen>
  );
}

// ---------- Connect a team ----------

function Setup({ onDone }: { onDone: (t: MyTeam) => void }) {
  const { players, nfl, setSettings } = useData();
  const [source, setSource] = useState<PlatformId | 'draft'>('sleeper');
  const [draftLink, setDraftLink] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  // Sleeper
  const [username, setUsername] = useState('');
  const [sleeperUserId, setSleeperUserId] = useState<string | null>(null);
  const [leagues, setLeagues] = useState<SleeperLeague[] | null>(null);
  // ESPN / Fantrax
  const [espnInput, setEspnInput] = useState('');
  const [fantraxInput, setFantraxInput] = useState('');
  const season = nfl?.season ?? String(new Date().getFullYear());
  // Any platform: the loaded league, to pick your team
  const [league, setLeague] = useState<SyncedLeague | null>(null);
  // Other site
  const [paste, setPaste] = useState('');
  // Names the scanner may choose between: real NFL players, defences excluded.
  const scanPool = useMemo(
    () => Object.values(players).filter((p) => p.pos !== 'DEF' && p.team).map((p) => ({ id: p.id, name: p.name, pos: p.pos, team: p.team })),
    [players],
  );
  const [manualIds, setManualIds] = useState<string[]>([]);
  const [unmatched, setUnmatched] = useState<string[]>([]);
  const [picking, setPicking] = useState(false);
  const platforms = platformsFor('nfl');
  const platform = platforms.find((p) => p.id === source);
  const manual = source !== 'draft' && !platform?.sync.includes('nfl');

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

  const choose = (t: { id: string; name: string }) => {
    if (!league) return;
    // Your league's scoring, roster spots and size apply across the app.
    if (league.source === 'sleeper' && !league.draftOnly) setSettings(league.settings);
    onDone({
      source: league.draftOnly ? 'draft' : league.source,
      leagueId: league.draftOnly ? draftLink : league.leagueId,
      season: league.season,
      teamId: t.id,
      teamName: t.name,
      sleeperUserId: sleeperUserId ?? undefined,
    });
  };

  return (
    <ScrollView contentContainerStyle={{ padding: 14, paddingBottom: 40 }} keyboardShouldPersistTaps="handled">
      <Card>
        <H2>Connect your league</H2>
        <Text style={styles.muted}>
          Connect once and Fantasy Scout remembers your team: report card, draft grade, trade ideas and free agents, plus your league's
          scoring across the app.
        </Text>
      </Card>

      <Text style={[styles.muted, { fontFamily: FONT, fontWeight: '700', marginBottom: 6 }]}>Where is your league?</Text>
      <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8, marginBottom: 12 }}>
        {[...platforms.map((p) => ({ id: p.id as PlatformId | 'draft', name: p.name, sync: p.sync.includes('nfl') })), { id: 'draft' as const, name: 'Sleeper draft link', sync: true }].map((p) => {
          const active = source === p.id;
          return (
            <Pressable
              key={p.id}
              onPress={() => {
                setSource(p.id);
                setLeague(null);
                setError(null);
              }}
              accessibilityRole="button"
              accessibilityState={{ selected: active }}
              style={{ width: '48%', flexGrow: 1, padding: 10, borderRadius: 12, borderWidth: 1.5, borderColor: active ? colors.accent : colors.border, backgroundColor: active ? colors.accentDim : colors.card }}
            >
              <Text style={{ fontFamily: FONT, fontWeight: '800', color: colors.text }}>{p.name}</Text>
              <Text style={{ fontFamily: FONT, fontSize: 12, color: p.sync ? colors.accent : colors.muted }}>{p.sync ? 'Syncs automatically' : 'Paste your roster'}</Text>
            </Pressable>
          );
        })}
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

      {source === 'fantrax' && !league && (
        <Card>
          <Text style={[styles.text, { fontFamily: FONT, fontWeight: '700', marginBottom: 4 }]}>Fantrax league link</Text>
          <Text style={[styles.muted, { marginBottom: 8 }]}>{platform?.help}</Text>
          <TextInput value={fantraxInput} onChangeText={setFantraxInput} placeholder="fantrax.com/fantasy/league/…" placeholderTextColor={colors.muted} autoCapitalize="none" autoCorrect={false} style={[styles.input, { marginBottom: 10 }]} />
          <Button label="Load league" onPress={() => run(async () => setLeague(await loadFantraxNfl(fantraxInput, players)))} loading={busy} disabled={!fantraxInput.trim()} />
        </Card>
      )}

      {source === 'draft' && !league && (
        <Card>
          <Text style={[styles.text, { fontFamily: FONT, fontWeight: '700', marginBottom: 4 }]}>Sleeper draft link</Text>
          <Text style={[styles.muted, { marginBottom: 8 }]}>
            Open your draft board in Sleeper, tap Share or copy the web address, and paste it here. Works for league drafts and mock drafts,
            and grades every team exactly as drafted.
          </Text>
          <TextInput value={draftLink} onChangeText={setDraftLink} placeholder="sleeper.com/draft/nfl/…" placeholderTextColor={colors.muted} autoCapitalize="none" autoCorrect={false} style={[styles.input, { marginBottom: 10 }]} />
          <Button label="Load draft" onPress={() => run(async () => setLeague(await loadSleeperDraft(draftLink)))} loading={busy} disabled={!draftLink.trim()} />
        </Card>
      )}

      {league && (
        <Card>
          <H2>{league.name}</H2>
          <Text style={[styles.muted, { marginBottom: 6 }]}>Which team is yours? Each team shows its first picks in your draft.</Text>
          <TeamList league={league} userId={sleeperUserId} players={players} onPick={choose} />
        </Card>
      )}

      {manual && (
        <Card>
          <Text style={[styles.text, { fontFamily: FONT, fontWeight: '700', marginBottom: 4 }]}>Add your {platform?.name ?? ''} roster</Text>
          <Text style={[styles.muted, { marginBottom: 8 }]}>
            {platform?.help} Positions, teams and stats around the names are fine. Set your scoring and league size in League.
          </Text>

          {/* A screenshot is quicker than typing fifteen names, and everybody has one. */}
          <RosterScan
            pool={scanPool}
            label="Scan a screenshot of your team"
            onFound={(found: string[]) => {
              setManualIds((ids) => [...new Set([...ids, ...found])]);
              setUnmatched([]);
            }}
          />

          <Text style={[styles.muted, { marginTop: 12, marginBottom: 6, fontSize: 12 }]}>Or paste the names as text</Text>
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
          <Button label={`Grade my team (${manualIds.length} players)`} onPress={() => onDone({ source: 'manual', platform: source as PlatformId, playerIds: manualIds })} disabled={manualIds.length < 5} />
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

function Report({ team, onChange, onSwitch }: { team: MyTeam; onChange: () => void; onSwitch: (teamId: string, teamName: string) => void }) {
  const [switching, setSwitching] = useState(false);
  const { players, settings: appSettings, setSettings, model, healthyModel, loading: dataLoading } = useData();
  const [league, setLeague] = useState<SyncedLeague | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(team.source !== 'manual');

  const load = useCallback(async () => {
    if (team.source === 'manual') return;
    setBusy(true);
    setError(null);
    try {
      const l =
        team.source === 'draft'
          ? await loadSleeperDraft(team.leagueId!)
          : team.source === 'sleeper'
            ? await loadSleeperLeague(team.leagueId!)
            : team.source === 'fantrax'
              ? await loadFantraxNfl(team.leagueId!, players)
              : await loadEspnLeague(team.leagueId!, team.season!, players);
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

  const hasDraft = !!league?.picks.some((p) => p.teamId === team.teamId);
  const [mode, setMode] = useState<'draft' | 'roster'>('draft');
  const draftTeams = useMemo(
    () =>
      (league?.teams ?? []).map((t) => ({
        ...t,
        playerIds: league!.picks.filter((p) => p.teamId === t.id).sort((a, b) => a.pickNo - b.pickNo).map((p) => p.playerId),
      })),
    [league],
  );
  const mySlot = league?.teams.find((t) => t.id === team.teamId)?.draftSlot;
  const tradedAway = useMemo(
    () => (league ? league.picks.filter((p) => p.teamId !== team.teamId && mySlot != null && p.slot === mySlot) : []),
    [league, team.teamId, mySlot],
  );
  const myPicks = useMemo(
    () => (league ? league.picks.filter((p) => p.teamId === team.teamId).sort((a, b) => a.pickNo - b.pickNo) : []),
    [league, team.teamId],
  );

  const card = useMemo(() => {
    if (!values.size) return null;
    if (team.source === 'manual') {
      const ids = team.playerIds ?? [];
      return gradeTeam({ myTeamId: 'me', teams: [{ id: 'me', name: 'My team', playerIds: ids }], players, values, settings, leagueKnown: false });
    }
    if (!league) return null;
    // "My draft": every team exactly as it drafted. "Current roster": after trades and pickups.
    const teams = mode === 'draft' && hasDraft ? draftTeams : league.teams;
    return gradeTeam({ myTeamId: team.teamId!, teams, players, values, settings, picks: league.picks, leagueKnown: true });
  }, [team, league, players, values, settings, mode, hasDraft, draftTeams]);

  /**
   * Trades both owners would take.
   *
   * The analyzer grades a trade somebody has already thought of, and compares value.
   * This looks for the ones nobody has thought of yet, by asking a different question:
   * whose surplus covers my hole, and whose hole does my surplus cover. Only a swap
   * that improves both starting lineups is worth putting in front of anyone.
   */
  const suggested = useMemo(() => {
    if (!league || !values.size || team.source === 'manual' || (hasDraft && mode === 'draft')) return [];
    const rank = (ids: string[]) =>
      ids
        .map((id) => {
          const p = players[id];
          const v = values.get(id);
          return p && v ? { ...p, proj: v.ros, vor: v.vor } : null;
        })
        .filter((p): p is NonNullable<typeof p> => !!p);
    const me = league.teams.find((t) => t.id === team.teamId);
    if (!me) return [];
    return findTrades(
      rank(me.playerIds),
      league.teams.filter((t) => t.id !== team.teamId).map((t) => ({ id: t.id, name: t.name, roster: rank(t.playerIds) })),
      values,
      settings,
      5,
    );
  }, [league, values, players, team, settings, hasDraft, mode]);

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
        <Button label="Connect a different league" kind="secondary" onPress={onChange} />
      </View>
    );
  }

  const name = team.source === 'manual' ? 'My team' : team.teamName ?? 'My team';
  const o = card.overall;

  return (
    <ScrollView contentContainerStyle={{ padding: 14, paddingBottom: 40 }}>
      {hasDraft && (
        <View style={{ marginHorizontal: -14, marginTop: -10, marginBottom: 8 }}>
          <Segmented
            value={mode}
            onChange={setMode}
            options={[
              { value: 'draft', label: 'My draft' },
              { value: 'roster', label: 'Current roster' },
            ]}
          />
        </View>
      )}
      {hasDraft && mode === 'draft' && (
        <Card>
          <H2>Your draft</H2>
          <Text style={[styles.muted, { marginBottom: 6 }]}>
            The {myPicks.length} players you drafted{league?.draftDate ? ` on ${new Date(league.draftDate).toLocaleDateString()}` : ''}
            {mySlot ? ` from draft slot ${mySlot}` : ''}, graded against every other team's draft. Traded picks follow the players to the team that got them.
          </Text>
          <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 6 }}>
            {myPicks.map((p) => {
              const pl = players[p.playerId];
              return (
                <Pressable
                  key={p.pickNo}
                  onPress={() => pl && router.push({ pathname: '/player/[id]', params: { id: pl.id } })}
                  accessibilityRole="button"
                  style={[styles.row, { backgroundColor: colors.cardAlt, borderRadius: 999, paddingLeft: 3, paddingRight: 10, paddingVertical: 3 }]}
                >
                  {pl && <Headshot player={pl} size={24} />}
                  <Text style={{ fontFamily: FONT, marginLeft: 6, fontWeight: '600', color: colors.text, fontSize: 13 }}>
                    {pl?.name ?? 'Unknown player'} <Text style={styles.muted}>R{p.round}{p.slot != null && mySlot != null && p.slot !== mySlot ? ' · traded pick' : ''}</Text>
                  </Text>
                </Pressable>
              );
            })}
          </View>
          {tradedAway.length > 0 && (
            <Text style={[styles.muted, { marginTop: 8 }]}>
              Picks you traded away: {tradedAway.map((p) => `round ${p.round} (${players[p.playerId]?.name ?? 'player'} went to ${league?.teams.find((t) => t.id === p.teamId)?.name ?? 'another team'})`).join(', ')}.
            </Text>
          )}
        </Card>
      )}
      <Card style={{ alignItems: 'center', borderColor: GRADE_COLOR[o.grade], borderWidth: 2 }}>
        <Text style={styles.muted}>{league ? `${league.name} · ` : ''}{formatLabel(settings)}{hasDraft ? (mode === 'draft' ? ' · as drafted' : ' · current roster') : ''}</Text>
        <Text style={[styles.h2, { marginTop: 4 }]}>{name}</Text>
        <Text style={{ fontFamily: FONT, fontSize: 64, fontWeight: '900', color: GRADE_COLOR[o.grade], lineHeight: 72 }}>{o.grade}</Text>
        <Text style={[styles.text, { textAlign: 'center' }]}>
          {o.rank && o.of ? `${o.rank} of ${o.of} teams · ` : ''}
          {o.points.toLocaleString()} projected starter points for the rest of the season ({gamesLeft} game{gamesLeft === 1 ? '' : 's'})
        </Text>
        <Text style={styles.muted}>{o.rank ? 'League' : 'Typical team'} average: {o.average.toLocaleString()}</Text>
      </Card>

      {league && (
        <Pressable onPress={() => setSwitching(true)} accessibilityRole="button" style={[styles.row, { justifyContent: 'center', marginTop: -4, marginBottom: 12 }]}>
          <Ionicons name="swap-horizontal" size={16} color={colors.accent} />
          <Text style={{ fontFamily: FONT, color: colors.accent, fontWeight: '700', marginLeft: 4 }}>Not your team? Switch team</Text>
        </Pressable>
      )}
      <Modal visible={switching} animationType="slide" presentationStyle="pageSheet" onRequestClose={() => setSwitching(false)}>
        <ScrollView style={{ flex: 1, backgroundColor: colors.bg }} contentContainerStyle={{ padding: 16 }}>
          <View style={[styles.row, { justifyContent: 'space-between', marginBottom: 8 }]}>
            <Text style={[styles.h2, { marginBottom: 0 }]}>Which team is yours?</Text>
            <Pressable onPress={() => setSwitching(false)} accessibilityRole="button" hitSlop={10}>
              <Text style={{ fontFamily: FONT, color: colors.accent, fontWeight: '700', fontSize: 16 }}>Done</Text>
            </Pressable>
          </View>
          {league && (
            <TeamList
              league={league}
              userId={team.sleeperUserId}
              players={players}
              current={team.teamId}
              onPick={(t) => {
                setSwitching(false);
                onSwitch(t.id, t.name);
              }}
            />
          )}
        </ScrollView>
      </Modal>

      <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8, marginBottom: 12 }}>
        {card.groups.map((g) => (
          <GroupTile key={g.pos} g={g} />
        ))}
      </View>

      <Section title="Strengths" icon="trending-up" color={colors.good} items={card.strengths} />
      <Section title="Weaknesses" icon="trending-down" color={colors.danger} items={card.weaknesses} />
      {card.alerts.length > 0 && <Section title="Watch out" icon="alert-circle" color={colors.warn} items={card.alerts} />}
      {card.tradeIdeas.length > 0 && !(hasDraft && mode === 'draft') && <Section title="Trade ideas" icon="swap-horizontal" color="#A57CDA" items={card.tradeIdeas} />}

      {suggested.length > 0 && (
        <Card>
          <H2>Trades worth proposing</H2>
          <Text style={[styles.muted, { marginBottom: 8 }]}>
            One-for-one swaps where both starting lineups come out better, so the other owner has a reason to say
            yes. Rest of season, in your league's scoring.
          </Text>
          {suggested.map((idea) => (
            <View
              key={idea.give.id + idea.get.id}
              style={{ paddingVertical: 10, borderTopWidth: 1, borderTopColor: colors.border }}
            >
              <View style={[styles.row, { justifyContent: 'space-between', alignItems: 'flex-start' }]}>
                <Text style={{ fontFamily: FONT, color: colors.text, fontWeight: '800', flex: 1 }}>
                  {idea.give.name} <Text style={{ color: colors.muted, fontWeight: '600' }}>for</Text> {idea.get.name}
                </Text>
                <Text style={{ fontFamily: FONT, color: colors.accent, fontWeight: '800', marginLeft: 8 }}>
                  +{idea.youGain.toFixed(1)}
                </Text>
              </View>
              <Text style={[styles.muted, { marginTop: 2 }]}>with {idea.teamName}</Text>
              <Text style={[styles.muted, { marginTop: 4, lineHeight: 18 }]}>{explainTrade(idea)}</Text>
            </View>
          ))}
        </Card>
      )}

      {(card.waiverTargets.length > 0 || pickups.length > 0) && !(hasDraft && mode === 'draft') && (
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
                {card.draft.rank} of {card.draft.of} teams by the rest-of-season value of the players each team drafted.
                {league?.draftDate ? ` From your ${({ sleeper: 'Sleeper', espn: 'ESPN', fantrax: 'Fantrax' } as const)[league.source]} draft on ${new Date(league.draftDate).toLocaleDateString()}.` : ''}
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
      <Button label="Connect a different league" kind="secondary" onPress={onChange} />
      {league?.draftOnly && (
        <Text style={[styles.muted, { marginTop: 12 }]}>This report grades every team's roster exactly as drafted. Connect your league with Sleeper to grade your current roster.</Text>
      )}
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
        {r.player.injury ? <Text style={{ fontFamily: FONT, color: colors.danger, fontSize: 12, fontWeight: '700' }}> {r.player.injury}</Text> : null}
      </Text>
      <Text style={{ fontFamily: FONT, fontSize: 12, color: Math.abs(r.delta) < 10 ? colors.muted : better ? colors.good : colors.danger, fontWeight: '700' }}>
        pick {r.pickNo} · ranks #{r.valueRank} now
      </Text>
    </Pressable>
  );
}
