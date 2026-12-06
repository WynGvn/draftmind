import { useLocalSearchParams } from 'expo-router';
import { useEffect, useState } from 'react';
import { View } from 'react-native';
import { Segmented } from '@/components/Segmented';
import { Screen } from '@/components/ui';
import { NewsView } from '@/components/views/NewsView';
import { StartSitView } from '@/components/views/StartSitView';
import { SportInjuries, SportStartSit, SportWaivers } from '@/components/sport/SportWeek';
import { useSport } from '@/lib/sportContext';

type View_ = 'startsit' | 'waivers' | 'injuries';

/** This Week: everything for setting a lineup and working the waiver wire. */
export default function WeekTab() {
  const params = useLocalSearchParams<{ view?: string; t?: string }>();
  const [view, setView] = useState<View_>('startsit');
  const { sport } = useSport();
  const nfl = !sport || sport === 'nfl';
  useEffect(() => {
    if (params.view === 'startsit' || params.view === 'waivers' || params.view === 'injuries') setView(params.view);
  }, [params.view, params.t]);

  return (
    <Screen>
      <Segmented
        value={view}
        onChange={setView}
        options={[
          { value: 'startsit', label: 'Start / Sit' },
          { value: 'waivers', label: 'Waivers' },
          { value: 'injuries', label: 'Injuries' },
        ]}
      />
      <View style={{ flex: 1 }}>
        {view === 'startsit' && (nfl ? <StartSitView /> : <SportStartSit key={sport} />)}
        {view === 'waivers' && (nfl ? <NewsView key="waivers" tabs={['opportunity', 'adds', 'drops']} /> : <SportWaivers key={sport} />)}
        {view === 'injuries' && (nfl ? <NewsView key="injuries" tabs={['injuries']} /> : <SportInjuries key={sport} />)}
      </View>
    </Screen>
  );
}
