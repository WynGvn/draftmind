import type { ReactNode } from 'react';
import {
  ActivityIndicator, Pressable, StyleSheet, Text, View,
  type StyleProp, type TextStyle, type ViewStyle,
} from 'react-native';
import { FONT } from './typography';
export { compactCount } from '@/lib/format';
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
  /**
   * Deep navy, close to neutral.
   *
   * The field is quiet on purpose, and that is the whole thesis of this palette. The
   * colour in a fantasy app should come from the content — team marks, player photos,
   * a red injury tag — and an app that competes with its own content for attention is
   * the thing that reads as designed-at-you rather than built-for-use.
   */
  bg: '#0D1522',
  /** Elevated slate, 1.35:1 against the field: enough that a card is an object. */
  card: '#212E49',
  cardAlt: '#2C3B5B',
  /** Segmented-control track: a notch darker than the card so the thumb reads. */
  track: '#141E30',
  border: '#32425F',
  /** For a rule that marks a real boundary rather than a row separator. */
  borderStrong: '#3C4D6B',
  text: '#F0F3F8',
  /** Secondary body copy that should still read as body, not as a label. */
  textSoft: '#C6D0E0',
  muted: '#8E9BB3',
  /**
   * Interactive blue: buttons, links, the tab you are on.
   *
   * This used to be emerald, and emerald used to mean two things at once — the brand
   * and the app's own projections. Splitting them is the point of the change: the
   * chrome is blue and carries no meaning beyond "you can press this", which frees
   * every other colour on screen to say something.
   *
   * 6.72:1 on the field and 4.97:1 on a card, so it is safe as text and not only as a
   * fill.
   */
  accent: '#5B9DFF',
  /** Button fills, where white sits on top at 5.17:1. The bright accent would be 3.7. */
  accentDeep: '#2563EB',
  accentDim: '#24406E',
  /** Pale fill behind an accent glyph. */
  accentWash: '#5B9DFF1F',
  /** The board: headers and featured surfaces, a shade off the page. */
  brand: '#141F33',
  brandDeep: '#080E18',
  /** Ruling on the board. */
  brandLine: 'rgba(255,255,255,0.09)',
  /** Secondary text on the board. */
  brandText: 'rgba(240,243,248,0.74)',
  /** Championship gold: the crown in the mark. One highlight, never a whole surface. */
  gold: '#F2B035',
  /**
   * Somebody else's price.
   *
   * A sportsbook's line, an exchange's quote — a number the app is reporting rather
   * than standing behind. It was blue, which now belongs to the chrome, so it moved to
   * violet rather than being folded into a colour that already had a job. The
   * distinction is worth a hue of its own: it is the difference between what Fantasy
   * Scout thinks and what the market thinks, and blurring it would let the app take
   * credit for a number it did not produce.
   */
  market: '#A78BFA',
  marketDim: '#3A2F66',
  marketWash: '#A78BFA1F',
  /** Featured cards, a step above the page. */
  ink: '#1C2740',
  /** A gain, a number moving your way, the app's own positive read. */
  good: '#2BC98A',
  warn: '#E0922B',
  danger: '#F2706A',
  info: '#5B9DFF',
  /** Text and glyphs drawn on top of a filled accent button. */
  onAccent: '#FFFFFF',
  /** Shadows are tinted with the page, never neutral grey. */
  shadow: '#000000',
};

/** 4-based, with 6 kept for the dense rows. */
export const space = { xxs: 4, xs: 6, sm: 8, md: 12, lg: 16, xl: 20, xxl: 24, huge: 32 } as const;

/**
 * Radii by role, so hierarchy survives: a badge is not a card is not the featured surface.
 *
 * Raised throughout. The old values were tight enough that at a glance everything read as
 * a rectangle with the corners knocked off, which is the difference between a layout and
 * an interface. Soft corners are most of why a phone app looks like a phone app.
 */
export const radius = { xs: 7, sm: 11, md: 16, lg: 20, xl: 26, pill: 999 } as const;

/**
 * The rounded square that holds an icon.
 *
 * Borrowed deliberately: an app made of icon tiles reads as something built on purpose,
 * where a row of bare glyphs reads as a list of links. The tint is always the glyph's own
 * colour at low opacity, so the tile says what the icon says rather than adding a colour.
 */
export const iconTile = (tint: string, size = 44): ViewStyle => ({
  width: size,
  height: size,
  borderRadius: size * 0.32,
  alignItems: 'center',
  justifyContent: 'center',
  backgroundColor: `${tint}24`,
});

/** Three levels, and at most one lifted surface per screen. */
export const elev: { low: ViewStyle; lift: ViewStyle } = {
  low: { shadowColor: colors.shadow, shadowOpacity: 0.33, shadowRadius: 12, shadowOffset: { width: 0, height: 4 }, elevation: 3 },
  lift: { shadowColor: colors.shadow, shadowOpacity: 0.5, shadowRadius: 26, shadowOffset: { width: 0, height: 12 }, elevation: 10 },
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
 * product. Every value clears 5:1 on a card, so it is legible as text
 * at badge size. Only one sport is ever on screen at a time, which is why the letters
 * that mean different things in different sports (a goalkeeper, a guard and a goalie
 * are all 'G') can share an entry.
 */
export const posColors: Record<string, string> = {
  // Football
  QB: '#DD6C64', RB: '#10A463', WR: '#4D91E6', TE: '#D17B00', K: '#9B81D7', DEF: '#818FA7',
  // Basketball
  PG: '#4D91E6', SG: '#199BC5', SF: '#10A463', PF: '#D17B00',
  // Hockey
  LW: '#4D91E6', RW: '#199BC5', D: '#11A364', W: '#4D91E6',
  // Baseball
  '1B': '#D17B00', '2B': '#10A463', '3B': '#4D91E6', SS: '#199BC5', OF: '#9B81D7',
  DH: '#818FA7', SP: '#11A364', RP: '#E06D31', P: '#11A364',
  // Soccer, and the letters several sports share
  G: '#9B81D7', M: '#10A463', F: '#DD6C64', C: '#DD6C64',
};

const POS_FALLBACK = ['#4D91E6', '#10A463', '#D17B00', '#DD6C64', '#9B81D7', '#199BC5', '#818FA7'];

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

export function PosBadge({ pos }: { pos: string }) {
  const color = posColor(pos);
  // Colour as a mark, never as a block: text, a 15% tint and a 40% hairline.
  return (
    <View style={[styles.badge, { backgroundColor: color + '26', borderColor: color + '66' }]}>
      <Text style={[styles.badgeText, { color }]}>{pos}</Text>
    </View>
  );
}

export function InjuryTag({ status }: { status: string | null }) {
  if (!status) return null;
  const color = /out|ir|pup|sus/i.test(status) ? colors.danger : colors.warn;
  // One line always: a long status such as "Questionable" must not wrap and double a row's height.
  return (
    <Text numberOfLines={1} style={[styles.injury, { color, backgroundColor: color + '26', borderColor: color + '5C' }]}>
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
        <ActivityIndicator color={primary ? colors.onAccent : colors.text} />
      ) : (
        <Text style={[styles.buttonText, { color: primary ? colors.onAccent : colors.text }]}>{label}</Text>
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
    // Pulled back in. Loosening these was the fix for "crowded" and it went too far:
    // air between cards reads as structure, air inside one just reads as a gap.
    padding: 13,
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
  chipTextActive: { fontFamily: FONT, color: colors.onAccent, fontWeight: '700' },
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
