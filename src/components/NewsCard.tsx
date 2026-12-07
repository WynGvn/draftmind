import { router } from 'expo-router';
import * as WebBrowser from 'expo-web-browser';
import { Pressable, Text, View } from 'react-native';
import { FONT } from '@/components/typography';
import { timeAgo, type NewsItem } from '@/lib/newsParse';
import type { Player } from '@/lib/types';
import { colors, styles } from './ui';

/** Opens an article on the publisher's own site, inside the app. */
export function openArticle(url: string) {
  WebBrowser.openBrowserAsync(url).catch(() => {});
}

export function NewsCard({
  item, players, hidePlayerId,
}: {
  item: NewsItem;
  /** Pass players to show tappable tags for the players the article mentions. */
  players?: Record<string, Player>;
  hidePlayerId?: string;
}) {
  const tags = players ? item.playerIds.filter((id) => id !== hidePlayerId && players[id]).slice(0, 4) : [];
  return (
    <Pressable
      onPress={() => openArticle(item.url)}
      accessibilityRole="link"
      accessibilityHint={`Opens the article on ${item.sourceName}`}
      style={({ pressed }) => ({
        paddingVertical: 12,
        paddingHorizontal: 14,
        borderBottomWidth: 1,
        borderBottomColor: colors.border,
        backgroundColor: pressed ? colors.cardAlt : 'transparent',
      })}
    >
      <Text style={{ fontFamily: FONT, color: colors.accent, fontSize: 12, fontWeight: '700', marginBottom: 3 }}>
        {item.sourceName}
        <Text style={{ fontFamily: FONT, color: colors.muted, fontWeight: '400' }}>{item.publishedAt ? `  ·  ${timeAgo(item.publishedAt)}` : ''}</Text>
      </Text>
      <Text style={[styles.text, { fontFamily: FONT, fontWeight: '700', marginBottom: 3 }]}>{item.title}</Text>
      {!!item.summary && (
        <Text style={styles.muted} numberOfLines={3}>
          {item.summary}
        </Text>
      )}
      {tags.length > 0 && (
        <View style={[styles.row, { flexWrap: 'wrap', marginTop: 6 }]}>
          {tags.map((id) => (
            <Pressable
              key={id}
              onPress={() => router.push({ pathname: '/player/[id]', params: { id } })}
              accessibilityRole="button"
              style={{ borderWidth: 1, borderColor: colors.border, borderRadius: 999, paddingHorizontal: 8, paddingVertical: 3, marginRight: 6, marginTop: 4 }}
            >
              <Text style={{ fontFamily: FONT, color: colors.text, fontSize: 12 }}>
                {players![id].pos} {players![id].name}
              </Text>
            </Pressable>
          ))}
        </View>
      )}
    </Pressable>
  );
}
