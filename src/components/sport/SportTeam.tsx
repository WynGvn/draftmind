import AsyncStorage from '@react-native-async-storage/async-storage';
import Ionicons from '@expo/vector-icons/Ionicons';
import { useCallback, useEffect, useMemo, useState } from 'react';
import { Pressable, ScrollView, Text, TextInput, View } from 'react-native';
import { FONT } from '@/components/typography';
import { Button, Card, Chip, colors, H2, styles } from '@/components/ui';
import { analyzeTrade, gradeTeam, type Letter, type STeam } from '@/lib/multi/engine';
import type { SPlayer } from '@/lib/multi/types';
import { normalizeText } from '@/lib/newsParse';
import { platformsFor, loadEspnAny, loadFantrax, makeMatcher, type PlatformId, type RemoteLeague } from '@/lib/platforms';
import { starterSlots, type SportId } from '@/lib/sports';
import { pts, SPlayerPicker, SPlayerRow, SportGate, useSportBundle } from './common';

const GRADE_COLOR: Record<Letter, string> = { 'A+': '#0E7C4A', A: '#0E7C4A', B: '#5A9E2F', C: '#8A8F9C', D: '#D98B0B', F: '#DC3B30' };

interface SavedTeam {
  source: 'sleeper' | 'espn' | 'fantrax' | 'manual';
  platform?: PlatformId;
  userId?: string;
  leagueId?: string;
  leagueName?: string;
  teamId?: string;
  teamName?: string;
  playerIds?: string[];
}

interface SleeperLeagueLite {
  league_id: string;
  name: string;
  total_rosters: number;
}

async function getJson<T>(url: string): Promise<T> {
  const res = await fetch(url);
  if (!res.ok) throw new Error(res.status === 404 ? 'Not found on Sleeper.' : `Sleeper answered ${res.status}.`);
  return (await res.json()) as T;
}

/** Rosters of a Sleeper league in any sport. */
async function sleeperRosters(leagueId: string): Promise<(STeam & { ownerIds: string[] })[]> {
  const [rosters, users] = await Promise.all([
    getJson<{ roster_id: number; owner_id: string | null; co_owners?: string[] | null; players: string[] | null }[]>(`https://api.sleeper.app/v1/league/${leagueId}/rosters`),
    getJson<{ user_id: string; display_name: string; metadata?: { team_name?: string } }[]>(`https://api.sleeper.app/v1/league/${leagueId}/users`),
  ]);
  const byUser = new Map(users.map((u) => [u.user_id, u]));
  return rosters.map((r) => {
    const u = r.owner_id ? byUser.get(r.owner_id) : undefined;
    return {
      id: String(r.roster_id),
      name: u?.metadata?.team_name || u?.display_name || `Team ${r.roster_id}`,
      playerIds: r.players ?? [],
      ownerIds: [r.owner_id, ...(r.co_owners ?? [])].filter((x): x is string => !!x),
    };
  });
}

type LoadedTeam = STeam & { ownerIds: string[] };

function fromRemote(r: RemoteLeague, players: SPlayer[]): LoadedTeam[] {
  const match = makeMatcher(players);
  return r.teams.map((t) => ({ id: t.id, name: t.name, ownerIds: [], playerIds: t.players.map(match).filter((x): x is string => !!x) }));
}

/** Rosters of the saved league, from whichever platform it lives on. */
async function loadTeams(saved: SavedTeam, sport: SportId, season: string, players: SPlayer[]): Promise<LoadedTeam[]> {
  if (saved.source === 'sleeper') return sleeperRosters(saved.leagueId!);
  if (saved.source === 'espn') return fromRemote(await loadEspnAny(sport, saved.leagueId!, season), players);
  if (saved.source === 'fantrax') return fromRemote(await loadFantrax(sport, saved.leagueId!), players);
  return [];
}

/** Matches pasted lines ("LeBron James LAL SF") to players by full name. */
export function matchNames(text: string, players: SPlayer[]): { ids: string[]; unmatched: string[] } {
  const names = players.map((p) => ({ p, key: normalizeText(p.name).replace(/ (jr|sr|ii|iii|iv|v) $/, ' ') })).sort((a, b) => b.key.length - a.key.length);
  const ids: string[] = [];
  const unmatched: string[] = [];
  for (const line of text.split(/\r?\n|,/)) {
    const hay = normalizeText(line);
    if (hay.trim().length < 3) continue;
    const hit = names.find((n) => hay.includes(n.key));
    if (hit && !ids.includes(hit.p.id)) ids.push(hit.p.id);
    else if (!hit) unmatched.push(line.trim());
  }
  return { ids, unmatched };
}

