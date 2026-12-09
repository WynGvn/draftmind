import { FONT } from '@/components/typography';
import { useSport } from '@/lib/sportContext';
import { SportDraft } from '@/components/sport/SportDraft';
import { useMemo, useRef, useState } from 'react';
import { FlatList, Pressable, ScrollView, Text, View } from 'react-native';
import { PlayerRow } from '@/components/PlayerRow';
import { Button, Card, Chip, colors, H2, LoadingState, Metric, PosBadge, Rule, Screen, styles } from '@/components/ui';
import { aiServerUrl, getDraftAdvice, type AiAdvice } from '@/lib/ai';
import {
  advanceToUser, applyPick, availablePlayers, bestLineup, gradeDraft, isComplete, letterGrade, makeRng,
  newDraft, onTheClock, picksUntilNextTurn, suggest, teamRoster, totalPicks, type DraftState,
} from '@/lib/draftEngine';
import { planDraft, type DraftPlan } from '@/lib/draftPlan';
import { formatLabel } from '@/lib/scoring';
import { sourceLabel, useData } from '@/lib/store';
import { POSITIONS, type Position, type RankedPlayer } from '@/lib/types';

/** Any league size a real draft uses. */
const TEAM_SIZES = Array.from({ length: 13 }, (_, i) => i + 4);

