import { Stack } from 'expo-router';
import { Screen } from '@/components/ui';
import { StartSitView } from '@/components/views/StartSitView';

export default function StartSitScreen() {
  return (
    <Screen>
      <Stack.Screen options={{ title: 'Start / Sit' }} />
      <StartSitView />
    </Screen>
  );
}
