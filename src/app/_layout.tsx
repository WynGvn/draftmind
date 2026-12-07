import { useFonts } from 'expo-font';
import { Stack } from 'expo-router';
import * as SplashScreen from 'expo-splash-screen';
import { StatusBar } from 'expo-status-bar';
import { useEffect } from 'react';
import { Platform } from 'react-native';
import { colors } from '@/components/ui';
import { FONT_FACES } from '@/components/typography';
import { DataProvider } from '@/lib/store';
import { SportProvider } from '@/lib/sportContext';

SplashScreen.preventAutoHideAsync().catch(() => {});

export default function RootLayout() {
  // All weights of one family, registered together so `fontWeight` selects the cut.
  const [fontsLoaded, fontError] = useFonts(FONT_FACES);

  // The app renders either way: a font that loads slowly or fails shows the system face
  // for a moment rather than holding a blank screen, which matters most on the website.
  useEffect(() => {
    if (!fontsLoaded && !fontError) return;
    SplashScreen.hideAsync().catch(() => {});
    // The website's boot screen (scripts/boot-screen.mjs) covers the gap between the
    // document painting and React mounting. Take it down once there is something behind
    // it — after the fonts resolve, so the first frame is not drawn in the system face.
    if (Platform.OS === 'web') {
      (globalThis as { __fsBootDone?: () => void }).__fsBootDone?.();
    }
  }, [fontsLoaded, fontError]);

  return (
    <SportProvider>
    <DataProvider>
      <StatusBar style="light" />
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
