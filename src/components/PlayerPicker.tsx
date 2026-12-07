import { useMemo, useState } from 'react';
import { FlatList, Modal, Pressable, ScrollView, Text, TextInput, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { FONT } from '@/components/typography';
import { useData } from '@/lib/store';
import { POSITIONS, type Position, type RankedPlayer } from '@/lib/types';
import { Headshot } from './Headshot';
import { Chip, colors, styles } from './ui';

/** Full-screen search for adding a player (trade sides, start/sit comparisons). */
export function PlayerPicker({
  visible, title, exclude, onPick, onClose, sortValue, rightText, positions,
}: {
  visible: boolean;
  title: string;
  exclude: Set<string>;
  onPick: (p: RankedPlayer) => void;
  onClose: () => void;
  /** Higher first. Defaults to draft value. */
  sortValue?: (p: RankedPlayer) => number;
  rightText?: (p: RankedPlayer) => string;
  /** Limit the choice to these positions. */
  positions?: Position[];
}) {
  const { ranked } = useData();
  const insets = useSafeAreaInsets();
  const [query, setQuery] = useState('');
  const [pos, setPos] = useState<Position | 'ALL'>('ALL');
  const list = useMemo(() => {
    const q = query.trim().toLowerCase();
    return ranked
      .filter((p) => !exclude.has(p.id) && (!positions || positions.includes(p.pos)))
      .filter((p) => (pos === 'ALL' || p.pos === pos) && (!q || p.name.toLowerCase().includes(q) || p.team?.toLowerCase() === q))
      .sort((a, b) => (sortValue ? sortValue(b) - sortValue(a) : b.vor - a.vor))
      .slice(0, 150);
  }, [ranked, query, pos, exclude, sortValue, positions]);

  return (
    <Modal visible={visible} animationType="slide" presentationStyle="pageSheet" onRequestClose={onClose}>
      <View style={{ flex: 1, backgroundColor: colors.bg, paddingTop: 16 }}>
        <View style={[styles.row, { justifyContent: 'space-between', paddingHorizontal: 16 }]}>
          <Text style={[styles.h2, { marginBottom: 0 }]}>{title}</Text>
          <Pressable onPress={onClose} accessibilityRole="button" hitSlop={10}>
            <Text style={{ fontFamily: FONT, color: colors.accent, fontWeight: '700', fontSize: 16 }}>Done</Text>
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
            {(['ALL', ...(positions ?? POSITIONS)] as const).map((p) => (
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
                <Text style={[styles.text, { fontFamily: FONT, fontWeight: '600' }]}>{item.name}</Text>
                <Text style={styles.muted}>
                  {item.pos} {item.team ?? 'FA'}
                  {item.injury ? ` · ${item.injury}` : ''}
                </Text>
              </View>
              {rightText && <Text style={{ fontFamily: FONT, fontWeight: '800', color: colors.text }}>{rightText(item)}</Text>}
            </Pressable>
          )}
        />
      </View>
    </Modal>
  );
}
