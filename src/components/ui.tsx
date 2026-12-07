import type { ReactNode } from 'react';
import {
  ActivityIndicator, Pressable, StyleSheet, Text, View,
  type StyleProp, type TextStyle, type ViewStyle,
} from 'react-native';
import { FONT } from './typography';
import type { Position } from '@/lib/types';

/**
 * The design system. See DESIGN.md for the reasoning; the short version:
 *
 * The app is drawn as a scout's board — a ruled sheet with ranks in a left gutter and the
 * number that decides the call in a right-hand metric column. Chrome (headers, buttons,
 * links, tabs) carries no sport or position hue at all, so every saturated colour on screen
 * means something: a position, an injury, a gain, a loss. Position colour is only ever a
 * small mark; sport colour appears in two places in the whole app. That is what keeps
 * twenty-one leagues across five sports looking like one product.
 */
export const colors = {
  bg: '#F2F5F9',
  card: '#FFFFFF',
  cardAlt: '#E9EEF6',
  /** Segmented-control track: a notch darker than cardAlt so the thumb reads. */
  track: '#DFE6F0',
  border: '#DBE2EE',
  /** For a rule that marks a real boundary rather than a row separator. */
  borderStrong: '#C2CDDE',
  text: '#0E1626',
  /** Secondary body copy that should still read as body, not as a label. */
  textSoft: '#2C374A',
  muted: '#56627A',
  /** Navy: every interactive element on a light surface. 9.7:1 both directions. */
  accent: '#17457A',
  accentDeep: '#0F3159',
  accentDim: '#C9D8EC',
  /** Pale fill behind an accent glyph. */
  accentWash: '#E8EFF8',
  /** The board: ink headers and ink surfaces. Identical in every league. */
  brand: '#101A2E',
  brandDeep: '#0A111F',
  /** Ruling on ink. */
  brandLine: 'rgba(255,255,255,0.09)',
  /** Secondary text on ink. */
  brandText: 'rgba(255,255,255,0.78)',
  /** Brass: one highlight, and only ever on ink. Unusable on a light surface. */
  gold: '#D59C2F',
  /** Dark featured cards. */
  ink: '#141C2E',
  good: '#0F7A4B',
  warn: '#9A5B00',
  danger: '#C32B22',
  info: '#1B5FB0',
  /** Shadows are tinted with the ink, never neutral grey. */
  shadow: '#101A2E',
};

/** 4-based, with 6 kept for the dense rows. */
export const space = { xxs: 4, xs: 6, sm: 8, md: 12, lg: 16, xl: 20, xxl: 24, huge: 32 } as const;

/** Radii by role, so hierarchy survives: a badge is not a card is not the featured surface. */
export const radius = { xs: 5, sm: 8, md: 11, lg: 14, xl: 20, pill: 999 } as const;

/** Three levels, and at most one lifted surface per screen. */
export const elev: { low: ViewStyle; lift: ViewStyle } = {
  low: { shadowColor: colors.shadow, shadowOpacity: 0.06, shadowRadius: 6, shadowOffset: { width: 0, height: 2 }, elevation: 2 },
  lift: { shadowColor: colors.shadow, shadowOpacity: 0.13, shadowRadius: 16, shadowOffset: { width: 0, height: 8 }, elevation: 6 },
};

/** System fonts only; hierarchy is size, weight and tracking. Numerals are the display face. */
export const typeScale: Record<
  'display' | 'h1' | 'h2' | 'body' | 'bodyStrong' | 'label' | 'micro' | 'metric' | 'metricSm',
  TextStyle
> = {
  display: { fontFamily: FONT, fontSize: 26, fontWeight: '800', letterSpacing: -0.7 },
  h1: { fontFamily: FONT, fontSize: 21, fontWeight: '800', letterSpacing: -0.4 },
  h2: { fontFamily: FONT, fontSize: 17, fontWeight: '700', letterSpacing: -0.2 },
  body: { fontFamily: FONT, fontSize: 15, fontWeight: '400' },
  bodyStrong: { fontFamily: FONT, fontSize: 15, fontWeight: '700', letterSpacing: -0.1 },
  label: { fontFamily: FONT, fontSize: 13, fontWeight: '400', lineHeight: 18 },
  micro: { fontFamily: FONT, fontSize: 11, fontWeight: '700', letterSpacing: 0.2 },
  metric: { fontFamily: FONT, fontSize: 20, fontWeight: '800', letterSpacing: -0.5, fontVariant: ['tabular-nums'] },
  metricSm: { fontFamily: FONT, fontSize: 15, fontWeight: '700', fontVariant: ['tabular-nums'] },
};

