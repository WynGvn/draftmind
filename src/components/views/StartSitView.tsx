import Ionicons from '@expo/vector-icons/Ionicons';
import { router } from 'expo-router';
import { useMemo, useState } from 'react';
import { FlatList, Pressable, Text, View } from 'react-native';
import { FONT } from '@/components/typography';
import { Headshot } from '@/components/Headshot';
import { PlayerPicker } from '@/components/PlayerPicker';
import { GradeBadge, VERDICT_COLORS } from '@/components/MatchupBadge';
import { Card, Chip, colors, H2, InjuryTag, Screen, styles } from '@/components/ui';
import type { PlayerMatchup } from '@/lib/matchups';
import { formatLabel } from '@/lib/scoring';
import { pickStarter, type StartSitResult } from '@/lib/startSit';
import { useData } from '@/lib/store';
import type { Position, RankedPlayer } from '@/lib/types';

const POS: Position[] = ['QB', 'RB', 'WR', 'TE'];

export function StartSitView() {
  const { ranked, byId, settings, league, support, matchups, startSitResults, loading } = useData();
  const [pos, setPos] = useState<Position>('WR');
  const [order, setOrder] = useState<'best' | 'worst'>('best');
  const [compare, setCompare] = useState<RankedPlayer[]>([]);
  const [picking, setPicking] = useState(false);

  const list = useMemo(() => {
    if (!matchups?.available) return [];
    return ranked
      .filter((p) => p.pos === pos && matchups.players[p.id] && (startSitResults.get(p.id)?.adjusted ?? 0) >= 5)
      .sort((a, b) => {
        const ma = matchups.players[a.id].mult;
        const mb = matchups.players[b.id].mult;
        return order === 'best' ? mb - ma : ma - mb;
      })
      .slice(0, 60);
  }, [ranked, pos, order, matchups, startSitResults]);

  const mults = useMemo(() => new Map(Object.entries(matchups?.players ?? {}).map(([id, m]) => [id, m.mult])), [matchups]);
  const winner = compare.length >= 2 ? pickStarter(compare.map((p) => p.id), startSitResults, mults) : null;

  if (!matchups) {
    return (
      <Screen style={{ padding: 20 }}>
        <Text style={styles.muted}>{loading ? 'Loading matchups…' : "Couldn't load this week's matchups. Pull to refresh on Home and try again."}</Text>
      </Screen>
    );
  }
  if (!matchups.available) {
    return (
      <Screen style={{ padding: 20 }}>
        <Text style={styles.text}>{matchups.reason ?? 'Matchups for this week are not ready yet.'}</Text>
      </Screen>
    );
  }

  const header = (
    <View style={{ padding: 14 }}>
      <Text style={[styles.muted, { marginBottom: 12 }]}>
        Week {matchups.week} · {formatLabel(settings)}. Projections are adjusted for each matchup: the defense's points allowed to the
        position, Vegas totals, and for receivers, the cornerback they're likely to line up against.
      </Text>

      <Card>
        <Text style={[styles.h2, { marginBottom: 2 }]}>Who should I start?</Text>
        <Text style={[styles.muted, { marginBottom: 8 }]}>Add two to four players to compare.</Text>
        {compare.map((p) => (
          <CompareRow
            key={p.id}
            player={p}
            matchup={matchups.players[p.id]}
            result={startSitResults.get(p.id)}
            winner={winner === p.id}
            decided={!!winner}
            onRemove={() => setCompare((c) => c.filter((x) => x.id !== p.id))}
          />
        ))}
        {compare.length < 4 && (
          <Pressable
            onPress={() => setPicking(true)}
            accessibilityRole="button"
            style={({ pressed }) => [styles.row, { justifyContent: 'center', paddingVertical: 11, marginTop: 6, borderRadius: 10, borderWidth: 1, borderStyle: 'dashed', borderColor: colors.accent, opacity: pressed ? 0.6 : 1 }]}
          >
            <Ionicons name="add" size={20} color={colors.accent} />
            <Text style={{ fontFamily: FONT, color: colors.accent, fontWeight: '700', marginLeft: 4 }}>Add player</Text>
          </Pressable>
        )}
      </Card>

      <Text style={[styles.h2, { marginTop: 8 }]}>Matchups this week</Text>
      <View style={[styles.row, { flexWrap: 'wrap' }]}>
        {POS.map((p) => (
          <Chip key={p} label={p} active={pos === p} onPress={() => setPos(p)} />
        ))}
      </View>
      <View style={[styles.row, { flexWrap: 'wrap' }]}>
        <Chip label="Best matchups" active={order === 'best'} onPress={() => setOrder('best')} />
        <Chip label="Toughest matchups" active={order === 'worst'} onPress={() => setOrder('worst')} />
      </View>
    </View>
  );

  // Start/Sit compares this week's opponents, which needs a week-by-week schedule.
  if (!support.weekly) {
    return (
      <Screen>
        <Card style={{ margin: 14 }}>
          <H2>Not available in the {league.name}</H2>
          <Text style={styles.muted}>
            Start/Sit weighs this week's opponent for each player, which needs a week-by-week schedule and matchup
            data. Use Players for per-game projections and rankings in this league instead.
          </Text>
        </Card>
      </Screen>
    );
  }

  return (
    <Screen>
      <FlatList
        data={list}
        keyExtractor={(p) => p.id}
        ListHeaderComponent={header}
        initialNumToRender={15}
        renderItem={({ item }) => <MatchupRow player={item} matchup={matchups.players[item.id]} result={startSitResults.get(item.id)} />}
        ListEmptyComponent={<Text style={[styles.muted, { padding: 20, textAlign: 'center' }]}>No {pos}s with a game and a usable projection this week.</Text>}
        contentContainerStyle={{ paddingBottom: 30 }}
      />
      <PlayerPicker
        visible={picking}
        title="Add a player to compare"
        exclude={new Set(compare.map((p) => p.id))}
        positions={POS}
        sortValue={(p) => startSitResults.get(p.id)?.adjusted ?? 0}
        rightText={(p) => (startSitResults.get(p.id)?.adjusted ?? 0).toFixed(1)}
        onPick={(p) => {
          setCompare((c) => [...c, byId.get(p.id) ?? p]);
          setPicking(false);
        }}
        onClose={() => setPicking(false)}
      />
    </Screen>
  );
}

