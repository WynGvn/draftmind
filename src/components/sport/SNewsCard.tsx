import { router } from 'expo-router';
import { Pressable, Text, View } from 'react-native';
import { FONT } from '@/components/typography';
import { openArticle } from '@/components/NewsCard';
import { colors, styles } from '@/components/ui';
import type { SNews, SPlayer } from '@/lib/multi/types';
import { timeAgo } from '@/lib/newsParse';

export function SNewsCard({ item, byId, hidePlayerId }: { item: SNews; byId?: Map<string, SPlayer>; hidePlayerId?: string }) {
  const tags = byId ? item.playerIds.filter((id) => id !== hidePlayerId && byId.has(id)).slice(0, 4) : [];
  return (
    <Pressable
      onPress={() => openArticle(item.url)}
      accessibilityRole="link"
      accessibilityHint={`Opens the article on ${item.source}`}
      style={({ pressed }) => ({ paddingVertical: 12, paddingHorizontal: 14, borderBottomWidth: 1, borderBottomColor: colors.border, backgroundColor: pressed ? colors.cardAlt : 'transparent' })}
    >
      <Text style={{ fontFamily: FONT, color: colors.accent, fontSize: 12, fontWeight: '700', marginBottom: 3 }}>
        {item.source}
        <Text style={{ fontFamily: FONT, color: colors.muted, fontWeight: '400' }}>{item.at ? `  ·  ${timeAgo(item.at)}` : ''}</Text>
      </Text>
      <Text style={[styles.text, { fontFamily: FONT, fontWeight: '700', marginBottom: 3 }]}>{item.title}</Text>
      {!!item.summary && <Text style={styles.muted} numberOfLines={3}>{item.summary}</Text>}
      {tags.length > 0 && (
        <View style={[styles.row, { flexWrap: 'wrap', marginTop: 6 }]}>
          {tags.map((id) => {
            const p = byId!.get(id)!;
            return (
              <Pressable
                key={id}
                onPress={() => router.push({ pathname: '/sp/[id]', params: { id } })}
                accessibilityRole="button"
                style={{ borderWidth: 1, borderColor: colors.border, borderRadius: 999, paddingHorizontal: 8, paddingVertical: 3, marginRight: 6, marginTop: 4 }}
              >
                <Text style={{ fontFamily: FONT, color: colors.text, fontSize: 12 }}>{p.pos} {p.name}</Text>
              </Pressable>
            );
          })}
        </View>
      )}
    </Pressable>
  );
}
