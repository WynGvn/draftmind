import Ionicons from '@expo/vector-icons/Ionicons';
import { Tabs } from 'expo-router';
import { Platform, type ColorValue } from 'react-native';
import { FONT } from '@/components/typography';
import { colors } from '@/components/ui';

type IconName = React.ComponentProps<typeof Ionicons>['name'];

const icon = (name: IconName) =>
  function TabIcon({ color, size }: { color: ColorValue; size: number }) {
    return <Ionicons name={name} size={size} color={color as string} />;
  };

/**
 * Opened from the iPhone home screen, the website runs full screen and the tab bar
 * would sit on the swipe-up bar. Give it extra room at the bottom there.
 */
function homeScreenWebApp(): boolean {
  if (Platform.OS !== 'web' || typeof window === 'undefined') return false;
  const nav = window.navigator as Navigator & { standalone?: boolean };
  return nav.standalone === true || window.matchMedia?.('(display-mode: standalone)').matches === true;
}

const BOTTOM_GAP = homeScreenWebApp() ? 26 : 0;

export default function TabLayout() {
  return (
    <Tabs
      screenOptions={{
        headerStyle: { backgroundColor: colors.bg },
        headerTintColor: colors.text,
        headerShadowVisible: false,
        tabBarStyle: {
          backgroundColor: colors.card,
          borderTopColor: colors.border,
          ...(BOTTOM_GAP ? { height: 58 + BOTTOM_GAP, paddingBottom: BOTTOM_GAP, paddingTop: 6 } : {}),
        },
        tabBarLabelStyle: { fontFamily: FONT, fontWeight: '600' },
        tabBarActiveTintColor: colors.accent,
        tabBarInactiveTintColor: colors.muted,
        sceneStyle: { backgroundColor: colors.bg },
      }}
    >
      <Tabs.Screen name="index" options={{ title: 'Home', headerShown: false, tabBarIcon: icon('home') }} />
      <Tabs.Screen name="week" options={{ title: 'This Week', tabBarIcon: icon('calendar') }} />
      {/*
        The betting board sits in the middle and carries the gold from the mark rather
        than the app's emerald, so it reads as its own thing — which it is. Everything
        else on these tabs is the app's own opinion; this one only reports a market.
      */}
      <Tabs.Screen
        name="bets"
        options={{
          title: 'Betting',
          headerTitle: 'Betting board',
          tabBarIcon: icon('stats-chart'),
          tabBarActiveTintColor: colors.gold,
          tabBarInactiveTintColor: colors.gold + 'AA',
        }}
      />
      <Tabs.Screen name="players" options={{ title: 'Players', tabBarIcon: icon('people') }} />
      <Tabs.Screen name="team" options={{ title: 'My Team', tabBarIcon: icon('shield') }} />
      <Tabs.Screen name="draft" options={{ title: 'Draft', headerTitle: 'Mock Draft', tabBarIcon: icon('flash') }} />
    </Tabs>
  );
}
