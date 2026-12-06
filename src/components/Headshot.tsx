import { useState } from 'react';
import { Image, Text, View } from 'react-native';
import type { Player } from '@/lib/types';
import { colors, posColors } from './ui';

/** Player photo (team logo for defenses) from Sleeper's image CDN, with initials as a fallback. */
export function Headshot({ player, size = 56 }: { player: Player; size?: number }) {
  const [failed, setFailed] = useState(false);
  const uri =
    player.pos === 'DEF'
      ? `https://sleepercdn.com/images/team_logos/nfl/${player.id.toLowerCase()}.png`
      : `https://sleepercdn.com/content/nfl/players/thumb/${player.id}.jpg`;
  const initials = player.name
    .split(' ')
    .map((w) => w[0])
    .join('')
    .slice(0, 2)
    .toUpperCase();
  return (
    <View
      style={{
        width: size,
        height: size,
        borderRadius: size * 0.22,
        overflow: 'hidden',
        backgroundColor: posColors[player.pos] + '33',
        borderWidth: 2,
        borderColor: posColors[player.pos],
        alignItems: 'center',
        justifyContent: 'center',
      }}
    >
      {failed ? (
        <Text style={{ color: colors.card, fontWeight: '800', fontSize: size * 0.34 }}>{initials}</Text>
      ) : (
        <Image
          source={{ uri }}
          onError={() => setFailed(true)}
          style={{ width: size, height: size }}
          resizeMode="cover"
          accessibilityLabel={player.name}
        />
      )}
    </View>
  );
}
