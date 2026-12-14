import { router } from 'expo-router';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { useEffect, useState } from 'react';
import { Pressable, Text, View } from 'react-native';
import { FONT } from '@/components/typography';
import { colors, radius, styles } from '@/components/ui';
import { isLeagueSet } from '@/lib/leagueSetup';
import { formatLabel } from '@/lib/scoring';
import type { LeagueSettings } from '@/lib/types';

/**
 * Connecting a league is the single thing that makes every other number in the app
 * right, and it was buried three screens deep inside the report card. Most people never
 * found it, so most people were reading rankings scored for a league that is not theirs.
 *
 * So it sits at the top of the home screen until it is done, and then it stops asking
 * and becomes a summary of what the app is using. A prompt that nags after you have
 * answered it is worse than one that was never there.
 */

const PLATFORMS = ['Sleeper', 'ESPN', 'Fantrax'];

export function useConnectedTeam(): boolean {
  const [connected, setConnected] = useState(false);
  useEffect(() => {
    AsyncStorage.getItem('my-team-v1')
      .then((raw) => setConnected(!!raw))
      .catch(() => setConnected(false));
  }, []);
  return connected;
}

export default function LeagueConnect({ settings }: { settings: LeagueSettings }) {
  const connectedTeam = useConnectedTeam();
  const done = isLeagueSet(settings, connectedTeam);

  if (done) {
    return (
      <Pressable
        onPress={() => router.push('/league')}
        accessibilityRole="link"
        style={{
          marginHorizontal: 16,
          marginTop: 12,
          padding: 12,
          borderRadius: radius.md,
          borderWidth: 1,
          borderColor: colors.border,
          backgroundColor: colors.card,
          flexDirection: 'row',
          alignItems: 'center',
          justifyContent: 'space-between',
        }}
      >
        <View style={{ flexShrink: 1 }}>
          <Text style={{ fontFamily: FONT, color: colors.muted, fontSize: 12 }}>Scored for</Text>
          <Text style={{ fontFamily: FONT, color: colors.text, fontWeight: '800', fontSize: 15 }} numberOfLines={1}>
            {settings.leagueId ? settings.name : formatLabel(settings)}
          </Text>
        </View>
        <Text style={{ fontFamily: FONT, color: colors.accent, fontWeight: '700', fontSize: 13 }}>Change</Text>
      </Pressable>
    );
  }

  return (
    <View
      style={{
        marginHorizontal: 16,
        marginTop: 12,
        padding: 16,
        borderRadius: radius.md,
        borderWidth: 1,
        borderColor: colors.accentDim,
        backgroundColor: colors.accentWash,
      }}
    >
      <Text style={{ fontFamily: FONT, color: colors.text, fontWeight: '800', fontSize: 18 }}>
        Connect your league
      </Text>
      <Text style={[styles.muted, { marginTop: 6, lineHeight: 20 }]}>
        Everything here is scored for a 12-team PPR league until you say otherwise. Connect yours and the rankings,
        projections, start/sit calls and mock drafts all switch to your scoring, your lineup and your roster.
      </Text>

      <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 6, marginTop: 10 }}>
        {PLATFORMS.map((p) => (
          <View
            key={p}
            style={{
              paddingHorizontal: 9,
              paddingVertical: 4,
              borderRadius: 999,
              borderWidth: 1,
              borderColor: colors.border,
              backgroundColor: colors.card,
            }}
          >
            <Text style={{ fontFamily: FONT, color: colors.textSoft, fontSize: 12, fontWeight: '700' }}>{p}</Text>
          </View>
        ))}
      </View>

      <View style={{ flexDirection: 'row', gap: 10, marginTop: 14 }}>
        <Pressable
          onPress={() => router.push('/report')}
          accessibilityRole="button"
          style={{
            flex: 1,
            paddingVertical: 11,
            borderRadius: radius.sm,
            backgroundColor: colors.accent,
            alignItems: 'center',
          }}
        >
          <Text style={{ fontFamily: FONT, color: '#07130F', fontWeight: '800', fontSize: 14 }}>Connect</Text>
        </Pressable>
        <Pressable
          onPress={() => router.push('/league')}
          accessibilityRole="button"
          style={{
            flex: 1,
            paddingVertical: 11,
            borderRadius: radius.sm,
            borderWidth: 1,
            borderColor: colors.border,
            alignItems: 'center',
          }}
        >
          <Text style={{ fontFamily: FONT, color: colors.text, fontWeight: '800', fontSize: 14 }}>Enter manually</Text>
        </Pressable>
      </View>

      <Text style={[styles.muted, { marginTop: 9, fontSize: 12, lineHeight: 17 }]}>
        Another platform, or a league that isn't public? Enter your scoring and lineup by hand — it changes
        everything the same way.
      </Text>
    </View>
  );
}
