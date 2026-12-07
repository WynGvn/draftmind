import Ionicons from '@expo/vector-icons/Ionicons';
import { View } from 'react-native';
import { colors } from './ui';

/** Grey person silhouette for players without a photo. */
export function Silhouette({ size }: { size: number }) {
  return (
    <View style={{ width: size, height: size, backgroundColor: colors.cardAlt, alignItems: 'center', justifyContent: 'flex-end', overflow: 'hidden' }}>
      <Ionicons name="person" size={size * 0.86} color={colors.muted} style={{ marginBottom: -size * 0.08 }} />
    </View>
  );
}
