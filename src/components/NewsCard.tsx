import { router } from 'expo-router';
import * as WebBrowser from 'expo-web-browser';
import { Pressable, Text, View } from 'react-native';
import { FONT } from '@/components/typography';
import { timeAgo, type NewsItem } from '@/lib/newsParse';
import type { Player } from '@/lib/types';
import { colors, radius, space, styles } from './ui';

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
      <Text style={{ fontFamily: FONT, color: colors.accent, fontSize: 11, fontWeight: '800', letterSpacing: 0.1, marginBottom: 4 }}>
        {item.sourceName}
        <Text style={{ fontFamily: FONT, color: colors.muted, fontWeight: '600', letterSpacing: 0 }}>{item.publishedAt ? `  ·  ${timeAgo(item.publishedAt)}` : ''}</Text>
      </Text>
      <Text style={[styles.strong, { marginBottom: 3, lineHeight: 20 }]}>{item.title}</Text>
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
              hitSlop={6}
              style={({ pressed }) => ({
                backgroundColor: pressed ? colors.accentWash : colors.cardAlt,
                borderRadius: radius.pill, paddingHorizontal: 9, paddingVertical: 4, marginRight: space.xs, marginTop: space.xxs,
              })}
            >
              <Text style={{ fontFamily: FONT, color: colors.textSoft, fontSize: 12, fontWeight: '600' }}>
                {players![id].pos} {players![id].name}
              </Text>
            </Pressable>
          ))}
        </View>
      )}
    </Pressable>
  );
}
