import { Stack } from 'expo-router';
import { StatusBar } from 'expo-status-bar';
import { colors } from '@/components/ui';
import { DataProvider } from '@/lib/store';
import { SportProvider } from '@/lib/sportContext';

export default function RootLayout() {
  return (
    <SportProvider>
    <DataProvider>
      <StatusBar style="dark" />
      <Stack
        screenOptions={{
          headerStyle: { backgroundColor: colors.bg },
          headerTintColor: colors.text,
          contentStyle: { backgroundColor: colors.bg },
        }}
      >
        <Stack.Screen name="(tabs)" options={{ headerShown: false }} />
        <Stack.Screen name="player/[id]" options={{ title: 'Player' }} />
        <Stack.Screen name="trade" options={{ title: 'Trade Analyzer' }} />
        <Stack.Screen name="startsit" options={{ title: 'Start / Sit' }} />
        <Stack.Screen name="report" options={{ title: 'Report Card' }} />
        <Stack.Screen name="news" options={{ title: 'News' }} />
        <Stack.Screen name="league" options={{ title: 'League settings' }} />
        <Stack.Screen name="start" options={{ headerShown: false, title: 'Fantasy Scout' }} />
        <Stack.Screen name="sp/[id]" options={{ title: 'Player' }} />
        <Stack.Screen name="snews" options={{ title: 'News' }} />
      </Stack>
    </DataProvider>
    </SportProvider>
  );
}
