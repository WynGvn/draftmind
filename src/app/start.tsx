import Ionicons from '@expo/vector-icons/Ionicons';
import { router, Stack } from 'expo-router';
import { useMemo, useState } from 'react';
import { Pressable, ScrollView, Text, TextInput, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { FONT } from '@/components/typography';
import { colors, radius, Rule, space, styles } from '@/components/ui';
import { useData } from '@/lib/store';
import { leaguesBySport, profileFor, SPORTS, type LeagueDef } from '@/lib/sports';

type IconName = React.ComponentProps<typeof Ionicons>['name'];

/**
 * The starting screen: every fantasy league the app covers, grouped by sport. Whichever
 * one you pick is the league the whole app then works in — players, stats, news,
 * projections, mock drafts and trades all follow the choice.
 *
 * Drawn as an index of five boards rather than twenty-one loose cards, so the sport is the
 * unit you scan and the leagues under it read as a ranked sheet. The sport's own colour
 * appears on its plate and in the rule beneath it, and nowhere else.
 */
export default function StartScreen() {
  const insets = useSafeAreaInsets();
  const { league: current, chosen, setLeague } = useData();
  const [query, setQuery] = useState('');

  const q = query.trim().toLowerCase();
  const sections = useMemo(
    () =>
      SPORTS.map((sport) => ({
        sport,
        leagues: leaguesBySport(sport.id).filter(
          (l) => !q || l.name.toLowerCase().includes(q) || l.fullName.toLowerCase().includes(q) || l.region.toLowerCase().includes(q) || sport.name.toLowerCase().includes(q),
        ),
      })).filter((s) => s.leagues.length > 0),
    [q],
  );

  const choose = (l: LeagueDef) => {
    setLeague(l.id);
    router.replace('/');
  };

  return (
    <View style={{ flex: 1, backgroundColor: colors.bg }}>
      <Stack.Screen options={{ headerShown: false }} />
      <ScrollView contentContainerStyle={{ paddingBottom: space.huge }} keyboardShouldPersistTaps="handled">
        {/* The board: ink chrome, identical whichever sport you end up in. */}
        <View style={{ backgroundColor: colors.brand, paddingTop: insets.top + space.xl, paddingHorizontal: space.lg, paddingBottom: space.xl }}>
          <View style={styles.row}>
            <Ionicons name="search-circle" size={27} color={colors.gold} />
            <Text style={[styles.display, { color: '#FFFFFF', marginLeft: space.sm }]}>Fantasy Scout</Text>
          </View>
          <Rule tone="dark" lead={colors.gold} style={{ marginTop: 13 }} />
          <Text style={{ fontFamily: FONT, color: colors.brandText, fontSize: 15, lineHeight: 22, marginTop: 13 }}>
            Pick your fantasy. Stats, player news, projections and mock drafts all follow the league you choose.
          </Text>
          {chosen && (
            <Pressable
              onPress={() => router.replace('/')}
              accessibilityRole="button"
              hitSlop={10}
              style={({ pressed }) => ({ marginTop: 14, alignSelf: 'flex-start', opacity: pressed ? 0.6 : 1 })}
            >
              <Text style={{ fontFamily: FONT, color: colors.gold, fontWeight: '700', fontSize: 15, letterSpacing: -0.2 }}>
                ← Keep {current.name}
              </Text>
            </Pressable>
          )}
          {/* Paper on the board. */}
          <View style={{ marginTop: 18, flexDirection: 'row', alignItems: 'center', backgroundColor: colors.card, borderRadius: radius.md, paddingLeft: 13 }}>
            <Ionicons name="search" size={18} color={colors.muted} />
            <TextInput
              value={query}
              onChangeText={setQuery}
              placeholder="Search a league or country"
              placeholderTextColor={colors.muted}
              style={[styles.input, { flex: 1, borderWidth: 0, borderRadius: radius.md, backgroundColor: 'transparent', paddingLeft: space.sm }]}
              autoCorrect={false}
              clearButtonMode="while-editing"
            />
          </View>
        </View>

        {sections.map(({ sport, leagues }) => (
          <View key={sport.id} style={{ marginTop: 22 }}>
            <View style={[styles.row, { paddingHorizontal: space.lg }]}>
              <View
                style={{
                  width: 26, height: 26, borderRadius: radius.sm, backgroundColor: sport.color,
                  alignItems: 'center', justifyContent: 'center',
                }}
              >
                <Ionicons name={sport.icon as IconName} size={15} color="#FFFFFF" />
              </View>
              <Text style={[styles.h2, { marginBottom: 0, marginLeft: space.sm, flex: 1 }]}>{sport.name}</Text>
              <Text style={[styles.micro, { fontVariant: ['tabular-nums'] }]}>
                {leagues.length} league{leagues.length === 1 ? '' : 's'}
              </Text>
            </View>
            <Rule lead={sport.color} style={{ marginTop: 9, marginHorizontal: space.lg, width: 'auto' }} />
            <View style={[styles.board, { marginHorizontal: space.lg, marginTop: 10 }]}>
              {leagues.map((l, i) => (
                <LeagueRow key={l.id} league={l} active={chosen && l.id === current.id} first={i === 0} onPress={() => choose(l)} />
              ))}
            </View>
          </View>
        ))}

        {sections.length === 0 && (
          <Text style={[styles.muted, { padding: space.xxl, textAlign: 'center' }]}>No league matches “{query}”.</Text>
        )}

        <Text style={[styles.muted, { textAlign: 'center', paddingHorizontal: space.xxl, marginTop: 22 }]}>
          You can switch leagues any time from the header on Home.
        </Text>
      </ScrollView>
    </View>
  );
}

/** One league on its sport's board. The league in use keeps an accent spine, not a thicker border, so nothing shifts. */
function LeagueRow({ league, active, first, onPress }: { league: LeagueDef; active: boolean; first: boolean; onPress: () => void }) {
  const scoring = profileFor(league, null);
  const starters = Object.entries(league.slots).filter(([slot]) => slot !== 'BN');
  return (
    <Pressable
      onPress={onPress}
      accessibilityRole="button"
      accessibilityState={{ selected: active }}
      accessibilityLabel={`${league.fullName}. ${league.region}. ${scoring.label}`}
      style={({ pressed }) => ({
        flexDirection: 'row',
        alignItems: 'center',
        paddingVertical: 12,
        paddingLeft: 14,
        paddingRight: space.md,
        borderTopWidth: first ? 0 : 1,
        borderTopColor: colors.border,
        backgroundColor: active ? colors.accentWash : pressed ? colors.cardAlt : colors.card,
      })}
    >
      {active && <View style={{ position: 'absolute', left: 0, top: 0, bottom: 0, width: 3, backgroundColor: colors.accent }} />}
      <View style={{ flex: 1 }}>
        <View style={styles.row}>
          <Text style={{ fontFamily: FONT, color: colors.text, fontSize: 16, fontWeight: '800', letterSpacing: -0.3, flexShrink: 1 }} numberOfLines={1}>
            {league.name}
          </Text>
          {active && (
            <View style={{ backgroundColor: colors.accent, borderRadius: radius.xs, paddingHorizontal: 5, paddingVertical: 2, marginLeft: space.sm }}>
              <Text style={{ fontFamily: FONT, color: '#FFFFFF', fontSize: 10, fontWeight: '800', letterSpacing: 0.3 }}>IN USE</Text>
            </View>
          )}
        </View>
        <Text style={{ fontFamily: FONT, color: colors.textSoft, fontSize: 13, fontWeight: '600', marginTop: 2 }} numberOfLines={1}>
          {league.region} · {league.seasonGames} games
        </Text>
        <Text style={[styles.muted, { fontFamily: FONT, fontSize: 12, lineHeight: 17, marginTop: 3 }]} numberOfLines={1}>
          {starters.reduce((t, [, n]) => t + (n ?? 0), 0)}-player lineup: {league.positions.join(' · ')}
        </Text>
        <Text style={[styles.muted, { fontFamily: FONT, fontSize: 12, lineHeight: 17 }]} numberOfLines={2}>
          {scoring.note}
        </Text>
      </View>
      <Ionicons name="chevron-forward" size={18} color={colors.borderStrong} style={{ marginLeft: space.sm }} />
    </Pressable>
  );
}
