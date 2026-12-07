import { useState } from 'react';
import { Image, Text, View } from 'react-native';
import { FONT } from '@/components/typography';
import { useDataSafe } from '@/lib/store';
import type { Player } from '@/lib/types';
import { usePosColor } from './ui';

/**
 * Player photo, with initials as a fallback. NFL photos come from Sleeper's image CDN
 * (team logos for defenses); every other league carries the photo URL its data source
 * published on the player itself.
 */
export function Headshot({ player, size = 56 }: { player: Player; size?: number }) {
  const [failed, setFailed] = useState(false);
  const league = useDataSafe()?.league;
  const color = usePosColor()(player.pos);
  const uri =
    league && league.id !== 'nfl'
      ? player.photo ?? null
      : player.pos === 'DEF'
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
        backgroundColor: color + '1A',
        borderWidth: 1.5,
        borderColor: color + '80',
        alignItems: 'center',
        justifyContent: 'center',
      }}
    >
      {failed || !uri ? (
        <Text style={{ fontFamily: FONT, color: color, fontWeight: '800', fontSize: size * 0.34, letterSpacing: -0.4 }}>{initials}</Text>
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