// ---------- Report Card ----------

export function SportReport() {
  const { sportId, sport, data, error, refresh, teams } = useSportBundle();
  const key = `sport-myteam-${sportId}`;
  const [saved, setSaved] = useState<SavedTeam | null | undefined>(undefined);
  useEffect(() => {
    setSaved(undefined);
    AsyncStorage.getItem(key)
      .then((v) => setSaved(v ? (JSON.parse(v) as SavedTeam) : null))
      .catch(() => setSaved(null));
  }, [key]);
  const save = (t: SavedTeam | null) => {
    setSaved(t);
    if (t) AsyncStorage.setItem(key, JSON.stringify(t)).catch(() => {});
    else AsyncStorage.removeItem(key).catch(() => {});
  };

  return (
    <SportGate data={data} error={error} refresh={() => refresh(true)}>
      {() =>
        saved === undefined ? null : saved ? (
          <Report saved={saved} onChange={() => save(null)} onSwitch={save} />
        ) : (
          <Setup onDone={save} sportId={sportId} season={data!.season} players={data!.players} sportName={sport.name} teams={teams} />
        )
      }
    </SportGate>
  );
}

function Setup({ onDone, sportId, season, players, sportName, teams }: { onDone: (t: SavedTeam) => void; sportId: SportId; season: string; players: SPlayer[]; sportName: string; teams: number }) {
  const { sport } = useSportBundle();
  const platforms = platformsFor(sportId);
  const [source, setSource] = useState<PlatformId>(platforms[0]?.id ?? 'other');
  const platform = platforms.find((p) => p.id === source);
  const syncs = !!platform?.sync.includes(sportId);
  const [link, setLink] = useState('');
  const sleeperSport = sportId === 'nba' ? 'nba' : null;
  const [username, setUsername] = useState('');
  const [userId, setUserId] = useState<string | null>(null);
  const [leagues, setLeagues] = useState<SleeperLeagueLite[] | null>(null);
  const [league, setLeague] = useState<{ id: string; name: string; teams: LoadedTeam[] } | null>(null);
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<string | null>(null);
  const [paste, setPaste] = useState('');
  const [ids, setIds] = useState<string[]>([]);
  const [unmatched, setUnmatched] = useState<string[]>([]);
  const [picking, setPicking] = useState(false);
  const byId = useMemo(() => new Map(players.map((p) => [p.id, p])), [players]);

  const run = async (fn: () => Promise<void>) => {
    setBusy(true);
    setErr(null);
    try {
      await fn();
    } catch (e) {
      setErr(e instanceof Error ? e.message : 'Something went wrong.');
    } finally {
      setBusy(false);
    }
  };

  return (
    <ScrollView contentContainerStyle={{ padding: 14, paddingBottom: 40 }} keyboardShouldPersistTaps="handled">
      <Card>
        <H2>Connect your {sportName} league</H2>
        <Text style={styles.muted}>Connect once and Fantasy Scout remembers your team: report card, weak spots, injury alerts and free agents to grab.</Text>
      </Card>
      <Text style={[styles.muted, { fontFamily: FONT, fontWeight: '700', marginBottom: 6 }]}>Where is your league?</Text>
      <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8, marginBottom: 12 }}>
        {platforms.map((p) => {
          const active = source === p.id;
          const auto = p.sync.includes(sportId);
          return (
            <Pressable
              key={p.id}
              onPress={() => {
                setSource(p.id);
                setLeague(null);
                setErr(null);
              }}
              accessibilityRole="button"
              accessibilityState={{ selected: active }}
              style={{ width: '48%', flexGrow: 1, padding: 10, borderRadius: 12, borderWidth: 1.5, borderColor: active ? colors.accent : colors.border, backgroundColor: active ? colors.accentDim : colors.card }}
            >
              <Text style={{ fontFamily: FONT, fontWeight: '800', color: colors.text }}>{p.name}</Text>
              <Text style={{ fontFamily: FONT, fontSize: 12, color: auto ? colors.accent : colors.muted }}>{auto ? 'Syncs automatically' : 'Paste your roster'}</Text>
            </Pressable>
          );
        })}
      </View>

      {(source === 'espn' || source === 'fantrax') && syncs && !league && (
        <Card>
          <Text style={[styles.text, { fontFamily: FONT, fontWeight: '700', marginBottom: 4 }]}>{platform?.name} league link</Text>
          <Text style={[styles.muted, { marginBottom: 8 }]}>{platform?.help}</Text>
          <TextInput value={link} onChangeText={setLink} placeholder={source === 'espn' ? 'fantasy.espn.com/…?leagueId=…' : 'fantrax.com/fantasy/league/…'} placeholderTextColor={colors.muted} autoCapitalize="none" autoCorrect={false} style={[styles.input, { marginBottom: 10 }]} />
          <Button
            label="Load league"
            loading={busy}
            disabled={!link.trim()}
            onPress={() =>
              run(async () => {
                const r = source === 'espn' ? await loadEspnAny(sportId, link, season) : await loadFantrax(sportId, link);
                setLeague({ id: link.trim(), name: r.name, teams: fromRemote(r, players) });
              })
            }
          />
        </Card>
      )}

      {source === 'sleeper' && !league && (
        <Card>
          <Text style={[styles.text, { fontFamily: FONT, fontWeight: '700', marginBottom: 8 }]}>Your Sleeper username</Text>
          <TextInput value={username} onChangeText={setUsername} placeholder="username" placeholderTextColor={colors.muted} autoCapitalize="none" autoCorrect={false} style={[styles.input, { marginBottom: 10 }]} />
          <Button
            label="Find my leagues"
            loading={busy && !leagues}
            disabled={!username.trim()}
            onPress={() =>
              run(async () => {
                const u = await getJson<{ user_id: string } | null>(`https://api.sleeper.app/v1/user/${encodeURIComponent(username.trim())}`);
                if (!u) throw new Error('No Sleeper user with that name.');
                setUserId(u.user_id);
                const list = await getJson<SleeperLeagueLite[]>(`https://api.sleeper.app/v1/user/${u.user_id}/leagues/${sleeperSport}/${season.slice(0, 4)}`);
                if (!list.length) throw new Error(`No ${season} ${sportName} leagues found.`);
                setLeagues(list);
              })
            }
          />
          {leagues?.map((l) => (
            <Pressable
              key={l.league_id}
              onPress={() => run(async () => setLeague({ id: l.league_id, name: l.name, teams: await sleeperRosters(l.league_id) }))}
              accessibilityRole="button"
              style={{ marginTop: 10, padding: 12, borderRadius: 12, borderWidth: 1, borderColor: colors.border, backgroundColor: colors.cardAlt }}
            >
              <Text style={[styles.text, { fontFamily: FONT, fontWeight: '700' }]}>{l.name}</Text>
              <Text style={styles.muted}>{l.total_rosters} teams</Text>
            </Pressable>
          ))}
        </Card>
      )}

      {league && (
        <Card>
          <H2>{league.name}</H2>
          <Text style={[styles.muted, { marginBottom: 6 }]}>Which team is yours?</Text>
          {[...league.teams]
            .sort((a, b) => Number(!!userId && b.ownerIds.includes(userId)) - Number(!!userId && a.ownerIds.includes(userId)))
            .map((t) => {
              const mine = !!userId && t.ownerIds.includes(userId);
              const top = t.playerIds.map((id) => byId.get(id)).filter((p): p is SPlayer => !!p).sort((a, b) => a.rank - b.rank).slice(0, 3);
              return (
                <Pressable
                  key={t.id}
                  onPress={() => onDone({ source: source === 'sleeper' ? 'sleeper' : source === 'espn' ? 'espn' : 'fantrax', leagueId: league.id, leagueName: league.name, teamId: t.id, teamName: t.name, userId: userId ?? undefined })}
                  accessibilityRole="button"
                  style={({ pressed }) => [styles.row, { paddingVertical: 10, borderTopWidth: 1, borderTopColor: colors.border, opacity: pressed ? 0.6 : 1 }]}
                >
                  <Ionicons name={mine ? 'person-circle' : 'shield-outline'} size={22} color={colors.accent} />
                  <View style={{ flex: 1, marginLeft: 10 }}>
                    <Text style={[styles.text, { fontFamily: FONT, fontWeight: mine ? '800' : '600' }]}>{t.name}{mine ? '  (you)' : ''}</Text>
                    {top.length > 0 && <Text style={styles.muted} numberOfLines={1}>{top.map((p) => p.name).join(', ')}</Text>}
                  </View>
                  <Ionicons name="chevron-forward" size={18} color={colors.muted} />
                </Pressable>
              );
            })}
        </Card>
      )}

      {!syncs && (
        <Card>
          <Text style={[styles.text, { fontFamily: FONT, fontWeight: '700', marginBottom: 4 }]}>Paste your {platform?.name ?? ''} roster</Text>
          <Text style={[styles.muted, { marginBottom: 8 }]}>{platform?.help} Or add players one by one.</Text>
          <TextInput value={paste} onChangeText={setPaste} placeholder="Paste your roster here" placeholderTextColor={colors.muted} multiline autoCorrect={false} style={[styles.input, { minHeight: 110, textAlignVertical: 'top', marginBottom: 10 }]} />
          <Button
            label="Find these players"
            kind="secondary"
            disabled={!paste.trim()}
            onPress={() => {
              const r = matchNames(paste, players);
              setIds((x) => [...new Set([...x, ...r.ids])]);
              setUnmatched(r.unmatched);
            }}
          />
          {unmatched.length > 0 && <Text style={[styles.muted, { marginTop: 8, color: colors.warn }]}>Not recognized: {unmatched.slice(0, 6).join(', ')}. Add them with "Add a player".</Text>}
          {ids.map((id) => byId.get(id)).filter((p): p is SPlayer => !!p).map((p) => (
            <View key={p.id} style={[styles.row, { paddingVertical: 6 }]}>
              <Text style={[styles.text, { flex: 1 }]}>{p.name} <Text style={styles.muted}>{p.pos} {p.team ?? ''}</Text></Text>
              <Pressable onPress={() => setIds((x) => x.filter((i) => i !== p.id))} hitSlop={10} accessibilityRole="button" accessibilityLabel={`Remove ${p.name}`}>
                <Ionicons name="close-circle" size={20} color={colors.muted} />
              </Pressable>
            </View>
          ))}
          <Pressable onPress={() => setPicking(true)} accessibilityRole="button" style={[styles.row, { paddingVertical: 10 }]}>
            <Ionicons name="add" size={20} color={colors.accent} />
            <Text style={{ fontFamily: FONT, color: colors.accent, fontWeight: '700', marginLeft: 4 }}>Add a player</Text>
          </Pressable>
          <Button label={`Grade my team (${ids.length} players)`} disabled={ids.length < Math.min(5, starterSlots(sport))} onPress={() => onDone({ source: 'manual', platform: source, playerIds: ids })} />
          <Text style={[styles.muted, { marginTop: 8 }]}>Compared with a typical team in a {teams}-team league. Change league size in League.</Text>
        </Card>
      )}
      {err && <Text style={[styles.text, { color: colors.danger }]}>{err}</Text>}
      <SPlayerPicker visible={picking} title="Add a player on your team" players={players} sport={sport} exclude={new Set(ids)} onPick={(p) => { setIds((x) => [...x, p.id]); setPicking(false); }} onClose={() => setPicking(false)} />
    </ScrollView>
  );
}

