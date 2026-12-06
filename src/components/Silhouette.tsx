import Ionicons from '@expo/vector-icons/Ionicons';
import { View } from 'react-native';

/** Grey person silhouette for players without a photo. */
export function Silhouette({ size }: { size: number }) {
  return (
    <View style={{ width: size, height: size, backgroundColor: '#D5DAE3', alignItems: 'center', justifyContent: 'flex-end', overflow: 'hidden' }}>
      <Ionicons name="person" size={size * 0.86} color="#9AA3B2" style={{ marginBottom: -size * 0.08 }} />
    </View>
  );
}
