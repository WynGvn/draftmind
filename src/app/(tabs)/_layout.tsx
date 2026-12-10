import Ionicons from '@expo/vector-icons/Ionicons';
import { Tabs } from 'expo-router';
import { useEffect, useState } from 'react';
import { Platform, type ColorValue } from 'react-native';
import { FONT } from '@/components/typography';
import { colors } from '@/components/ui';
import { useSport } from '@/lib/sportContext';
import { staticJson } from '@/lib/staticData';

type IconName = React.ComponentProps<typeof Ionicons>['name'];

const icon = (name: IconName) =>
  function TabIcon({ color, size }: { color: ColorValue; size: number }) {
    return <Ionicons name={name} size={size} color={color as string} />;
  };

/**
 * Opened from the iPhone home screen, the website runs full screen and the tab bar
 * would sit on the swipe-up bar. Give it extra room at the bottom there.
 */
/**
 * Which leagues have a betting board at the moment, published by the hourly build.
 *
 * It is a fact about the world rather than about the app — whether anybody is pricing
 * this league's games this week — so it is read from the data rather than hard-coded.
 * Until it loads the tab stays hidden, which is the right way round: better a tab that
 * appears a moment late than one that is there and opens onto nothing.
 */
function useLeaguesWithBoards(): Set<string> {
  const [ids, setIds] = useState<Set<string>>(new Set());
  useEffect(() => {
    staticJson<{ sports: Record<string, { games: number }> }>('odds-index.json')
      .then((d) => setIds(new Set(Object.entries(d.sports ?? {}).filter(([, v]) => v.games > 0).map(([k]) => k))))
      .catch(() => setIds(new Set()));
  }, []);
  return ids;
}

function homeScreenWebApp(): boolean {
  if (Platform.OS !== 'web' || typeof window === 'undefined') return false;
  const nav = window.navigator as Navigator & { standalone?: boolean };
  return nav.standalone === true || window.matchMedia?.('(display-mode: standalone)').matches === true;
}

const BOTTOM_GAP = homeScreenWebApp() ? 26 : 0;

export default function TabLayout() {
  const { sport } = useSport();
  const boards = useLeaguesWithBoards();
  const hasBoard = !!sport && boards.has(sport);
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
        Tinting one tab turned out to tint the whole bar — these options are not scoped to
        the screen that declares them — so every tab came out gold. The betting board
        belongs in the middle and needs no highlight to be found; what marks it as a
        different kind of thing is the blue on the screen itself.
      */}
      <Tabs.Screen
        name="bets"
        options={{
          title: 'Betting',
          headerTitle: 'Betting board',
          tabBarIcon: icon('stats-chart'),
          // No board for this league, no tab. Baseball in December and the WNBA in
          // winter have no games anybody is pricing, and a tab that opens onto nothing
          // is worse than one that is not there.
          href: hasBoard ? undefined : null,
        }}
      />
      <Tabs.Screen name="players" options={{ title: 'Players', tabBarIcon: icon('people') }} />
      <Tabs.Screen name="team" options={{ title: 'My Team', tabBarIcon: icon('shield') }} />
      <Tabs.Screen name="draft" options={{ title: 'Draft', headerTitle: 'Mock Draft', tabBarIcon: icon('flash') }} />
    </Tabs>
  );
}
