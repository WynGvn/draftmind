import { Image, type ImageStyle, type StyleProp } from 'react-native';

/**
 * The app mark: a crowned magnifier, silver on navy. Drawn from the trimmed, transparent
 * copy of the icon rather than the icon file itself, so it sits on whatever surface it is
 * placed over without carrying its own square of background with it.
 */
export function Logo({ size = 30, style }: { size?: number; style?: StyleProp<ImageStyle> }) {
  // The source is taller than it is wide; height leads so the crown is never clipped.
  return (
    <Image
      source={require('../../assets/logo-mark.png')}
      style={[{ height: size, width: size * 0.806, resizeMode: 'contain' }, style]}
      accessibilityIgnoresInvertColors
      alt=""
    />
  );
}
