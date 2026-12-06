import Ionicons from '@expo/vector-icons/Ionicons';
import { Stack } from 'expo-router';
import { useMemo, useState } from 'react';
import { FlatList, Modal, Pressable, ScrollView, Text, TextInput, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { Headshot } from '@/components/Headshot';
import { Button, Card, Chip, colors, InjuryTag, Screen, styles } from '@/components/ui';
import { formatLabel, pointsFor } from '@/lib/scoring';
import { useData } from '@/lib/store';
import { analyzeTrade, computeTradeValues, type TradeValue } from '@/lib/tradeEngine';
import { POSITIONS, type Player, type Position } from '@/lib/types';

const SEASON_GAMES = 17;

export default function TradeScreen() {
  const { ranked, model, settings, nfl } = useData();
  const [give, setGive] = useState<Player[]>([]);
  const [get, setGet] = useState<Player[]>([]);
  const [picking, setPicking] = useState<'give' | 'get' | null>(null);

  const inSeason = nfl?.season_type === 'regular' || nfl?.season_type === 'post';
  const gamesLeft = nfl?.season_type === 'post' ? 1 : inSeason ? Math.max(1, 18 - (nfl?.week ?? 1)) : SEASON_GAMES;

  // Rest-of-season points: the model's per-game projection times games left, minus expected missed games.
  const values = useMemo(() => {
    const ros = (p: Player) => {
      const m = model.get(p.id);
      if (m) return pointsFor(m.perGame, settings) * gamesLeft * (m.expectedGames / SEASON_GAMES);
      const r = ranked.find((x) => x.id === p.id);
      return r ? (r.proj * gamesLeft) / SEASON_GAMES : 0;
    };
    return computeTradeValues(ranked, ros, settings);
  }, [ranked, model, settings, gamesLeft]);

  const result = give.length && get.length ? analyzeTrade(give, get, values) : null;
  const chosen = new Set([...give, ...get].map((p) => p.id));

  const add = (p: Player) => {
    if (picking === 'give') setGive((list) => [...list, p]);
    if (picking === 'get') setGet((list) => [...list, p]);
    setPicking(null);
  };

  return (
    <Screen>
      <Stack.Screen options={{ title: 'Trade Analyzer' }} />
      <ScrollView contentContainerStyle={{ padding: 14, paddingBottom: 40 }}>
        <Text style={[styles.muted, { marginBottom: 12 }]}>
          Values use DraftMind's rest-of-season projections ({gamesLeft} game{gamesLeft === 1 ? '' : 's'} left) in{' '}
          {formatLabel(settings)}, measured against a replacement player at each position.
        </Text>

        <SideCard
          title="You give"
          icon="arrow-up-circle"
          tint={colors.danger}
          players={give}
          values={values}
          onAdd={() => setPicking('give')}
          onRemove={(id) => setGive((l) => l.filter((p) => p.id !== id))}
        />
        <View style={{ alignItems: 'center', marginVertical: -4, zIndex: 1 }}>
          <View style={{ backgroundColor: colors.card, borderRadius: 999, borderWidth: 1, borderColor: colors.border, padding: 6 }}>
            <Ionicons name="swap-vertical" size={22} color={colors.accent} />
          </View>
        </View>
        <SideCard
          title="You get"
          icon="arrow-down-circle"
          tint={colors.good}
          players={get}
          values={values}
          onAdd={() => setPicking('get')}
          onRemove={(id) => setGet((l) => l.filter((p) => p.id !== id))}
        />

        {result ? (
          <Card style={{ marginTop: 8, borderColor: result.verdict === 'win' ? colors.good : result.verdict === 'lose' ? colors.danger : colors.border, borderWidth: 2 }}>
            <Text style={{ fontSize: 24, fontWeight: '900', color: result.verdict === 'win' ? colors.good : result.verdict === 'lose' ? colors.danger : colors.text }}>
              {result.headline}
            </Text>
            <CompareBar give={result.give.total} get={result.get.total} />
            {result.reasons.map((r) => (
              <View key={r} style={[styles.row, { alignItems: 'flex-start', marginTop: 8 }]}>
                <Text style={{ color: colors.muted, marginRight: 8 }}>•</Text>
                <Text style={[styles.text, { flex: 1, lineHeight: 21 }]}>{r}</Text>
              </View>
            ))}
            <Text style={[styles.muted, { marginTop: 12 }]}>
              This compares value only; check your own lineup needs and bye weeks before accepting.
            </Text>
          </Card>
        ) : (
          <Text style={[styles.muted, { textAlign: 'center', marginTop: 16 }]}>Add at least one player to each side to see the verdict.</Text>
        )}

        {(give.length > 0 || get.length > 0) && (
          <View style={{ marginTop: 8 }}>
            <Button label="Start over" kind="secondary" onPress={() => { setGive([]); setGet([]); }} />
          </View>
        )}
      </ScrollView>

      <PlayerPicker
        visible={picking !== null}
        title={picking === 'give' ? 'Add a player you give' : 'Add a player you get'}
        exclude={chosen}
        values={values}
        onPick={add}
        onClose={() => setPicking(null)}
      />
    </Screen>
  );
}

function SideCard({
  title, icon, tint, players, values, onAdd, onRemove,
}: {
  title: string;
  icon: React.ComponentProps<typeof Ionicons>['name'];
  tint: string;
  players: Player[];
  values: Map<string, TradeValue>;
  onAdd: () => void;
  onRemove: (id: string) => void;
}) {
  return (
    <Card>
      <View style={[styles.row, { marginBottom: 8 }]}>
        <Ionicons name={icon} size={22} color={tint} />
        <Text style={[styles.h2, { marginBottom: 0, marginLeft: 8 }]}>{title}</Text>
      </View>
      {players.map((p) => {
        const v = values.get(p.id);
        return (
          <View key={p.id} style={[styles.row, { paddingVertical: 8, borderTopWidth: 1, borderTopColor: colors.border }]}>
            <Headshot player={p} size={40} />
            <View style={{ flex: 1, marginLeft: 10 }}>
              <View style={styles.row}>
                <Text style={[styles.text, { fontWeight: '700', flexShrink: 1 }]} numberOfLines={1}>{p.name}</Text>
                <InjuryTag status={p.injury} />
              </View>
              <Text style={styles.muted}>
                {p.pos} {p.team ?? 'FA'} · {v ? `${Math.round(v.ros)} pts rest of season` : 'no projection'}
              </Text>
            </View>
            <View style={{ alignItems: 'flex-end', marginRight: 10 }}>
              <Text style={{ fontWeight: '800', fontSize: 17, color: colors.text }}>{v ? Math.round(v.value) : 0}</Text>
              <Text style={{ fontSize: 10, color: colors.muted }}>value</Text>
            </View>
            <Pressable onPress={() => onRemove(p.id)} accessibilityRole="button" accessibilityLabel={`Remove ${p.name}`} hitSlop={10}>
              <Ionicons name="close-circle" size={22} color={colors.muted} />
            </Pressable>
          </View>
        );
      })}
      <Pressable
        onPress={onAdd}
        accessibilityRole="button"
        style={({ pressed }) => [styles.row, { justifyContent: 'center', paddingVertical: 12, marginTop: 4, borderRadius: 10, borderWidth: 1, borderStyle: 'dashed', borderColor: colors.accent, opacity: pressed ? 0.6 : 1 }]}
      >
        <Ionicons name="add" size={20} color={colors.accent} />
        <Text style={{ color: colors.accent, fontWeight: '700', marginLeft: 4 }}>Add player</Text>
      </Pressable>
    </Card>
  );
}

function CompareBar({ give, get }: { give: number; get: number }) {
  const total = Math.max(give + get, 1);
  return (
    <View style={{ marginVertical: 12 }}>
      <View style={{ flexDirection: 'row', height: 14, borderRadius: 7, overflow: 'hidden', backgroundColor: colors.cardAlt }}>
        <View style={{ width: `${(give / total) * 100}%`, backgroundColor: colors.danger }} />
        <View style={{ width: `${(get / total) * 100}%`, backgroundColor: colors.good }} />
      </View>
      <View style={[styles.row, { justifyContent: 'space-between', marginTop: 4 }]}>
        <Text style={styles.muted}>You give: {Math.round(give)}</Text>
        <Text style={styles.muted}>You get: {Math.round(get)}</Text>
      </View>
    </View>
  );
}

function PlayerPicker({
  visible, title, exclude, values, onPick, onClose,
}: {
  visible: boolean;
  title: string;
  exclude: Set<string>;
  values: Map<string, TradeValue>;
  onPick: (p: Player) => void;
  onClose: () => void;
}) {
  const { ranked } = useData();
  const insets = useSafeAreaInsets();
  const [query, setQuery] = useState('');
  const [pos, setPos] = useState<Position | 'ALL'>('ALL');
  const list = useMemo(() => {
    const q = query.trim().toLowerCase();
    return ranked
      .filter((p) => !exclude.has(p.id) && (pos === 'ALL' || p.pos === pos) && (!q || p.name.toLowerCase().includes(q) || p.team?.toLowerCase() === q))
      .sort((a, b) => (values.get(b.id)?.value ?? 0) - (values.get(a.id)?.value ?? 0))
      .slice(0, 150);
  }, [ranked, query, pos, exclude, values]);

  return (
    <Modal visible={visible} animationType="slide" presentationStyle="pageSheet" onRequestClose={onClose}>
      <View style={{ flex: 1, backgroundColor: colors.bg, paddingTop: 16 }}>
        <View style={[styles.row, { justifyContent: 'space-between', paddingHorizontal: 16 }]}>
          <Text style={[styles.h2, { marginBottom: 0 }]}>{title}</Text>
          <Pressable onPress={onClose} accessibilityRole="button" hitSlop={10}>
            <Text style={{ color: colors.accent, fontWeight: '700', fontSize: 16 }}>Done</Text>
          </Pressable>
        </View>
        <View style={{ paddingHorizontal: 16, paddingTop: 12 }}>
          <TextInput
            value={query}
            onChangeText={setQuery}
            placeholder="Search players or team"
            placeholderTextColor={colors.muted}
            autoFocus
            autoCorrect={false}
            style={[styles.input, { marginBottom: 10 }]}
          />
          <ScrollView horizontal showsHorizontalScrollIndicator={false}>
            {(['ALL', ...POSITIONS] as const).map((p) => (
              <Chip key={p} label={p} active={pos === p} onPress={() => setPos(p)} />
            ))}
          </ScrollView>
        </View>
        <FlatList
          data={list}
          keyExtractor={(p) => p.id}
          keyboardShouldPersistTaps="handled"
          contentContainerStyle={{ paddingBottom: insets.bottom + 20 }}
          renderItem={({ item }) => (
            <Pressable
              onPress={() => {
                setQuery('');
                onPick(item);
              }}
              accessibilityRole="button"
              style={({ pressed }) => [styles.row, { paddingHorizontal: 16, paddingVertical: 10, borderBottomWidth: 1, borderBottomColor: colors.border, backgroundColor: pressed ? colors.cardAlt : colors.bg }]}
            >
              <Headshot player={item} size={36} />
              <View style={{ flex: 1, marginLeft: 10 }}>
                <Text style={[styles.text, { fontWeight: '600' }]}>{item.name}</Text>
                <Text style={styles.muted}>
                  {item.pos} {item.team ?? 'FA'}
                  {item.injury ? ` · ${item.injury}` : ''}
                </Text>
              </View>
              <Text style={{ fontWeight: '800', color: colors.text }}>{Math.round(values.get(item.id)?.value ?? 0)}</Text>
            </Pressable>
          )}
        />
      </View>
    </Modal>
  );
}