function Report({ saved, onChange, onSwitch }: { saved: SavedTeam; onChange: () => void; onSwitch: (t: SavedTeam) => void }) {
  const { sport, sportId, data, teams, byId } = useSportBundle();
  const [switching, setSwitching] = useState(false);
  const [league, setLeague] = useState<LoadedTeam[] | null>(null);
  const [err, setErr] = useState<string | null>(null);
  const [busy, setBusy] = useState(saved.source !== 'manual');
  const load = useCallback(async () => {
    if (saved.source === 'manual' || !saved.leagueId || !data) return;
    setBusy(true);
    setErr(null);
    try {
      setLeague(await loadTeams(saved, sportId, data.season, data.players));
    } catch (e) {
      setErr(e instanceof Error ? e.message : "Couldn't load your league.");
    } finally {
      setBusy(false);
    }
  }, [saved, sportId, data]);
  useEffect(() => {
    load();
  }, [load]);

  const report = useMemo(() => {
    if (!data) return null;
    if (saved.source === 'manual') return gradeTeam({ sport, players: data.players, myTeam: { id: 'me', name: 'My team', playerIds: saved.playerIds ?? [] }, teams });
    if (!league) return null;
    const me = league.find((t) => t.id === saved.teamId);
    if (!me) return null;
    return gradeTeam({ sport, players: data.players, myTeam: me, league, teams: league.length });
  }, [data, saved, league, sport, teams]);

  if (busy) return <Text style={[styles.muted, { padding: 20 }]}>Grading your team…</Text>;
  if (err || !report) {
    return (
      <View style={{ padding: 16 }}>
        <Text style={[styles.text, { color: colors.danger, marginBottom: 12 }]}>{err ?? "Couldn't grade this team."}</Text>
        <Button label="Try again" onPress={load} />
        <View style={{ height: 10 }} />
        <Button label="Connect a different team" kind="secondary" onPress={onChange} />
      </View>
    );
  }
  const name = saved.teamName ?? 'My team';
  return (
    <ScrollView contentContainerStyle={{ padding: 14, paddingBottom: 40 }}>
      <Card style={{ alignItems: 'center', borderColor: GRADE_COLOR[report.grade], borderWidth: 2 }}>
        <Text style={styles.muted}>{saved.leagueName ? `${saved.leagueName} · ` : ''}{sport.name}</Text>
        <Text style={[styles.h2, { marginTop: 4 }]}>{name}</Text>
        <Text style={{ fontFamily: FONT, fontSize: 64, fontWeight: '900', color: GRADE_COLOR[report.grade], lineHeight: 72 }}>{report.grade}</Text>
        <Text style={[styles.text, { textAlign: 'center' }]}>
          {report.rank ? `${report.rank} of ${report.of} teams · ` : ''}
          {report.points.toLocaleString()} projected starter points {data!.phase === 'in season' ? 'for the rest of the season' : 'next season'}
        </Text>
        <Text style={styles.muted}>{report.rank ? 'League' : 'Typical team'} average: {report.average.toLocaleString()}</Text>
      </Card>
      {league && (
        <Pressable onPress={() => setSwitching(!switching)} accessibilityRole="button" style={[styles.row, { justifyContent: 'center', marginTop: -4, marginBottom: 12 }]}>
          <Ionicons name="swap-horizontal" size={16} color={colors.accent} />
          <Text style={{ fontFamily: FONT, color: colors.accent, fontWeight: '700', marginLeft: 4 }}>{switching ? 'Close' : 'Not your team? Switch team'}</Text>
        </Pressable>
      )}
      {league && switching && (
        <Card>
          {league.map((t) => (
            <Pressable
              key={t.id}
              onPress={() => {
                setSwitching(false);
                onSwitch({ ...saved, teamId: t.id, teamName: t.name });
              }}
              accessibilityRole="button"
              style={[styles.row, { paddingVertical: 10, borderTopWidth: 1, borderTopColor: colors.border }]}
            >
              <Ionicons name={t.id === saved.teamId ? 'checkmark-circle' : saved.userId && t.ownerIds.includes(saved.userId) ? 'person-circle' : 'shield-outline'} size={20} color={colors.accent} />
              <View style={{ flex: 1, marginLeft: 8 }}>
                <Text style={[styles.text, { fontFamily: FONT, fontWeight: t.id === saved.teamId ? '800' : '600' }]}>{t.name}</Text>
                <Text style={styles.muted} numberOfLines={1}>{t.playerIds.map((id) => byId.get(id)).filter((p): p is SPlayer => !!p).sort((a, b) => a.rank - b.rank).slice(0, 3).map((p) => p.name).join(', ')}</Text>
              </View>
            </Pressable>
          ))}
        </Card>
      )}
      <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8, marginBottom: 12 }}>
        {report.groups.map((g) => (
          <View key={g.pos} style={{ flexGrow: 1, minWidth: 70, backgroundColor: colors.card, borderRadius: 12, borderWidth: 1, borderColor: colors.border, padding: 10, alignItems: 'center' }}>
            <Text style={{ fontFamily: FONT, color: colors.muted, fontWeight: '700' }}>{g.pos}</Text>
            <Text style={{ fontFamily: FONT, fontSize: 26, fontWeight: '900', color: GRADE_COLOR[g.grade] }}>{g.grade}</Text>
          </View>
        ))}
      </View>
      <Bullets title="Strengths" icon="trending-up" color={colors.good} items={report.strengths} />
      <Bullets title="Weaknesses" icon="trending-down" color={colors.danger} items={report.weaknesses} />
      <Bullets title="Watch out" icon="alert-circle" color={colors.warn} items={report.alerts} />
      {report.pickups.length > 0 && (
        <Card style={{ paddingHorizontal: 0 }}>
          <View style={{ paddingHorizontal: 14 }}>
            <H2>Free agents to grab</H2>
            <Text style={[styles.muted, { marginBottom: 6 }]}>Not on any roster in your league, at your weakest spots.</Text>
          </View>
          {report.pickups.map((p) => <SPlayerRow key={p.id} player={p} sport={sport} right={`${p.ros.toLocaleString()} pts`} />)}
        </Card>
      )}
      <Card style={{ paddingHorizontal: 0 }}>
        <View style={{ paddingHorizontal: 14 }}><H2>Best lineup</H2></View>
        {report.lineup.starters.map((s) => (
          <SPlayerRow key={s.player.id} player={s.player} sport={sport} sub={`${s.slot} · ${pts(s.player.projPerGame)} per ${sport.periodLabel}`} right={s.player.ros.toLocaleString()} />
        ))}
        {report.lineup.bench.filter((p) => byId.has(p.id)).slice(0, 8).map((p) => (
          <SPlayerRow key={p.id} player={p} sport={sport} sub="Bench" right={p.ros.toLocaleString()} />
        ))}
      </Card>
      {saved.source !== 'manual' && <Button label="Refresh" kind="secondary" onPress={load} />}
      <View style={{ height: 10 }} />
      <Button label="Connect a different league" kind="secondary" onPress={onChange} />
      <Text style={[styles.muted, { marginTop: 12 }]}>Grades compare each team's best lineup by Fantasy Scout projections.</Text>
    </ScrollView>
  );
}