function oppLabel(m: PlayerMatchup) {
  return `${m.home ? 'vs' : '@'} ${m.opp}`;
}

function shortName(name: string) {
  const parts = name.split(' ');
  return parts.length > 1 ? `${parts[0][0]}. ${parts.slice(1).join(' ')}` : name;
}

function MatchupRow({ player, matchup, result }: { player: RankedPlayer; matchup: PlayerMatchup; result?: StartSitResult }) {
  const sub = matchup.cb
    ? `${oppLabel(matchup)} · vs ${shortName(matchup.cb.name)} (${matchup.cb.spot}) · ${matchup.cb.yardsPerTarget} yds/tgt`
    : matchup.dvp
      ? `${oppLabel(matchup)} · ${matchup.dvp.ratio >= 1 ? '+' : ''}${Math.round((matchup.dvp.ratio - 1) * 100)}% pts allowed to ${player.pos}s`
      : oppLabel(matchup);
  return (
    <Pressable
      onPress={() => router.push({ pathname: '/player/[id]', params: { id: player.id } })}
      accessibilityRole="button"
      style={({ pressed }) => [styles.row, { paddingHorizontal: 14, paddingVertical: 11, borderBottomWidth: 1, borderBottomColor: colors.border, backgroundColor: pressed ? colors.cardAlt : colors.bg }]}
    >
      <GradeBadge grade={matchup.grade} />
      <View style={{ marginLeft: 10 }}>
        <Headshot player={player} size={38} />
      </View>
      <View style={{ flex: 1, marginLeft: 10 }}>
        <View style={styles.row}>
          <Text style={[styles.text, { fontFamily: FONT, fontWeight: '700', flexShrink: 1 }]} numberOfLines={1}>{player.name}</Text>
          <InjuryTag status={player.injury} />
        </View>
        <Text style={styles.muted} numberOfLines={1}>{sub}</Text>
      </View>
      <View style={{ alignItems: 'flex-end', marginLeft: 8 }}>
        <Text style={{ fontFamily: FONT, fontWeight: '800', fontSize: 16, color: colors.text }}>{(result?.adjusted ?? 0).toFixed(1)}</Text>
        {result && <Text style={{ fontFamily: FONT, fontSize: 12, fontWeight: '800', color: VERDICT_COLORS[result.verdict] }}>{result.verdict}</Text>}
      </View>
    </Pressable>
  );
}

function CompareRow({
  player, matchup, result, winner, decided, onRemove,
}: {
  player: RankedPlayer;
  matchup?: PlayerMatchup;
  result?: StartSitResult;
  winner: boolean;
  decided: boolean;
  onRemove: () => void;
}) {
  const label = !matchup ? 'No game' : result?.verdict === 'Out' ? 'Out' : decided ? (winner ? 'Start' : 'Sit') : '';
  const color = label === 'Start' ? colors.good : label ? colors.danger : colors.muted;
  return (
    <View style={{ borderTopWidth: 1, borderTopColor: colors.border, paddingVertical: 10 }}>
      <View style={styles.row}>
        <Headshot player={player} size={40} />
        <View style={{ flex: 1, marginLeft: 10 }}>
          <Text style={[styles.text, { fontFamily: FONT, fontWeight: '700' }]} numberOfLines={1}>{player.name}</Text>
          <Text style={styles.muted}>
            {player.pos} {player.team ?? 'FA'}
            {matchup ? ` · ${oppLabel(matchup)} · grade ${matchup.grade}` : ''}
          </Text>
        </View>
        <View style={{ alignItems: 'flex-end', marginRight: 10 }}>
          <Text style={{ fontFamily: FONT, fontWeight: '900', fontSize: 18, color: colors.text }}>{(result?.adjusted ?? 0).toFixed(1)}</Text>
          {!!label && <Text style={{ fontFamily: FONT, fontWeight: '900', fontSize: 13, color }}>{label}</Text>}
        </View>
        <Pressable onPress={onRemove} accessibilityRole="button" accessibilityLabel={`Remove ${player.name}`} hitSlop={10}>
          <Ionicons name="close-circle" size={22} color={colors.muted} />
        </Pressable>
      </View>
      {winner && matchup?.reasons[0] && <Text style={[styles.muted, { marginTop: 6 }]}>{matchup.reasons[0]}</Text>}
    </View>
  );
}
