import Ionicons from '@expo/vector-icons/Ionicons';
import { Tabs } from 'expo-router';
import { Platform, type ColorValue } from 'react-native';
import { FONT } from '@/components/typography';
import { colors } from '@/components/ui';
import { useData } from '@/lib/store';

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
  // Leagues without a week-by-week season (anything outside the NFL) have no Start/Sit
  // or report card, so those two tabs carry what their data does support.
  const { support } = useData();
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
      <Tabs.Screen
        name="week"
        options={
          support.weekly
            ? { title: 'This Week', tabBarIcon: icon('calendar') }
            : { title: 'News', tabBarIcon: icon('newspaper') }
        }
      />
      <Tabs.Screen name="players" options={{ title: 'Players', tabBarIcon: icon('people') }} />
      <Tabs.Screen name="team" options={{ title: 'My Team', tabBarIcon: icon('shield') }} />
      <Tabs.Screen name="draft" options={{ title: 'Draft', headerTitle: 'Mock Draft', tabBarIcon: icon('flash') }} />
    </Tabs>
  );
}