function DraftScreen() {
  const { ranked, byId, settings, loading, projectionSource, adpYear, adpInUse, horizon, setHorizon, byesFor } = useData();
  const [draft, setDraft] = useState<DraftState | null>(null);
  const [slot, setSlot] = useState<number | 'random'>('random');
  // The draft can be any size without touching your league's own settings.
  const [teams, setTeams] = useState(settings.teams);
  const [plan, setPlan] = useState<DraftPlan | null>(null);
  const [planning, setPlanning] = useState(false);
  const rng = useRef(makeRng(Date.now()));
  const draftSettings = useMemo(() => ({ ...settings, teams }), [settings, teams]);

  if (loading && ranked.length === 0) return <LoadingState message="Loading players…" />;

  function pickTeams(n: number) {
    setTeams(n);
    setPlan(null);
    // A slot that no longer exists would start the draft in the wrong seat.
    if (slot !== 'random' && slot >= n) setSlot(n - 1);
  }

  function makePlan() {
    if (slot === 'random') return;
    setPlanning(true);
    // Let the spinner paint before a second of simulation blocks the thread.
    setTimeout(() => {
      try {
        setPlan(planDraft(ranked, draftSettings, slot + 1, { drafts: 16 }));
      } finally {
        setPlanning(false);
      }
    }, 30);
  }

  function start() {
    const userTeam = slot === 'random' ? Math.floor(Math.random() * teams) : slot;
    rng.current = makeRng(Date.now());
    setDraft(advanceToUser(newDraft(draftSettings, userTeam), ranked, byId, rng.current));
  }

  if (!draft) {
    return (
      <Screen>
        <ScrollView contentContainerStyle={{ padding: 14 }}>
          <Card>
            <H2>Mock draft</H2>
            <Text style={styles.muted}>
              Draft against {teams - 1} computer managers using {formatLabel(settings)} rankings. You get
              pick suggestions every turn{aiServerUrl() ? ', plus AI advice on demand' : ''}.
            </Text>
            <Text style={[styles.muted, { marginTop: 8 }]}>
              Player values: {sourceLabel(projectionSource)}.{' '}
              {adpInUse && adpYear
                ? `Computer teams draft from ${adpYear} ADP by Fantasy Football Calculator.`
                : adpYear
                  ? `The season is under way, so the board and the computer teams use rest-of-season value, not ${adpYear} preseason ADP. A player who has broken out this year goes where he is worth now.`
                  : 'Computer teams draft by player value.'}
            </Text>
            <Text style={[styles.text, { fontFamily: FONT, fontWeight: '700', marginTop: 12, marginBottom: 6 }]}>Value which weeks?</Text>
            <View style={styles.row}>
              <Chip label="Rest of season" active={horizon === 'ros'} onPress={() => { setHorizon('ros'); setPlan(null); }} />
              <Chip label="Playoffs (15–17)" active={horizon === 'playoffs'} onPress={() => { setHorizon('playoffs'); setPlan(null); }} />
            </View>
            <Text style={[styles.muted, { marginTop: 6 }]}>
              {horizon === 'playoffs'
                ? 'Weeks 15 to 17, when most leagues are decided. A week 14 bye costs a player nothing here.'
                : 'Every week left, byes included. A player on bye next week is worth less over this stretch than one who is not.'}
            </Text>
            {projectionSource === 'estimate' && (
              <Text style={[styles.muted, { color: colors.warn, marginTop: 8 }]}>
                Projections aren't available right now, so player values are estimated from Sleeper's rankings.
              </Text>
            )}
          </Card>
          <Card>
            <Text style={[styles.text, { marginBottom: 10 }]}>Teams in this draft</Text>
            <View style={[styles.row, { flexWrap: 'wrap' }]}>
              {TEAM_SIZES.map((n) => (
                <Chip key={n} label={String(n)} active={teams === n} onPress={() => pickTeams(n)} />
              ))}
            </View>
            <Text style={[styles.muted, { marginTop: 8 }]}>
              {teams === settings.teams
                ? `${teams} teams, the same as your league.`
                : `${teams} teams for this mock; your league stays at ${settings.teams}.`}
            </Text>
          </Card>
          <Card>
            <Text style={[styles.text, { marginBottom: 10 }]}>Your draft slot</Text>
            <View style={[styles.row, { flexWrap: 'wrap' }]}>
              <Chip label="Random" active={slot === 'random'} onPress={() => { setSlot('random'); setPlan(null); }} />
              {Array.from({ length: teams }, (_, i) => (
                <Chip key={i} label={String(i + 1)} active={slot === i} onPress={() => { setSlot(i); setPlan(null); }} />
              ))}
            </View>
          </Card>

          <Card>
            <H2>Your draft plan</H2>
            <Text style={[styles.muted, { marginBottom: 10 }]}>
              {slot === 'random'
                ? 'Pick a slot above and this plays the draft out many times to show what reaches you in each round.'
                : `Plays the draft ${16} times from pick ${slot + 1} of ${teams} and reports what was usually the right call in each round.`}
            </Text>
            <Button
              label={plan ? 'Plan again' : 'Plan my draft'}
              kind="secondary"
              onPress={makePlan}
              loading={planning}
              disabled={slot === 'random' || ranked.length === 0}
            />
            {plan && <PlanView plan={plan} />}
          </Card>

          <Button label="Start mock draft" onPress={start} disabled={ranked.length === 0} />
          <Text style={[styles.muted, { textAlign: 'center', marginTop: 10 }]}>
            Change scoring or import your league on the My League tab.
          </Text>
        </ScrollView>
      </Screen>
    );
  }

  if (isComplete(draft)) return <Results draft={draft} byId={byId} onRestart={() => setDraft(null)} />;

  return (
    <LiveDraft
      draft={draft}
      ranked={ranked}
      byId={byId}
      onPick={(id) => setDraft(advanceToUser(applyPick(draft, id), ranked, byId, rng.current))}
      onQuit={() => setDraft(null)}
    />
  );
}

/**
 * The plan, round by round. Percentages are how often something happened across the
 * drafts played, so "RB 70%" means a running back was the right call seven times in ten
 * from this slot — not a guess dressed up as a number.
 */
function PlanView({ plan }: { plan: DraftPlan }) {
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
              Aim for:{' '}
              {r.targets
                .map((t) => `${t.player.name} (there ${Math.round(t.available * 100)}% of the time)`)
                .join(', ')}
            </Text>
          )}
          {r.gone.length > 0 && (
            <Text style={[styles.muted, { marginTop: 2 }]}>
              Usually gone: {r.gone.map((t) => t.player.name).join(', ')}
            </Text>
          )}
        </View>
      ))}
    </View>
  );
}

