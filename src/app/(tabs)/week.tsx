import { useLocalSearchParams } from 'expo-router';
import { useEffect, useMemo, useState } from 'react';
import { View } from 'react-native';
import { Segmented } from '@/components/Segmented';
import { Screen } from '@/components/ui';
import { NewsView } from '@/components/views/NewsView';
import { StartSitView } from '@/components/views/StartSitView';
import { useData } from '@/lib/store';

type View_ = 'startsit' | 'waivers' | 'injuries' | 'headlines';

/**
 * This Week: everything for setting a lineup and working the waiver wire.
 *
 * Start/Sit and waivers need a week-by-week season with opponents and other managers'
 * moves, which only the NFL publishes, so in every other league this tab is the
 * league's news and injury report instead.
 */
export default function WeekTab() {
  const { support } = useData();
  const params = useLocalSearchParams<{ view?: string; t?: string }>();
  const options = useMemo(
    () =>
      support.weekly
        ? ([
            { value: 'startsit' as View_, label: 'Start / Sit' },
            { value: 'waivers' as View_, label: 'Waivers' },
            { value: 'injuries' as View_, label: 'Injuries' },
          ])
        : ([
            { value: 'headlines' as View_, label: 'Headlines' },
            { value: 'injuries' as View_, label: 'Injuries' },
          ]),
    [support.weekly],
  );
  const [view, setView] = useState<View_>(options[0].value);
  useEffect(() => {
    if (!options.some((o) => o.value === view)) setView(options[0].value);
  }, [options, view]);
  useEffect(() => {
    const wanted = params.view as View_ | undefined;
    if (wanted && options.some((o) => o.value === wanted)) setView(wanted);
  }, [params.view, params.t, options]);

  return (
    <Screen>
      <Segmented value={view} onChange={setView} options={options} />
      <View style={{ flex: 1 }}>
        {view === 'startsit' && <StartSitView />}
        {view === 'waivers' && <NewsView key="waivers" tabs={['opportunity', 'adds', 'drops']} />}
        {view === 'injuries' && <NewsView key="injuries" tabs={['injuries']} />}
        {view === 'headlines' && <NewsView key="headlines" tabs={['headlines']} />}
      </View>
    </Screen>
  );
}
