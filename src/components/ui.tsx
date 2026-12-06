import type { ReactNode } from 'react';
import { ActivityIndicator, Pressable, StyleSheet, Text, View, type StyleProp, type ViewStyle } from 'react-native';
import type { Position } from '@/lib/types';

export const colors = {
  bg: '#F1F4F9',
  card: '#FFFFFF',
  cardAlt: '#EAF0FA',
  border: '#E1E6F0',
  text: '#121826',
  muted: '#667085',
  /** Bright blue: buttons, active tabs, highlights. */
  accent: '#1E5BD6',
  accentDim: '#DCE6FA',
  /** Dark navy: headers and the start screen. */
  brand: '#0B1F3A',
  brandLine: 'rgba(255,255,255,0.10)',
  gold: '#E8B931',
  /** Dark featured cards on Home. */
  ink: '#151B2C',
  good: '#16A36A',
  warn: '#D98B0B',
  danger: '#DC3B30',
  info: '#1F6FD1',
};

export const posColors: Record<Position, string> = {
  QB: '#D9443A',
  RB: '#16A36A',
  WR: '#1F6FD1',
  TE: '#D98B0B',
  K: '#8B5CD6',
  DEF: '#5B667A',
};

export function Screen({ children, style }: { children: ReactNode; style?: StyleProp<ViewStyle> }) {
  return <View style={[styles.screen, style]}>{children}</View>;
}

export function Card({ children, style }: { children: ReactNode; style?: StyleProp<ViewStyle> }) {
  return <View style={[styles.card, style]}>{children}</View>;
}

export function H2({ children }: { children: ReactNode }) {
  return <Text style={styles.h2}>{children}</Text>;
}

export function Muted({ children, style }: { children: ReactNode; style?: StyleProp<ViewStyle> }) {
  return (
    <View style={style}>
      <Text style={styles.muted}>{children}</Text>
    </View>
  );
}

export function PosBadge({ pos }: { pos: Position }) {
  return (
    <View style={[styles.badge, { backgroundColor: posColors[pos] + '33', borderColor: posColors[pos] }]}>
      <Text style={[styles.badgeText, { color: posColors[pos] }]}>{pos}</Text>
    </View>
  );
}

export function InjuryTag({ status }: { status: string | null }) {
  if (!status) return null;
  const color = /out|ir|pup|sus/i.test(status) ? colors.danger : colors.warn;
  return <Text style={[styles.injury, { color, borderColor: color }]}>{status}</Text>;
}

export function Chip({ label, active, onPress }: { label: string; active?: boolean; onPress: () => void }) {
  return (
    <Pressable
      onPress={onPress}
      accessibilityRole="button"
      accessibilityState={{ selected: !!active }}
      style={[styles.chip, active && styles.chipActive]}
    >
      <Text style={[styles.chipText, active && styles.chipTextActive]}>{label}</Text>
    </Pressable>
  );
}

export function Button({
  label, onPress, kind = 'primary', disabled, loading,
}: { label: string; onPress: () => void; kind?: 'primary' | 'secondary'; disabled?: boolean; loading?: boolean }) {
  const primary = kind === 'primary';
  return (
    <Pressable
      onPress={onPress}
      disabled={disabled || loading}
      accessibilityRole="button"
      style={({ pressed }) => [
        styles.button,
        primary ? styles.buttonPrimary : styles.buttonSecondary,
        (disabled || loading) && { opacity: 0.5 },
        pressed && { opacity: 0.8 },
      ]}
    >
      {loading ? (
        <ActivityIndicator color={primary ? '#FFFFFF' : colors.text} />
      ) : (
        <Text style={[styles.buttonText, { color: primary ? '#FFFFFF' : colors.text }]}>{label}</Text>
      )}
    </Pressable>
  );
}

export function LoadingState({ message }: { message: string }) {
  return (
    <View style={styles.center}>
      <ActivityIndicator color={colors.accent} size="large" />
      <Text style={[styles.muted, { marginTop: 12 }]}>{message}</Text>
    </View>
  );
}

export function ErrorState({ message, onRetry }: { message: string; onRetry: () => void }) {
  return (
    <View style={styles.center}>
      <Text style={[styles.h2, { textAlign: 'center' }]}>Couldn't load data</Text>
      <Text style={[styles.muted, { textAlign: 'center', marginVertical: 12 }]}>{message}</Text>
      <Button label="Try again" onPress={onRetry} />
    </View>
  );
}

export const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: colors.bg },
  card: {
    backgroundColor: colors.card,
    borderRadius: 14,
    borderWidth: 1,
    borderColor: colors.border,
    padding: 14,
    marginBottom: 12,
  },
  h2: { color: colors.text, fontSize: 18, fontWeight: '700', marginBottom: 6 },
  text: { color: colors.text, fontSize: 15 },
  muted: { color: colors.muted, fontSize: 13, lineHeight: 18 },
  badge: { borderWidth: 1, borderRadius: 6, paddingHorizontal: 6, paddingVertical: 2, minWidth: 38, alignItems: 'center' },
  badgeText: { fontSize: 11, fontWeight: '800' },
  injury: { fontSize: 11, fontWeight: '700', borderWidth: 1, borderRadius: 5, paddingHorizontal: 5, marginLeft: 6 },
  chip: {
    paddingHorizontal: 14,
    paddingVertical: 7,
    borderRadius: 999,
    borderWidth: 1,
    borderColor: colors.border,
    backgroundColor: colors.card,
    marginRight: 8,
    marginBottom: 8,
  },
  chipActive: { backgroundColor: colors.accent, borderColor: colors.accent },
  chipText: { color: colors.text, fontWeight: '600', fontSize: 13 },
  chipTextActive: { color: '#FFFFFF' },
  button: { borderRadius: 12, paddingVertical: 13, paddingHorizontal: 18, alignItems: 'center', justifyContent: 'center' },
  buttonPrimary: { backgroundColor: colors.accent },
  buttonSecondary: { backgroundColor: colors.cardAlt, borderWidth: 1, borderColor: colors.border },
  buttonText: { fontWeight: '700', fontSize: 15 },
  center: { flex: 1, alignItems: 'center', justifyContent: 'center', padding: 24, backgroundColor: colors.bg },
  input: {
    backgroundColor: colors.card,
    borderWidth: 1,
    borderColor: colors.border,
    borderRadius: 12,
    color: colors.text,
    paddingHorizontal: 14,
    paddingVertical: 11,
    fontSize: 15,
  },
  row: { flexDirection: 'row', alignItems: 'center' },
});