function LiveDraft({
  draft, ranked, byId, onPick, onQuit,
}: {
  draft: DraftState;
  ranked: RankedPlayer[];
  byId: Map<string, RankedPlayer>;
  onPick: (id: string) => void;
  onQuit: () => void;
}) {
  const [filter, setFilter] = useState<Position | 'ALL'>('ALL');
  const [view, setView] = useState<'board' | 'team'>('board');
  const [ai, setAi] = useState<{ forPick: number; advice?: AiAdvice; error?: string; loading?: boolean }>({ forPick: -1 });

  const { teams } = draft.settings;
  const overall = draft.picks.length;
  const round = Math.floor(overall / teams) + 1;
  const pickInRound = (overall % teams) + 1;
  const available = useMemo(() => availablePlayers(draft, ranked), [draft, ranked]);
  const myRoster = teamRoster(draft, draft.userTeam, byId);
  const suggestions = useMemo(() => suggest(draft, draft.userTeam, available, byId, 3), [draft, available, byId]);
  const shown = filter === 'ALL' ? available : available.filter((p) => p.pos === filter);

  // Picks other teams made since the user's last pick.
  const lastMine = [...draft.picks].reverse().find((p) => p.team === draft.userTeam);
  const recent = draft.picks.filter((p) => p.team !== draft.userTeam && (!lastMine || p.overall > lastMine.overall)).slice(-8);

  const aiAdvice = ai.forPick === overall ? ai : null;

  async function askAi() {
    setAi({ forPick: overall, loading: true });
    try {
      const advice = await getDraftAdvice({
        settings: draft.settings,
        round,
        totalRounds: draft.rounds,
        pickInRound,
        picksUntilNextTurn: picksUntilNextTurn(draft, draft.userTeam),
        roster: myRoster,
        candidates: [...new Set([...suggestions.map((s) => s.player), ...available.slice(0, 12)])],
      });
      setAi({ forPick: overall, advice });
    } catch (e) {
      setAi({ forPick: overall, error: e instanceof Error ? e.message : 'AI advice failed.' });
    }
  }

  const header = (
    <View style={{ padding: 14, paddingBottom: 4 }}>
      <View style={[styles.row, { justifyContent: 'space-between', marginBottom: 10 }]}>
        <View>
          <Text style={[styles.h2, { marginBottom: 0 }]}>
            Round {round} · Pick {pickInRound}
          </Text>
          <Text style={styles.muted}>
            You pick {draft.userTeam + 1} of {teams} · {overall + 1}/{totalPicks(draft)} overall
          </Text>
        </View>
        <Pressable onPress={onQuit} accessibilityRole="button" hitSlop={10}>
          <Text style={{ fontFamily: FONT, color: colors.muted, fontWeight: '600' }}>Quit</Text>
        </Pressable>
      </View>

      {recent.length > 0 && (
        <ScrollView horizontal showsHorizontalScrollIndicator={false} style={{ marginBottom: 10 }}>
          {recent.map((p) => {
            const pl = byId.get(p.playerId);
            if (!pl) return null;
            return (
              <View key={p.overall} style={{ marginRight: 8, padding: 8, borderRadius: 10, backgroundColor: colors.card, borderWidth: 1, borderColor: colors.border }}>
                <Text style={{ fontFamily: FONT, color: colors.muted, fontSize: 10 }}>
                  {p.round}.{(p.overall % teams) + 1} · Team {p.team + 1}
                </Text>
                <Text style={{ fontFamily: FONT, color: colors.text, fontSize: 12, fontWeight: '600' }} numberOfLines={1}>
                  {pl.pos} {pl.name}
                </Text>
              </View>
            );
          })}
        </ScrollView>
      )}

      <Card style={{ borderColor: colors.accentDim }}>
        <Text style={[styles.text, { fontFamily: FONT, fontWeight: '700', marginBottom: 6 }]}>You're on the clock — best picks for you</Text>
        {suggestions.map((s, i) => (
          <View key={s.player.id} style={[styles.row, { paddingVertical: 8, borderTopWidth: i ? 1 : 0, borderTopColor: colors.border }]}>
            <PosBadge pos={s.player.pos} />
            <View style={{ flex: 1, marginHorizontal: 10 }}>
              <Text style={[styles.text, { fontFamily: FONT, fontWeight: '600' }]} numberOfLines={1}>
                {s.player.name} <Text style={styles.muted}>{s.player.team ?? ''}</Text>
              </Text>
              <Text style={styles.muted}>{s.reason}</Text>
            </View>
            <DraftButton onPress={() => onPick(s.player.id)} />
          </View>
        ))}
        {aiServerUrl() ? (
          <View style={{ marginTop: 8 }}>
            {!aiAdvice?.advice && (
              <Button label={aiAdvice?.loading ? 'Thinking…' : '✨ Ask AI for advice'} kind="secondary" onPress={askAi} loading={aiAdvice?.loading} />
            )}
            {aiAdvice?.error && <Text style={[styles.muted, { color: colors.danger, marginTop: 8 }]}>{aiAdvice.error}</Text>}
            {aiAdvice?.advice && <AiCard advice={aiAdvice.advice} player={byId.get(aiAdvice.advice.pickId)} onPick={onPick} />}
          </View>
        ) : null}
      </Card>

      <View style={[styles.row, { flexWrap: 'wrap' }]}>
        <Chip label="Available" active={view === 'board'} onPress={() => setView('board')} />
        <Chip label={`My team (${myRoster.length})`} active={view === 'team'} onPress={() => setView('team')} />
      </View>
      {view === 'board' && (
        <ScrollView horizontal showsHorizontalScrollIndicator={false}>
          {(['ALL', ...POSITIONS] as const).map((p) => (
            <Chip key={p} label={p} active={filter === p} onPress={() => setFilter(p)} />
          ))}
        </ScrollView>
      )}
    </View>
  );

  if (view === 'team') {
    const lineup = bestLineup(myRoster, draft.settings);
    return (
      <Screen>
        <ScrollView>
          {header}
          <View style={{ paddingHorizontal: 14 }}>
            <Text style={[styles.muted, { marginBottom: 6 }]}>Projected starting lineup: {lineup.points.toFixed(0)} pts</Text>
          </View>
          {myRoster.length === 0 && <Text style={[styles.muted, { padding: 14 }]}>No picks yet.</Text>}
          {myRoster.map((p) => {
            const slot = lineup.starters.find((s) => s.player.id === p.id)?.slot;
            return (
              <PlayerRow
                key={p.id}
                player={p}
                index={slot ? slot.replace('SUPER_FLEX', 'SF').replace('_FLEX', 'F') : 'BN'}
                primary={{ label: 'proj', value: p.proj.toFixed(0) }}
              />
            );
          })}
        </ScrollView>
      </Screen>
    );
  }

  return (
    <Screen>
      <FlatList
        data={shown.slice(0, 200)}
        keyExtractor={(p) => p.id}
        ListHeaderComponent={header}
        initialNumToRender={15}
        renderItem={({ item }) => (
          <PlayerRow
            player={item}
            index={ranked.indexOf(item) + 1}
            secondary={item.adp !== undefined ? { label: 'ADP', value: item.adp.toFixed(0) } : { label: 'ROS', value: item.proj.toFixed(0) }}
            primary={{ label: 'value', value: `${item.vor > 0 ? '+' : ''}${item.vor.toFixed(0)}` }}
            right={<View style={{ marginLeft: 10 }}><DraftButton onPress={() => onPick(item.id)} /></View>}
          />
        )}
      />
    </Screen>
  );
}

