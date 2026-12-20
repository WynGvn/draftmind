import Ionicons from '@expo/vector-icons/Ionicons';
import { router } from 'expo-router';
import { Pressable, Text, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { FONT } from '@/components/typography';
import { SportIcon } from '@/components/sport/common';
import { colors, radius, Rule, styles } from '@/components/ui';
import { SPORTS, type SportId } from '@/lib/sports';
import { FieldMark } from '@/components/FieldMark';

/**
 * The top of Home for every sport: the app name, one sport switch, one line of
 * context and the search bar. League settings live in My Team.
 */
export function AppHeader({ sport, subtitle, onSearch, bg }: { sport: SportId; subtitle?: string; onSearch: () => void; bg: string }) {
  const insets = useSafeAreaInsets();
  const s = SPORTS[sport];
  return (
    <View style={{ backgroundColor: bg, paddingTop: insets.top + 12, paddingHorizontal: 16, paddingBottom: 52, overflow: 'hidden' }}>
      {[0, 1, 2, 3, 4, 5].map((i) => (
        <View key={i} style={{ position: 'absolute', top: 0, bottom: 0, left: 24 + i * 72, width: 1, backgroundColor: 'rgba(255,255,255,0.07)' }} />
      ))}
      <View style={[styles.row, { justifyContent: 'space-between' }]}>
        <View style={styles.row}>
          <FieldMark size={25} style={{ marginRight: 9 }} />
          <Text style={{ fontFamily: FONT, color: '#FFFFFF', fontSize: 22, fontWeight: '800', letterSpacing: -0.5 }}>Fantasy Scout</Text>
        </View>
        <Pressable
          onPress={() => router.push('/start')}
          accessibilityRole="button"
          accessibilityLabel={`${s.name}. Switch sport`}
          hitSlop={8}
          style={{ flexDirection: 'row', alignItems: 'center', backgroundColor: 'rgba(255,255,255,0.16)', borderRadius: 999, paddingHorizontal: 10, paddingVertical: 6 }}
        >
          <SportIcon sport={s} size={16} color={colors.gold} />
          <Text style={{ fontFamily: FONT, color: '#FFFFFF', fontWeight: '800', marginHorizontal: 5 }}>{s.short}</Text>
          <Ionicons name="chevron-down" size={14} color="#FFFFFF" />
        </Pressable>
      </View>
      {/* The ledger rule: the one structural motif the whole app shares. */}
      <Rule lead={colors.gold} tone="dark" style={{ marginTop: 10, marginBottom: 2 }} />
      {!!subtitle && (
        <Text style={{ fontFamily: FONT, color: 'rgba(255,255,255,0.75)', marginTop: 4, fontSize: 13 }} numberOfLines={1}>
          {subtitle}
        </Text>
      )}
      <Pressable
        onPress={onSearch}
        accessibilityRole="search"
        /*
          A white field on a navy header was the one place the chrome shouted. Search is
          a thing you reach for, not a thing that should reach for you, so it sits in
          the header as a slightly lighter well rather than a white slab.
        */
        style={({ pressed }) => ({
          marginTop: 12,
          backgroundColor: pressed ? 'rgba(255,255,255,0.16)' : 'rgba(255,255,255,0.10)',
          borderWidth: 1,
          borderColor: 'rgba(255,255,255,0.10)',
          borderRadius: radius.md,
          paddingHorizontal: 14,
          paddingVertical: 12,
          flexDirection: 'row',
          alignItems: 'center',
        })}
      >
        <Ionicons name="search" size={18} color={colors.brandText} />
        <Text style={{ fontFamily: FONT, color: colors.brandText, fontSize: 15, marginLeft: 8, fontWeight: '500' }}>Find a player, stats or news</Text>
      </Pressable>
    </View>
  );
}
