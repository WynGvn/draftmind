import Ionicons from '@expo/vector-icons/Ionicons';
import { router, useLocalSearchParams } from 'expo-router';
import { useEffect, useState } from 'react';
import { Pressable, Text, View } from 'react-native';
import { Segmented } from '@/components/Segmented';
import { FONT } from '@/components/typography';
import { colors, iconTile, radius, Screen } from '@/components/ui';
import { NewsView } from '@/components/views/NewsView';
import { StartSitView } from '@/components/views/StartSitView';
import { SportInjuries, SportStartSit, SportWaivers } from '@/components/sport/SportWeek';
import { useSport } from '@/lib/sportContext';

type View_ = 'startsit' | 'waivers' | 'injuries';

/** This Week: everything for setting a lineup and working the waiver wire. */
export default function WeekTab() {
  const params = useLocalSearchParams<{ view?: string; t?: string }>();
  const [view, setView] = useState<View_>('startsit');
  const { sport } = useSport();
  const nfl = !sport || sport === 'nfl';
  useEffect(() => {
    if (params.view === 'startsit' || params.view === 'waivers' || params.view === 'injuries') setView(params.view);
  }, [params.view, params.t]);

  return (
    <Screen>
      <Segmented
        value={view}
        onChange={setView}
        options={[
          { value: 'startsit', label: 'Start / Sit' },
          { value: 'waivers', label: 'Waivers' },
          { value: 'injuries', label: 'Injuries' },
        ]}
      />
      <View style={{ flex: 1 }}>
        {view === 'startsit' && (nfl ? <StartSitView /> : <SportStartSit key={sport} />)}
        {view === 'waivers' && nfl && (
          /*
            The tailored version lived only on the home screen, where it replaced the
            tile that used to lead here — so anyone who came the usual way found the
            old generic lists and no sign of it. It belongs at the top of the screen
            people open when they want a pickup.
          */
          <Pressable
            onPress={() => router.push('/pickups')}
            accessibilityRole="link"
            style={{
              marginHorizontal: 14,
              marginTop: 12,
              padding: 13,
              borderRadius: radius.lg,
              backgroundColor: colors.accentWash,
              borderWidth: 1,
              borderColor: colors.accentDim,
              flexDirection: 'row',
              alignItems: 'center',
              gap: 11,
            }}
          >
            <View style={iconTile(colors.accent, 38)}>
              <Ionicons name="sparkles" size={19} color={colors.accent} />
            </View>
            <View style={{ flex: 1 }}>
              <Text style={{ fontFamily: FONT, color: colors.text, fontWeight: '800', fontSize: 15 }}>
                Pickups for your team
              </Text>
              <Text style={{ fontFamily: FONT, color: colors.muted, fontSize: 12, marginTop: 2 }}>
                Measured against your own weakest starter
              </Text>
            </View>
            <Ionicons name="chevron-forward" size={18} color={colors.muted} />
          </Pressable>
        )}
        {view === 'waivers' && (nfl ? <NewsView key="waivers" tabs={['opportunity', 'adds', 'drops']} /> : <SportWaivers key={sport} />)}
        {view === 'injuries' && (nfl ? <NewsView key="injuries" tabs={['injuries']} /> : <SportInjuries key={sport} />)}
      </View>
    </Screen>
  );
}