function DraftButton({ onPress }: { onPress: () => void }) {
  return (
    <Pressable
      onPress={onPress}
      accessibilityRole="button"
      accessibilityLabel="Draft player"
      style={({ pressed }) => ({
        backgroundColor: pressed ? colors.brand : colors.accent,
        borderRadius: 9,
        paddingHorizontal: 12,
        paddingVertical: 7,
      })}
    >
      <Text style={{ fontFamily: FONT, color: colors.onAccent, fontWeight: '800', fontSize: 13 }}>Draft</Text>
    </Pressable>
  );
}

function AiCard({ advice, player, onPick }: { advice: AiAdvice; player?: RankedPlayer; onPick: (id: string) => void }) {
  return (
    <View style={{ marginTop: 4, padding: 12, borderRadius: 12, backgroundColor: colors.cardAlt, borderWidth: 1, borderColor: colors.info }}>
      <Text style={{ fontFamily: FONT, color: colors.info, fontWeight: '800', marginBottom: 4 }}>✨ AI pick: {player?.name ?? 'Unknown'}</Text>
      {!!advice.headline && <Text style={[styles.text, { fontFamily: FONT, fontWeight: '600', marginBottom: 4 }]}>{advice.headline}</Text>}
      <Text style={[styles.muted, { marginBottom: 10 }]}>{advice.reasoning}</Text>
      {player && <Button label={`Draft ${player.name}`} onPress={() => onPick(player.id)} />}
    </View>
  );
}

