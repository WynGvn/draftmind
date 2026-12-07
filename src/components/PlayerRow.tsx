import { memo } from 'react';
import { Pressable, Text, View } from 'react-native';
import { FONT } from '@/components/typography';
import type { Player } from '@/lib/types';
import { colors, InjuryTag, Metric, PosBadge, radius, space, styles } from './ui';

interface Props {
  player: Player;
  /** Left-side number, such as a rank or pick. */
  index?: number | string;
  primary?: { label: string; value: string };
  secondary?: { label: string; value: string };
  onPress?: () => void;
  right?: React.ReactNode;
  /** Recent articles mentioning the player. */
  newsCount?: number;
}

/**
 * One line of the board: rank in the gutter, position mark, the name, and the number that
 * decides the call on the right. Deliberately dense — this is the row the app is made of.
 */
export const PlayerRow = memo(function PlayerRow({ player, index, primary, secondary, onPress, right, newsCount }: Props) {
  return (
    <Pressable
      onPress={onPress}
      accessibilityRole={onPress ? 'button' : undefined}
      style={({ pressed }) => [
        {
          flexDirection: 'row',
          alignItems: 'center',
          paddingVertical: 11,
          paddingHorizontal: 14,
          borderBottomWidth: 1,
          borderBottomColor: colors.border,
          backgroundColor: pressed ? colors.cardAlt : colors.bg,
        },
      ]}
    >
      {index !== undefined && (
        <View style={[styles.gutter, { marginVertical: -11, paddingVertical: 11 }]}>
          <Text style={styles.gutterText}>{index}</Text>
        </View>
      )}
      <PosBadge pos={player.pos} />
      <View style={{ flex: 1, marginLeft: 10 }}>
        <View style={styles.row}>
          <Text style={[styles.text, { fontFamily: FONT, fontWeight: '600', letterSpacing: -0.1, flexShrink: 1 }]} numberOfLines={1}>
            {player.name}
          </Text>
          <InjuryTag status={player.injury} />
          {player.update?.playing && (
            <Text
              numberOfLines={1}
              style={{ fontFamily: FONT,
                color: colors.good, backgroundColor: colors.good + '14', borderColor: colors.good + '4D', borderWidth: 1,
                borderRadius: radius.xs, paddingHorizontal: 5, marginLeft: space.xs, fontSize: 11, fontWeight: '800',
                lineHeight: 16, overflow: 'hidden', flexShrink: 0,
              }}
            >
              Playing
            </Text>
          )}
          {!!newsCount && (
            <Text style={{ fontFamily: FONT, color: colors.info, fontSize: 11, fontWeight: '700', marginLeft: space.xs }} accessibilityLabel={`${newsCount} recent articles`}>
              📰 {newsCount}
            </Text>
          )}
        </View>
        <Text style={styles.muted} numberOfLines={1}>
          {player.pos === 'DEF' ? 'Team defense' : `${player.team ?? 'FA'}${player.age ? ` · ${player.age} yrs` : ''}`}
        </Text>
      </View>
      {secondary && <Metric value={secondary.value} unit={secondary.label} size="sm" tone="dim" />}
      {primary && <Metric value={primary.value} unit={primary.label} size="sm" />}
      {right}
    </Pressable>
  );
});
