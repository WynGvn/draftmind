import { Stack } from 'expo-router';
import { useMemo } from 'react';
import { FlatList, Linking, Pressable, Text, View } from 'react-native';
import { FONT } from '@/components/typography';
import { colors, Screen, styles } from '@/components/ui';
import { usePhotoCredits } from '@/lib/multi/credits';
import { useSportData } from '@/lib/multi/useSportData';
import { useSport } from '@/lib/sportContext';
import { SPORTS } from '@/lib/sports';

/**
 * Every photographer whose work is on screen in this sport, and under what licence.
 *
 * CC-BY and CC-BY-SA give the photograph away on one condition: say who took it. A
 * credit on each player's page satisfies that, and this page is the plain list, which
 * is what somebody checking the licence — or looking for their own photograph — wants.
 */
export default function CreditsScreen() {
  const { sport } = useSport();
  const credits = usePhotoCredits(sport);
  const { data } = useSportData(sport && sport !== 'nfl' ? sport : null);

  const rows = useMemo(() => {
    const byUrl = new Map((data?.players ?? []).filter((p) => p.photo).map((p) => [p.photo as string, p.name]));
    return Object.entries(credits)
      .map(([url, c]) => ({ url, player: byUrl.get(url) ?? null, ...c }))
      .sort((a, b) => (a.player ?? '').localeCompare(b.player ?? ''));
  }, [credits, data]);

  const name = sport ? SPORTS[sport].name : '';

  return (
    <Screen>
      <Stack.Screen options={{ title: 'Photo credits' }} />
      <FlatList
        data={rows}
        keyExtractor={(r) => r.url}
        contentContainerStyle={{ padding: 14, paddingBottom: 40 }}
        ListHeaderComponent={
          <Text style={[styles.text, { marginBottom: 12, lineHeight: 20 }]}>
            {rows.length > 0
              ? `${name} player photographs come from Wikimedia Commons. Each is used under the licence its photographer chose, and each is listed here with that photographer's name. Tap one to open the original.`
              : `No photo credits to show for ${name} yet.`}
          </Text>
        }
        renderItem={({ item }) => (
          <Pressable
            onPress={() => Linking.openURL(item.page)}
            accessibilityRole="link"
            accessibilityLabel={`${item.player ?? 'Photo'}, by ${item.artist}, ${item.licence}. Opens the file on Wikimedia Commons.`}
            style={{ paddingVertical: 10, borderBottomWidth: 1, borderBottomColor: colors.border }}
          >
            {item.player && (
              <Text style={{ fontFamily: FONT, color: colors.text, fontWeight: '700' }}>{item.player}</Text>
            )}
            <Text style={styles.muted}>{item.artist}</Text>
            <Text style={[styles.muted, { fontSize: 11 }]}>{item.licence}</Text>
          </Pressable>
        )}
        ListEmptyComponent={<View />}
      />
    </Screen>
  );
}