function Results({ draft, byId, onRestart }: { draft: DraftState; byId: Map<string, RankedPlayer>; onRestart: () => void }) {
  const results = useMemo(() => gradeDraft(draft, byId), [draft, byId]);
  const mine = results[draft.userTeam];
  const roster = teamRoster(draft, draft.userTeam, byId);
  const lineup = bestLineup(roster, draft.settings);
  const grade = letterGrade(mine.rank, draft.settings.teams);
  const myPicks = draft.picks.filter((p) => p.team === draft.userTeam);

  return (
    <Screen>
      <ScrollView contentContainerStyle={{ padding: 14 }}>
        <Card style={{ alignItems: 'center', borderColor: colors.accentDim }}>
          <Text style={styles.muted}>Your draft grade</Text>
          <Text style={{ fontFamily: FONT, color: colors.accent, fontSize: 56, fontWeight: '900' }}>{grade}</Text>
          <Text style={styles.text}>
            #{mine.rank} of {draft.settings.teams} · {mine.points.toFixed(0)} projected starter pts
          </Text>
        </Card>

        <Card>
          <H2>Your picks</H2>
          {myPicks.map((p) => {
            const pl = byId.get(p.playerId);
            if (!pl) return null;
            const starter = lineup.starters.some((s) => s.player.id === pl.id);
            return (
              <View key={p.overall} style={[styles.row, { paddingVertical: 6 }]}>
                <Text style={[styles.muted, { width: 46 }]}>
                  {p.round}.{(p.overall % draft.settings.teams) + 1}
                </Text>
                <PosBadge pos={pl.pos} />
                <Text style={[styles.text, { marginLeft: 8, flex: 1 }]} numberOfLines={1}>
                  {pl.name}
                </Text>
                <Text style={[styles.muted, { color: starter ? colors.accent : colors.muted }]}>{starter ? 'Starter' : 'Bench'}</Text>
              </View>
            );
          })}
        </Card>

        <Card>
          <H2>League standings (projected)</H2>
          {[...results]
            .sort((a, b) => a.rank - b.rank)
            .map((r) => (
              <View key={r.team} style={[styles.row, { paddingVertical: 5 }]}>
                <Text style={[styles.muted, { width: 30 }]}>{r.rank}.</Text>
                <Text style={[styles.text, { fontFamily: FONT, flex: 1, fontWeight: r.team === draft.userTeam ? '800' : '400', color: r.team === draft.userTeam ? colors.accent : colors.text }]}>
                  {r.team === draft.userTeam ? 'You' : `Team ${r.team + 1}`}
                </Text>
                <Text style={styles.text}>{r.points.toFixed(0)}</Text>
              </View>
            ))}
        </Card>

        <Button label="Draft again" onPress={onRestart} />
      </ScrollView>
    </Screen>
  );
}

/** Draft: the NFL version, or the same screen for the chosen sport. */
export default function Tab() {
  const { sport } = useSport();
  if (sport === undefined) return null;
  
  return sport === 'nfl' || sport === null ? <DraftScreen /> : <SportDraft key={sport} />;
}
