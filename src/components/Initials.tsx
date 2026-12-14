import { Text, View } from 'react-native';
import { FONT } from '@/components/typography';
import { posColors } from '@/components/ui';
import { initialsOf } from '@/lib/initials';

/**
 * A player's initials, for when there is no photograph of him.
 *
 * College football has twelve hundred players and free photographs of a couple of
 * hundred, so most rows have nothing to show. A wall of identical grey silhouettes is
 * worse than no picture at all — it reads as broken, and it makes two players look like
 * the same person. Initials on his position's colour tell you who you are looking at
 * and look like a decision rather than a gap.
 */
export function Initials({ name, pos, size = 56 }: { name: string; pos?: string; size?: number }) {
  const tint = (pos && posColors[pos as keyof typeof posColors]) || '#64748B';
  return (
    <View
      style={{
        width: size,
        height: size,
        alignItems: 'center',
        justifyContent: 'center',
        backgroundColor: `${tint}2E`,
      }}
    >
      <Text
        style={{
          fontFamily: FONT,
          color: tint,
          fontWeight: '800',
          fontSize: Math.max(11, Math.round(size * 0.36)),
          letterSpacing: 0.5,
        }}
      >
        {initialsOf(name)}
      </Text>
    </View>
  );
}
