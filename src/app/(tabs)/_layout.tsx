import Ionicons from '@expo/vector-icons/Ionicons';
import { Tabs } from 'expo-router';
import { Platform, View, type ColorValue } from 'react-native';
import { FONT } from '@/components/typography';
import { colors, radius } from '@/components/ui';

type IconName = React.ComponentProps<typeof Ionicons>['name'];

/**
 * A tab icon that sits in a rounded tile when it is the one you are on.
 *
 * A bare glyph in a colour is the default every framework ships with, and it is most of
 * why a tab bar reads as scaffolding rather than as part of the app. The tile costs
 * nothing, marks the current tab at a glance from the corner of the eye, and is the
 * detail people recognise from apps they already use.
 */
const icon = (name: IconName) =>
  function TabIcon({ color, size, focused }: { color: ColorValue; size: number; focused: boolean }) {
    return (
      <View
        style={{
          width: 46,
          height: 32,
          borderRadius: radius.sm,
          alignItems: 'center',
          justifyContent: 'center',
          backgroundColor: focused ? `${colors.accent}1F` : 'transparent',
        }}
      >
        <Ionicons name={name} size={size - 2} color={color as string} />
      </View>
    );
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
          borderTopWidth: 1,
          height: 64 + BOTTOM_GAP,
          paddingBottom: BOTTOM_GAP + 6,
          paddingTop: 8,
        },
        tabBarLabelStyle: { fontFamily: FONT, fontWeight: '700', fontSize: 10.5, letterSpacing: 0.1, marginTop: 1 },
        tabBarIconStyle: { marginBottom: -2 },
        tabBarActiveTintColor: colors.accent,
        tabBarInactiveTintColor: colors.muted,
        sceneStyle: { backgroundColor: colors.bg },
      }}
    >
      <Tabs.Screen name="index" options={{ title: 'Home', headerShown: false, tabBarIcon: icon('home') }} />
      <Tabs.Screen name="week" options={{ title: 'Week', headerTitle: 'This Week', tabBarIcon: icon('calendar') }} />
      <Tabs.Screen name="players" options={{ title: 'Players', tabBarIcon: icon('people') }} />
      <Tabs.Screen name="team" options={{ title: 'Team', headerTitle: 'My Team', tabBarIcon: icon('shield') }} />
      <Tabs.Screen name="news" options={{ title: 'News', tabBarIcon: icon('newspaper') }} />
      <Tabs.Screen name="draft" options={{ title: 'Draft', headerTitle: 'Mock Draft', tabBarIcon: icon('flash') }} />
    </Tabs>
  );
}
