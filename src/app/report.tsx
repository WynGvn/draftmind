import { Stack } from 'expo-router';
import { Screen } from '@/components/ui';
import { ReportView } from '@/components/views/ReportView';

export default function ReportScreen() {
  return (
    <Screen>
      <Stack.Screen options={{ title: 'Report Card' }} />
      <ReportView />
    </Screen>
  );
}
