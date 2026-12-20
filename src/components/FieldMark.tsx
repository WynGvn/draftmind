import { View, type StyleProp, type ViewStyle } from 'react-native';


/**
 * The app mark: a length of football field.
 *
 * Drawn from plain views rather than an image or a webfont, which is the point. The old
 * mark was a logo file beside a lettered badge, and the badge spelled "FS" in a typeface
 * that had not arrived yet whenever the app was cold — so the first thing anybody saw was
 * the brand set in whatever the browser had lying around. A thing made of rectangles
 * cannot be late and cannot fall back.
 *
 * At this size the field has to be read in one glance, so it is not to scale: five yard
 * lines, two end zones and a halfway line are what survives being 27 points tall. The
 * green is the only turf in the app and lives here alone.
 */
const TURF = '#1E7A4B';
const TURF_DEEP = '#15603A';
const CHALK = 'rgba(255,255,255,0.72)';

export function FieldMark({ size = 27, style }: { size?: number; style?: StyleProp<ViewStyle> }) {
  const h = size;
  const w = size * 1.46;
  const endZone = w * 0.14;
  // Four lines between the end zones, the middle one brighter: enough to read as a
  // field, few enough that they do not merge into a texture.
  const gaps = 5;
  const inner = w - endZone * 2;

  return (
    <View
      style={[
        {
          width: w,
          height: h,
          borderRadius: Math.max(4, size * 0.17),
          backgroundColor: TURF,
          overflow: 'hidden',
          borderWidth: 1,
          borderColor: 'rgba(255,255,255,0.18)',
        },
        style,
      ]}
      accessibilityElementsHidden
      importantForAccessibility="no-hide-descendants"
    >
      <View style={{ position: 'absolute', left: 0, top: 0, bottom: 0, width: endZone, backgroundColor: TURF_DEEP }} />
      <View style={{ position: 'absolute', right: 0, top: 0, bottom: 0, width: endZone, backgroundColor: TURF_DEEP }} />
      {Array.from({ length: gaps - 1 }, (_, i) => {
        const mid = i === Math.floor((gaps - 2) / 2) && gaps % 2 === 1;
        return (
          <View
            key={i}
            style={{
              position: 'absolute',
              top: h * 0.14,
              bottom: h * 0.14,
              left: endZone + (inner / gaps) * (i + 1),
              width: 1,
              backgroundColor: mid ? CHALK : 'rgba(255,255,255,0.4)',
            }}
          />
        );
      })}
    </View>
  );
}

/** The same mark with the wordmark beside it, for headers. */
export function FieldMarkInline({ size = 27 }: { size?: number }) {
  return <FieldMark size={size} style={{ marginRight: 9 }} />;
}
