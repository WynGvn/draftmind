import { Stack, router } from 'expo-router';
import { useEffect, useState } from 'react';
import { FlatList, Pressable, Text, View } from 'react-native';
import { FONT } from '@/components/typography';
import { colors, Screen, styles } from '@/components/ui';
import { describe, type Change } from '@/lib/changes';
import { staticJson } from '@/lib/staticData';
import { useData } from '@/lib/store';

const TINT: Record<Change['kind'], string> = {
  'ruled-out': colors.danger,
  returning: colors.accent,
  status: colors.warn,
  rising: colors.accent,
  falling: colors.danger,
};

/**
 * What moved since you last looked.
 *
 * Rebuilt hourly alongside the projections, so a ruling or a real shift in somebody's
 * week shows up here without anyone having to re-read the whole board.
 */
export default function ChangesScreen() {
  const { players } = useData();
  const [changes, setChanges] = useState<Change[] | null>(null);
  const [week, setWeek] = useState<number | null>(null);

  useEffect(() => {
    let live = true;
    staticJson<{ week: number; changes: Change[] }>('changes.json')
      .then((f) => { if (live) { setChanges(f.changes ?? []); setWeek(f.week ?? null); } })
      .catch(() => live && setChanges([]));
    return () => { live = false; };
  }, []);

  return (
    <Screen>
      <Stack.Screen options={{ title: 'What changed' }} />
      <FlatList
        data={changes ?? []}
        keyExtractor={(c) => c.id + c.at}
        contentContainerStyle={{ padding: 14, paddingBottom: 40 }}
        ListHeaderComponent={
          <Text style={[styles.muted, { marginBottom: 12, lineHeight: 20 }]}>
            {changes === null
              ? 'Loading…'
              : changes.length === 0
                ? `Nothing has moved enough to mention${week ? ` in week ${week}` : ''}. Small hourly wobble is left out on purpose.`
                : `Rulings and real moves in week ${week}, newest first. Hourly drift is left out.`}
          </Text>
        }
        renderItem={({ item }) => {
          const p = players[item.id];
          const name = p?.name ?? 'A player';
          return (
            <Pressable
              onPress={() => p && router.push({ pathname: '/player/[id]', params: { id: item.id } })}
              accessibilityRole={p ? 'link' : 'text'}
              style={{
                paddingVertical: 12, paddingHorizontal: 12, marginBottom: 8,
                backgroundColor: colors.card, borderRadius: 12,
                borderWidth: 1, borderColor: colors.border,
                borderLeftWidth: 3, borderLeftColor: TINT[item.kind],
              }}
            >
              <Text style={[styles.text, { lineHeight: 20 }]}>{describe(item, name)}</Text>
              {p && <Text style={[styles.muted, { marginTop: 2 }]}>{p.pos} · {p.team ?? 'Free agent'}</Text>}
            </Pressable>
          );
        }}
        ListEmptyComponent={<View />}
      />
    </Screen>
  );
}