/**
 * Position colour, drawn from one nine-hue family so no sport looks like a different
 * product. Every value sits between 5.2:1 and 7.6:1 on white, so it is legible as text
 * at badge size. Only one sport is ever on screen at a time, which is why the letters
 * that mean different things in different sports (a goalkeeper, a guard and a goalie
 * are all 'G') can share an entry.
 */
export const posColors: Record<string, string> = {
  // Football
  QB: '#C0392F', RB: '#0F7A4B', WR: '#1C5AA8', TE: '#9A5B00', K: '#6B46C1', DEF: '#4A5568',
  // Basketball
  PG: '#1C5AA8', SG: '#146A86', SF: '#0F7A4B', PF: '#9A5B00',
  // Hockey
  LW: '#1C5AA8', RW: '#146A86', D: '#0E6E45', W: '#1C5AA8',
  // Baseball
  '1B': '#9A5B00', '2B': '#0F7A4B', '3B': '#1C5AA8', SS: '#146A86', OF: '#6B46C1',
  DH: '#4A5568', SP: '#0E6E45', RP: '#AD4F1E', P: '#0E6E45',
  // Soccer, and the letters several sports share
  G: '#6B46C1', M: '#0F7A4B', F: '#C0392F', C: '#C0392F',
};

const POS_FALLBACK = ['#1C5AA8', '#0F7A4B', '#9A5B00', '#C0392F', '#6B46C1', '#146A86', '#4A5568'];

/** The colour a position is drawn in; anything unlisted gets a stable colour of its own. */
export function posColor(pos: string): string {
  const named = posColors[pos];
  if (named) return named;
  let hash = 0;
  for (let i = 0; i < pos.length; i++) hash = (hash * 31 + pos.charCodeAt(i)) >>> 0;
  return POS_FALLBACK[hash % POS_FALLBACK.length];
}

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

/**
 * The ledger rule: a hairline with a short, thicker lead segment at its left end. The one
 * structural motif in the app — under a wordmark, above a section, beside a rank.
 */
export function Rule({
  lead, tone = 'light', style,
}: { lead?: string; tone?: 'light' | 'dark'; style?: StyleProp<ViewStyle> }) {
  const line = tone === 'dark' ? colors.brandLine : colors.border;
  return (
    <View style={[styles.rule, style]}>
      <View style={[styles.ruleLine, { backgroundColor: line }]} />
      {!!lead && <View style={[styles.ruleLead, { backgroundColor: lead }]} />}
    </View>
  );
}

/**
 * The right-hand column of a board row: the number, with its unit beneath. Every number
 * the app presents as a verdict goes through here, so they all line up and all read alike.
 */
export function Metric({
  value, unit, size = 'md', tone = 'default',
}: { value: string; unit?: string; size?: 'md' | 'sm'; tone?: 'default' | 'dim' }) {
  return (
    <View style={styles.metric}>
      <Text style={[size === 'sm' ? styles.metricSm : styles.metricValue, tone === 'dim' && { color: colors.muted }]}>
        {value}
      </Text>
      {!!unit && <Text style={styles.metricUnit}>{unit}</Text>}
    </View>
  );
}

export function PosBadge({ pos }: { pos: Position }) {
  const color = posColor(pos);
  // Colour as a mark, never as a block: text, an 8% tint and a 35% hairline.
  return (
    <View style={[styles.badge, { backgroundColor: color + '14', borderColor: color + '59' }]}>
      <Text style={[styles.badgeText, { color }]}>{pos}</Text>
    </View>
  );
}

export function InjuryTag({ status }: { status: string | null }) {
  if (!status) return null;
  const color = /out|ir|pup|sus/i.test(status) ? colors.danger : colors.warn;
  // One line always: a long status such as "Questionable" must not wrap and double a row's height.
  return (
    <Text numberOfLines={1} style={[styles.injury, { color, backgroundColor: color + '14', borderColor: color + '4D' }]}>
      {status}
    </Text>
  );
}

export function Chip({ label, active, onPress }: { label: string; active?: boolean; onPress: () => void }) {
  return (
    <Pressable
      onPress={onPress}
      accessibilityRole="button"
      accessibilityState={{ selected: !!active }}
      hitSlop={{ top: 6, bottom: 6 }}
      style={({ pressed }) => [
        styles.chip,
        active && styles.chipActive,
        pressed && (active ? { backgroundColor: colors.accentDeep } : { backgroundColor: colors.cardAlt }),
      ]}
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
        (disabled || loading) && { opacity: 0.45 },
        pressed && (primary ? { backgroundColor: colors.accentDeep } : { backgroundColor: colors.border }),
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
      <Text style={[styles.muted, { marginTop: space.md }]}>{message}</Text>
    </View>
  );
}

