import MaterialCommunityIcons from '@expo/vector-icons/MaterialCommunityIcons';
import { router, Stack } from 'expo-router';
import { Pressable, ScrollView, Text, useWindowDimensions, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { FONT } from '@/components/typography';
import { SportIcon } from '@/components/sport/common';
import { colors } from '@/components/ui';
import { useSport } from '@/lib/sportContext';
import { SPORT_GROUPS, SPORTS, type SportId } from '@/lib/sports';

const BLURB: Record<string, string> = {
  Football: 'Projections, matchups, start/sit, waivers, trades, report cards and mock drafts.',
  Basketball: 'Points-league projections, games this week, hot pickups and mock drafts.',
  Hockey: 'Skaters and goalies, games this week, injuries and mock drafts.',
  Baseball: 'Hitters and pitchers, season projections and mock drafts.',
  Soccer: 'Goals, assists, clean sheets and fixtures for the top leagues.',
};

/** The starting screen: pick a sport. Everything in the app follows that choice. */
export default function StartScreen() {
  const insets = useSafeAreaInsets();
  const { width } = useWindowDimensions();
  const { sport, setSport } = useSport();
  const cols = width >= 700 ? 3 : 2;
  const tile = (Math.min(width, 900) - 28 - (cols - 1) * 10) / cols;

  const choose = (id: SportId) => {
    setSport(id);
    if (router.canGoBack()) router.back();
    else router.replace('/');
  };

  return (
    <View style={{ flex: 1, backgroundColor: colors.bg }}>
      <Stack.Screen options={{ headerShown: false }} />
      <ScrollView contentContainerStyle={{ paddingBottom: insets.bottom + 30 }}>
        <View style={{ backgroundColor: colors.brand, paddingTop: insets.top + 22, paddingBottom: 26, paddingHorizontal: 18, overflow: 'hidden' }}>
          {[0, 1, 2, 3, 4, 5].map((i) => (
            <View key={i} style={{ position: 'absolute', top: 0, bottom: 0, left: 30 + i * 70, width: 1, backgroundColor: colors.brandLine }} />
          ))}
          <View style={{ flexDirection: 'row', alignItems: 'center' }}>
            <MaterialCommunityIcons name="binoculars" size={30} color={colors.gold} />
            <Text style={{ fontFamily: FONT, color: '#FFFFFF', fontSize: 30, fontWeight: '900', marginLeft: 10, letterSpacing: -0.5 }}>Fantasy Scout</Text>
          </View>
          <Text style={{ fontFamily: FONT, color: 'rgba(255,255,255,0.85)', fontSize: 16, marginTop: 8, lineHeight: 22 }}>
            Pick your sport. Stats, news, projections, start/sit, trades, report cards and mock drafts follow your choice.
          </Text>
          {sport && (
            <Text style={{ fontFamily: FONT, color: colors.gold, fontWeight: '700', marginTop: 10 }}>Now: {SPORTS[sport].name}. You can switch any time from Home.</Text>
          )}
        </View>

        <View style={{ paddingHorizontal: 14, paddingTop: 14, maxWidth: 900, width: '100%', alignSelf: 'center' }}>
          {SPORT_GROUPS.map((g) => (
            <View key={g.group} style={{ marginBottom: 14 }}>
              <Text style={{ fontFamily: FONT, fontSize: 20, fontWeight: '800', color: colors.text }}>{g.group}</Text>
              <Text style={{ fontFamily: FONT, color: colors.muted, marginBottom: 8, marginTop: 2 }}>{BLURB[g.group]}</Text>
              <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 10 }}>
                {g.sports.map((id) => {
                  const s = SPORTS[id];
                  const active = sport === id;
                  return (
                    <Pressable
                      key={id}
                      onPress={() => choose(id)}
                      accessibilityRole="button"
                      accessibilityLabel={`${s.name} fantasy`}
                      accessibilityState={{ selected: active }}
                      style={({ pressed }) => ({
                        width: tile,
                        minHeight: 62,
                        borderRadius: 16,
                        padding: 10,
                        flexDirection: 'row',
                        alignItems: 'center',
                        backgroundColor: active ? s.color : colors.card,
                        borderWidth: 2,
                        borderColor: active ? s.color : colors.border,
                        opacity: pressed ? 0.75 : 1,
                      })}
                    >
                      <View style={{ width: 40, height: 40, borderRadius: 12, backgroundColor: active ? 'rgba(255,255,255,0.2)' : s.color + '1A', alignItems: 'center', justifyContent: 'center' }}>
                        <SportIcon sport={s} size={24} color={active ? '#FFFFFF' : s.color} />
                      </View>
                      <Text style={{ fontFamily: FONT, fontWeight: '800', fontSize: 16, marginLeft: 10, flexShrink: 1, color: active ? '#FFFFFF' : colors.text }}>{s.name}</Text>
                    </Pressable>
                  );
                })}
              </View>
            </View>
          ))}
        </View>
      </ScrollView>
    </View>
  );
}
