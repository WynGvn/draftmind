import { useEffect, useMemo, useRef, useState } from 'react';
import { FlatList, Pressable, ScrollView, Text, View } from 'react-native';
import { FONT } from '@/components/typography';
import { Button, Card, Chip, colors, H2, Metric, PosBadge, Rule, styles } from '@/components/ui';
import { cpuPick, gradeTeam, rosterOf, suggestPicks, teamForPick, type DraftState } from '@/lib/multi/engine';
import { planSportDraft, type SDraftPlan } from '@/lib/multi/plan';
import { starterSlots } from '@/lib/sports';
import { pts, SPlayerRow, SportGate, useSportBundle } from './common';

const GRADE_COLOR: Record<string, string> = { 'A+': '#0EA35F', A: '#0EA35F', B: '#59A12C', C: '#9099A8', D: '#DE8C06', F: '#E7665D' };

/** Mock draft for any sport: you against computer teams that draft by value and need. */
/** Any league size a real draft uses. */
const TEAM_SIZES = Array.from({ length: 13 }, (_, i) => i + 4);

export function SportDraft() {
  const { sportId, sport, data, error, refresh, valued, teams, setTeams, byId } = useSportBundle();
  const rounds = starterSlots(sport) + sport.bench;
  const [slot, setSlot] = useState(1);
  const [state, setState] = useState<DraftState | null>(null);
  const [pos, setPos] = useState('ALL');
  const [plan, setPlan] = useState<SDraftPlan | null>(null);
  const [planning, setPlanning] = useState(false);
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);

  useEffect(() => {
    setState(null);
    setPlan(null);
  }, [sportId, teams]);
  useEffect(() => () => { if (timer.current) clearTimeout(timer.current); }, []);

  const total = teams * rounds;
  const taken = useMemo(() => new Set(state?.picks.map((p) => p.playerId)), [state]);
  const available = useMemo(() => valued.filter((v) => !taken.has(v.player.id)), [valued, taken]);
  const nextPick = (state?.picks.length ?? 0) + 1;
  const done = !!state && state.picks.length >= total;
  const onClock = state && !done ? teamForPick(nextPick, teams) : null;
  const myTurn = onClock === state?.mySlot;
  const mine = useMemo(() => (state ? rosterOf(state, state.mySlot, byId) : []), [state, byId]);

  // Computer teams pick until it's your turn.
  useEffect(() => {
    if (!state || done || myTurn) return;
    timer.current = setTimeout(() => {
      setState((s) => {
        if (!s) return s;
        const n = s.picks.length + 1;
        const team = teamForPick(n, s.teams);
        const avail = valued.filter((v) => !s.picks.some((p) => p.playerId === v.player.id));
        const pick = cpuPick(avail, rosterOf(s, team, byId), sport);
        return pick ? { ...s, picks: [...s.picks, { pickNo: n, team, playerId: pick.player.id }] } : s;
      });
    }, 180);
    return () => {
      if (timer.current) clearTimeout(timer.current);
    };
  }, [state, done, myTurn, valued, byId, sport]);

  const draft = (playerId: string) => {
    if (!state || !myTurn) return;
    setState({ ...state, picks: [...state.picks, { pickNo: nextPick, team: state.mySlot, playerId }] });
  };

  const suggestions = useMemo(() => (myTurn ? suggestPicks(available, mine, sport, 3) : []), [myTurn, available, mine, sport]);
  const list = useMemo(() => available.filter((v) => pos === 'ALL' || v.player.positions.includes(pos)).slice(0, 120), [available, pos]);

  const result = useMemo(() => {
    if (!done || !state || !data) return null;
    const league = Array.from({ length: teams }, (_, i) => ({ id: String(i + 1), name: `Team ${i + 1}`, playerIds: state.picks.filter((p) => p.team === i + 1).map((p) => p.playerId) }));
    return gradeTeam({ sport, players: data.players, myTeam: league[state.mySlot - 1], league, teams });
  }, [done, state, data, teams, sport]);

  return (
    <SportGate data={data} error={error} refresh={() => refresh(true)}>
      {() =>
        !state ? (
          <ScrollView contentContainerStyle={{ padding: 14, paddingBottom: 40 }}>
            <Card>
              <H2>{sport.name} mock draft</H2>
              <Text style={styles.muted}>
                {teams} teams, {rounds} rounds, snake order. Computer teams draft by Fantasy Scout value and their roster needs. Rankings use{' '}
                {data!.phase === 'in season' ? 'rest-of-season' : 'next-season'} projections.
              </Text>
            </Card>
            <Card>
              <H2>Teams in this draft</H2>
              <View style={[styles.row, { flexWrap: 'wrap' }]}>
                {TEAM_SIZES.map((n) => (
                  <Chip
                    key={n}
                    label={String(n)}
                    active={teams === n}
                    onPress={() => {
                      setTeams(n);
                      setPlan(null);
                      if (slot > n) setSlot(n);
                    }}
                  />
                ))}
              </View>
              <Text style={[styles.muted, { marginTop: 8 }]}>
                {teams} teams × {rounds} rounds = {teams * rounds} picks. Remembered for {sport.short}.
              </Text>
            </Card>
            <Card>
              <H2>Your draft spot</H2>
              <View style={[styles.row, { flexWrap: 'wrap' }]}>
                {Array.from({ length: teams }, (_, i) => i + 1).map((n) => (
                  <Chip key={n} label={String(n)} active={slot === n} onPress={() => { setSlot(n); setPlan(null); }} />
                ))}
                <Chip label="Random" onPress={() => { setSlot(1 + Math.floor(Math.random() * teams)); setPlan(null); }} />
              </View>
              <Button label="Start draft" onPress={() => setState({ teams, rounds, mySlot: slot, picks: [] })} />
            </Card>
            <Card>
              <H2>Your draft plan</H2>
              <Text style={[styles.muted, { marginBottom: 10 }]}>
                Plays the draft out from pick {slot} of {teams} and reports what was usually the right call in each
                round, and who was still there.
              </Text>
              <Button
                label={plan ? 'Plan again' : 'Plan my draft'}
                kind="secondary"
                loading={planning}
                onPress={() => {
                  setPlanning(true);
                  // Let the spinner paint before a second of simulation blocks the thread.
                  setTimeout(() => {
                    try {
                      setPlan(planSportDraft(valued, sport, { teams, rounds, slot, slots: sport.slots }, { drafts: 12 }));
                    } finally {
                      setPlanning(false);
                    }
                  }, 30);
                }}
              />
              {plan && <SportPlanView plan={plan} />}
            </Card>
          </ScrollView>
        ) : (
          <View style={{ flex: 1 }}>
            <View style={{ padding: 12, backgroundColor: done ? colors.card : myTurn ? colors.brand : colors.card, borderBottomWidth: 1, borderBottomColor: colors.border }}>
              <Text style={{ fontFamily: FONT, fontWeight: '900', fontSize: 16, color: myTurn ? colors.onAccent : colors.text }}>
                {done ? 'Draft complete' : myTurn ? `You're on the clock · pick ${nextPick}` : `Team ${onClock} is picking… (pick ${nextPick})`}
              </Text>
              <Text style={{ fontFamily: FONT, color: myTurn ? 'rgba(255,255,255,0.85)' : colors.muted, fontSize: 12 }}>
                Round {Math.min(rounds, Math.ceil(nextPick / teams))} of {rounds} · your roster: {mine.length} players
              </Text>
            </View>
            {done && result ? (
              <ScrollView contentContainerStyle={{ padding: 14, paddingBottom: 40 }}>
                <Card style={{ alignItems: 'center', borderColor: GRADE_COLOR[result.grade], borderWidth: 2 }}>
                  <Text style={styles.muted}>Your draft grade</Text>
                  <Text style={{ fontFamily: FONT, fontSize: 60, fontWeight: '900', color: GRADE_COLOR[result.grade] }}>{result.grade}</Text>
                  <Text style={styles.text}>{result.rank} of {result.of} teams · {result.points.toLocaleString()} projected starter points</Text>
                </Card>
                {result.strengths.map((s) => <Text key={s} style={[styles.text, { marginBottom: 6 }]}>✓ {s}</Text>)}
                {result.weaknesses.map((s) => <Text key={s} style={[styles.text, { marginBottom: 6 }]}>✗ {s}</Text>)}
                <Card style={{ paddingHorizontal: 0, marginTop: 6 }}>
                  <View style={{ paddingHorizontal: 14 }}><H2>Your team</H2></View>
                  {state.picks.filter((p) => p.team === state.mySlot).map((p) => {
                    const pl = byId.get(p.playerId)!;
                    return <SPlayerRow key={p.pickNo} player={pl} sport={sport} sub={`Round ${Math.ceil(p.pickNo / teams)} · pick ${p.pickNo}`} right={pl.ros.toLocaleString()} />;
                  })}
                </Card>
                <Button label="Draft again" onPress={() => setState(null)} />
              </ScrollView>
            ) : (
              <>
                {myTurn && suggestions.length > 0 && (
                  <View style={{ paddingHorizontal: 12, paddingTop: 8 }}>
                    <Text style={[styles.muted, { fontFamily: FONT, fontWeight: '700' }]}>Suggested</Text>
                    <ScrollView horizontal showsHorizontalScrollIndicator={false} style={{ flexGrow: 0, flexShrink: 0 }}>
                      {suggestions.map((s) => (
                        <Pressable key={s.player.id} onPress={() => draft(s.player.id)} accessibilityRole="button" style={{ backgroundColor: colors.card, borderWidth: 1, borderColor: colors.accent, borderRadius: 12, padding: 10, marginRight: 8, marginTop: 6, width: 170 }}>
                          <Text style={{ fontFamily: FONT, fontWeight: '800', color: colors.text }} numberOfLines={1}>{s.player.name}</Text>
                          <Text style={styles.muted} numberOfLines={1}>{s.player.pos} {s.player.team ?? ''} · {s.player.ros.toLocaleString()} pts</Text>
                          <Text style={{ fontFamily: FONT, color: colors.accent, fontSize: 12, fontWeight: '700' }} numberOfLines={1}>{s.reason}</Text>
                        </Pressable>
                      ))}
                    </ScrollView>
                  </View>
                )}
                <ScrollView horizontal showsHorizontalScrollIndicator={false} style={{ flexGrow: 0, flexShrink: 0 }} contentContainerStyle={{ paddingHorizontal: 12, paddingTop: 8 }}>
                  {['ALL', ...sport.positions].map((p) => <Chip key={p} label={p} active={pos === p} onPress={() => setPos(p)} />)}
                  <Chip label={`My team (${mine.length})`} active={pos === 'MINE'} onPress={() => setPos('MINE')} />
                </ScrollView>
                {pos === 'MINE' ? (
                  <FlatList data={mine} keyExtractor={(p) => p.id} style={{ backgroundColor: colors.card }} renderItem={({ item }) => <SPlayerRow player={item} sport={sport} right={item.ros.toLocaleString()} />} />
                ) : (
                  <FlatList
                    data={list}
                    keyExtractor={(v) => v.player.id}
                    style={{ backgroundColor: colors.card }}
                    renderItem={({ item }) => (
                      <SPlayerRow
                        player={item.player}
                        sport={sport}
                        sub={`#${item.player.rank} · ${pts(item.player.projPerGame)} per ${sport.periodLabel}`}
                        onPress={() => draft(item.player.id)}
                        right={
                          <View style={{ alignItems: 'flex-end' }}>
                            <Text style={{ fontFamily: FONT, fontWeight: '800', color: myTurn ? colors.accent : colors.text }}>{myTurn ? 'Draft' : item.player.ros.toLocaleString()}</Text>
                            <Text style={{ fontFamily: FONT, color: colors.muted, fontSize: 11 }}>{myTurn ? `${item.player.ros.toLocaleString()} pts` : 'proj pts'}</Text>
                          </View>
                        }
                      />
                    )}
                  />
                )}
              </>
            )}
          </View>
        )
      }
    </SportGate>
  );
}