function Bullets({ title, icon, color, items }: { title: string; icon: React.ComponentProps<typeof Ionicons>['name']; color: string; items: string[] }) {
  if (!items.length) return null;
  return (
    <Card>
      <View style={[styles.row, { marginBottom: 4 }]}>
        <Ionicons name={icon} size={20} color={color} />
        <Text style={[styles.h2, { marginBottom: 0, marginLeft: 8 }]}>{title}</Text>
      </View>
      {items.map((t) => <Text key={t} style={[styles.text, { marginTop: 6, lineHeight: 21 }]}>• {t}</Text>)}
    </Card>
  );
}

// ---------- Trades ----------

export function SportTrade() {
  const { sport, data, error, refresh, valued, byId } = useSportBundle();
  const [give, setGive] = useState<string[]>([]);
  const [get, setGet] = useState<string[]>([]);
  const [picking, setPicking] = useState<'give' | 'get' | null>(null);
  const vor = useMemo(() => new Map(valued.map((v) => [v.player.id, v.vor])), [valued]);
  const result = useMemo(() => {
    const g = give.map((id) => byId.get(id)).filter((p): p is SPlayer => !!p);
    const r = get.map((id) => byId.get(id)).filter((p): p is SPlayer => !!p);
    return g.length && r.length ? analyzeTrade(g, r, valued) : null;
  }, [give, get, byId, valued]);
  const color = result?.verdict === 'Accept' ? colors.good : result?.verdict === 'Decline' ? colors.danger : colors.warn;

  const Side = ({ title, ids, set, which }: { title: string; ids: string[]; set: (x: string[]) => void; which: 'give' | 'get' }) => (
    <Card style={{ paddingHorizontal: 0 }}>
      <View style={{ paddingHorizontal: 14 }}><H2>{title}</H2></View>
      {ids.map((id) => byId.get(id)).filter((p): p is SPlayer => !!p).map((p) => (
        <SPlayerRow
          key={p.id}
          player={p}
          sport={sport}
          sub={`${p.ros.toLocaleString()} proj pts`}
          right={
            <Pressable onPress={() => set(ids.filter((x) => x !== p.id))} hitSlop={10} accessibilityRole="button" accessibilityLabel={`Remove ${p.name}`} style={styles.row}>
              <Text style={{ fontFamily: FONT, fontWeight: '800', color: colors.text, marginRight: 8 }}>{Math.round(vor.get(p.id) ?? 0)}</Text>
              <Ionicons name="close-circle" size={20} color={colors.muted} />
            </Pressable>
          }
        />
      ))}
      <Pressable onPress={() => setPicking(which)} accessibilityRole="button" style={[styles.row, { paddingHorizontal: 14, paddingTop: 10 }]}>
        <Ionicons name="add" size={20} color={colors.accent} />
        <Text style={{ fontFamily: FONT, color: colors.accent, fontWeight: '700', marginLeft: 4 }}>Add a player</Text>
      </Pressable>
    </Card>
  );

  return (
    <SportGate data={data} error={error} refresh={() => refresh(true)}>
      {() => (
        <ScrollView contentContainerStyle={{ padding: 14, paddingBottom: 40 }}>
          <Side title="You give" ids={give} set={setGive} which="give" />
          <Side title="You get" ids={get} set={setGet} which="get" />
          {result ? (
            <Card style={{ borderColor: color, borderWidth: 2 }}>
              <Text style={{ fontFamily: FONT, fontSize: 28, fontWeight: '900', color }}>{result.verdict}</Text>
              <Text style={[styles.text, { marginTop: 4 }]}>{result.summary}</Text>
              <Text style={[styles.muted, { marginTop: 6 }]}>Value over replacement: you give {result.give}, you get {result.get}. Extra players in a deal count less because they take roster spots.</Text>
            </Card>
          ) : (
            <Text style={[styles.muted, { textAlign: 'center' }]}>Add players to both sides to see the verdict. Numbers are rest-of-season points over a replacement player.</Text>
          )}
          <SPlayerPicker
            visible={!!picking}
            title={picking === 'give' ? 'Player you give' : 'Player you get'}
            players={data!.players}
            sport={sport}
            exclude={new Set([...give, ...get])}
            right={(p) => String(Math.round(vor.get(p.id) ?? 0))}
            onPick={(p) => {
              if (picking === 'give') setGive([...give, p.id]);
              else setGet([...get, p.id]);
              setPicking(null);
            }}
            onClose={() => setPicking(null)}
          />
        </ScrollView>
      )}
    </SportGate>
  );
}

