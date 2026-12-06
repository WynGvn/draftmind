import { Stack } from 'expo-router';
import { Screen } from '@/components/ui';
import { NewsView } from '@/components/views/NewsView';

export default function NewsScreen() {
  return (
    <Screen>
      <Stack.Screen options={{ title: 'News' }} />
      <NewsView />
    </Screen>
  );
}