/**
 * The plan, round by round. Percentages are how often something happened across the
 * drafts played, so "C 70%" means a centre was the right call seven times in ten from
 * this slot — not a guess dressed up as a number.
 */
function SportPlanView({ plan }: { plan: SDraftPlan }) {
  return (
    <View style={{ marginTop: 14 }}>
      <Text style={[styles.text, { marginBottom: 2 }]}>{plan.summary}</Text>
      <View style={[styles.row, { marginTop: 10, marginBottom: 6 }]}>
        <Metric value={plan.projected.toLocaleString()} unit="starter pts" />
        <View style={{ width: 18 }} />
        <Metric value={`${plan.finish}`} unit={`of ${plan.teams}`} />
        <View style={{ width: 18 }} />
        <Metric value={`${plan.drafts}`} unit="drafts played" size="sm" tone="dim" />
      </View>
      <Rule lead={colors.accent} style={{ marginBottom: 4 }} />
      {plan.rounds.map((r) => (
        <View key={r.round} style={{ paddingVertical: 9, borderTopWidth: r.round === 1 ? 0 : 1, borderTopColor: colors.border }}>
          <View style={[styles.row, { justifyContent: 'space-between' }]}>
            <Text style={[styles.text, { fontWeight: '800' }]}>
              Round {r.round}
              <Text style={styles.muted}>{`  pick ${r.overall}`}</Text>
            </Text>
            <View style={styles.row}>
              {r.positions.slice(0, 2).map((p) => (
                <View key={p.pos} style={{ marginLeft: 6 }}>
                  <PosBadge pos={p.pos} />
                </View>
              ))}
            </View>
          </View>
          <Text style={[styles.muted, { marginTop: 2 }]}>{r.advice}</Text>
          {r.targets.length > 0 && (
            <Text style={[styles.muted, { marginTop: 2 }]}>
              Aim for: {r.targets.map((t) => `${t.player.name} (there ${Math.round(t.available * 100)}% of the time)`).join(', ')}
            </Text>
          )}
          {r.gone.length > 0 && (
            <Text style={[styles.muted, { marginTop: 2 }]}>Usually gone: {r.gone.map((t) => t.player.name).join(', ')}</Text>
          )}
        </View>
      ))}
    </View>
  );
}
