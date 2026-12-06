import { Stack } from 'expo-router';
import { Screen } from '@/components/ui';
import { LeagueView } from '@/components/views/LeagueView';

export default function LeagueScreen() {
  return (
    <Screen>
      <Stack.Screen options={{ title: 'League settings' }} />
      <LeagueView />
    </Screen>
  );
}