// ---------- League ----------

export function SportLeague() {
  const { sport, teams, setTeams, data } = useSportBundle();
  return (
    <ScrollView contentContainerStyle={{ padding: 14, paddingBottom: 40 }}>
      <Card>
        <H2>League size</H2>
        <Text style={[styles.muted, { marginBottom: 8 }]}>Used for player values, replacement level, mock drafts and report cards.</Text>
        <View style={[styles.row, { flexWrap: 'wrap' }]}>
          {[8, 10, 12, 14, 16].map((n) => <Chip key={n} label={`${n} teams`} active={teams === n} onPress={() => setTeams(n)} />)}
        </View>
      </Card>
      <Card>
        <H2>Lineup</H2>
        {sport.slots.map((s) => (
          <View key={s.slot} style={[styles.row, { justifyContent: 'space-between', paddingVertical: 5 }]}>
            <Text style={[styles.text, { fontFamily: FONT, fontWeight: '700' }]}>{s.count} × {s.slot}</Text>
            <Text style={styles.muted}>{s.eligible.join(', ')}</Text>
          </View>
        ))}
        <Text style={[styles.text, { fontFamily: FONT, fontWeight: '700', marginTop: 5 }]}>{sport.bench} × Bench</Text>
      </Card>
      <Card>
        <H2>Scoring</H2>
        {sport.scoring.map((r) => (
          <View key={r.label} style={[styles.row, { justifyContent: 'space-between', paddingVertical: 4 }]}>
            <Text style={styles.text}>{r.label}</Text>
            <Text style={{ fontFamily: FONT, fontWeight: '800', color: r.points < 0 ? colors.danger : colors.text }}>{r.points > 0 ? '+' : ''}{r.points}</Text>
          </View>
        ))}
        <Text style={[styles.muted, { marginTop: 8 }]}>A common points format for {sport.name}. Your league may score a little differently; rankings stay close.</Text>
      </Card>
      {data && (
        <Card>
          <H2>Data</H2>
          <Text style={styles.muted}>{sport.name} {data.season} · updated {new Date(data.generatedAt).toLocaleString()}</Text>
          {data.sources.map((s, i) => (
            <Text key={`${s.name}${i}`} style={styles.muted}>{s.ok ? '✓' : '✗'} {s.name}{s.items != null ? ` (${s.items})` : ''}</Text>
          ))}
        </Card>
      )}
    </ScrollView>
  );
}
