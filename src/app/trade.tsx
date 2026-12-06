import { Stack } from 'expo-router';
import { Screen } from '@/components/ui';
import { TradeView } from '@/components/views/TradeView';

export default function TradeScreen() {
  return (
    <Screen>
      <Stack.Screen options={{ title: 'Trade Analyzer' }} />
      <TradeView />
    </Screen>
  );
}