export function ErrorState({ message, onRetry }: { message: string; onRetry: () => void }) {
  return (
    <View style={styles.center}>
      <Text style={[styles.h1, { textAlign: 'center' }]}>Couldn't load data</Text>
      <Text style={[styles.muted, { textAlign: 'center', marginVertical: space.md }]}>{message}</Text>
      <Button label="Try again" onPress={onRetry} />
    </View>
  );
}

export const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: colors.bg },
  card: {
    backgroundColor: colors.card,
    borderRadius: radius.lg,
    borderWidth: 1,
    borderColor: colors.border,
    padding: 14,
    marginBottom: space.md,
  },
  /** A surface that holds hairline-separated rows: the board. */
  board: {
    backgroundColor: colors.card,
    borderRadius: radius.lg,
    borderWidth: 1,
    borderColor: colors.border,
    overflow: 'hidden',
  },
  display: { ...typeScale.display, color: colors.text },
  h1: { ...typeScale.h1, color: colors.text },
  h2: { ...typeScale.h2, color: colors.text, marginBottom: space.sm },
  text: { ...typeScale.body, color: colors.text },
  strong: { ...typeScale.bodyStrong, color: colors.text },
  muted: { ...typeScale.label, color: colors.muted },
  micro: { ...typeScale.micro, color: colors.muted },
  rule: { height: 2, width: '100%', flexDirection: 'row', alignItems: 'center' },
  ruleLine: { position: 'absolute', left: 0, right: 0, height: 1, top: 0.5 },
  ruleLead: { width: 26, height: 2, borderRadius: 1 },
  metric: { alignItems: 'flex-end', marginLeft: space.sm, minWidth: 50 },
  metricValue: { ...typeScale.metric, color: colors.text },
  metricSm: { ...typeScale.metricSm, color: colors.text },
  metricUnit: { fontFamily: FONT, fontSize: 10, color: colors.muted, marginTop: 1 },
  badge: {
    borderWidth: 1,
    borderRadius: radius.xs,
    paddingHorizontal: space.xs,
    paddingVertical: 3,
    minWidth: 38,
    alignItems: 'center',
  },
  badgeText: { fontFamily: FONT, ...typeScale.micro, fontWeight: '800' },
  injury: { fontFamily: FONT,
    fontSize: 11,
    fontWeight: '800',
    flexShrink: 0,
    borderWidth: 1,
    borderRadius: radius.xs,
    paddingHorizontal: 4,
    marginLeft: 5,
    overflow: 'hidden',
    lineHeight: 16,
  },
  chip: {
    paddingHorizontal: 14,
    paddingVertical: 9,
    borderRadius: radius.pill,
    borderWidth: 1,
    borderColor: colors.border,
    backgroundColor: colors.card,
    marginRight: space.sm,
    marginBottom: space.sm,
  },
  chipActive: { backgroundColor: colors.accent, borderColor: colors.accent },
  chipText: { fontFamily: FONT, fontSize: 13, fontWeight: '600', color: colors.text, letterSpacing: -0.1 },
  chipTextActive: { fontFamily: FONT, color: '#FFFFFF', fontWeight: '700' },
  button: {
    borderRadius: radius.md,
    minHeight: 48,
    paddingVertical: 13,
    paddingHorizontal: space.xl,
    alignItems: 'center',
    justifyContent: 'center',
  },
  buttonPrimary: { backgroundColor: colors.accent },
  buttonSecondary: { backgroundColor: colors.cardAlt, borderWidth: 1, borderColor: colors.border },
  buttonText: { fontFamily: FONT, fontSize: 15, fontWeight: '700', letterSpacing: -0.1 },
  center: { flex: 1, alignItems: 'center', justifyContent: 'center', padding: space.xxl, backgroundColor: colors.bg },
  input: { fontFamily: FONT,
    backgroundColor: colors.card,
    borderWidth: 1,
    borderColor: colors.border,
    borderRadius: radius.md,
    color: colors.text,
    paddingHorizontal: 14,
    paddingVertical: 12,
    fontSize: 15,
    minHeight: 46,
  },
  row: { flexDirection: 'row', alignItems: 'center' },
  /** The rank gutter of a dense list row: stretches past the row padding so the rule runs unbroken. */
  gutter: {
    width: 34,
    alignSelf: 'stretch',
    justifyContent: 'center',
    borderRightWidth: 1,
    borderRightColor: colors.border,
    marginRight: 10,
  },
  gutterText: { fontFamily: FONT, fontSize: 13, fontWeight: '700', color: colors.muted, textAlign: 'right', paddingRight: 9, fontVariant: ['tabular-nums'] },
});
