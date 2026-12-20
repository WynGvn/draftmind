import { View } from 'react-native';

/**
 * The header, drawn as a length of football field.
 *
 * It replaces a set of faint vertical rules that were meant to read as ledger ruling and
 * mostly read as nothing at all. A field is the one image this app can use without
 * explaining itself, and putting it behind the masthead rather than inside a small mark
 * gives it enough room to actually be legible as a field.
 *
 * Everything here is sized in proportion to the header, so it works at any height — the
 * home screen's tall header and the short ones on other screens get the same field, not
 * a stretched copy of one.
 *
 * Legibility comes first: this sits under white text, so the mow stripes are a couple of
 * percent apart and the yard lines are low-contrast. A field you notice immediately would
 * be a field you have to read the headline through.
 */

/** Turf. Dark enough that white text clears 12:1 over any part of it. */
export const TURF = '#102C1E';
const STRIPE = 'rgba(255,255,255,0.038)';
const YARD = 'rgba(255,255,255,0.075)';
const YARD_MAJOR = 'rgba(255,255,255,0.135)';
const SIDELINE = 'rgba(255,255,255,0.22)';
const END_ZONE = 'rgba(0,0,0,0.20)';

export function FieldBackdrop({ lines = 9 }: { lines?: number }) {
  return (
    <View style={{ position: 'absolute', inset: 0, overflow: 'hidden' }} pointerEvents="none">
      {/* Mow stripes: the mower runs up and back, so alternate bands catch the light. */}
      {Array.from({ length: lines + 1 }, (_, i) =>
        i % 2 === 0 ? null : (
          <View
            key={`m${i}`}
            style={{
              position: 'absolute',
              top: 0,
              bottom: 0,
              left: `${(i / (lines + 1)) * 100}%`,
              width: `${(1 / (lines + 1)) * 100}%`,
              backgroundColor: STRIPE,
            }}
          />
        ),
      )}
      {/* Yard lines, with every fifth one brighter the way the field is actually painted. */}
      {Array.from({ length: lines }, (_, i) => (
        <View
          key={`y${i}`}
          style={{
            position: 'absolute',
            top: 0,
            bottom: 0,
            left: `${((i + 1) / (lines + 1)) * 100}%`,
            width: 1,
            backgroundColor: (i + 1) % 5 === 0 ? YARD_MAJOR : YARD,
          }}
        />
      ))}
      {/* End zones at both ends, a shade darker than the field they close off. */}
      <View style={{ position: 'absolute', top: 0, bottom: 0, left: 0, width: `${(1 / (lines + 1)) * 100}%`, backgroundColor: END_ZONE }} />
      <View style={{ position: 'absolute', top: 0, bottom: 0, right: 0, width: `${(1 / (lines + 1)) * 100}%`, backgroundColor: END_ZONE }} />
      {/* The sideline, which is what makes it read as a field rather than a grid. */}
      <View style={{ position: 'absolute', left: 0, right: 0, bottom: 0, height: 2, backgroundColor: SIDELINE }} />
      <View style={{ position: 'absolute', left: 0, right: 0, top: 0, height: 1, backgroundColor: 'rgba(255,255,255,0.10)' }} />
    </View>
  );
}
