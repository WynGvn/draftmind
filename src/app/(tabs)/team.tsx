import { useLocalSearchParams } from 'expo-router';
import { useEffect, useMemo, useState } from 'react';
import { View } from 'react-native';
import { Segmented } from '@/components/Segmented';
import { Screen } from '@/components/ui';
import { LeagueView } from '@/components/views/LeagueView';
import { ReportView } from '@/components/views/ReportView';
import { TradeView } from '@/components/views/TradeView';
import { useData } from '@/lib/store';

type View_ = 'report' | 'trade' | 'league';

/**
 * My Team: grading your team, evaluating trades, and your league's settings. The report
 * card grades a weekly lineup, so it only appears in leagues that have weeks.
 */
export default function TeamTab() {
  const { support } = useData();
  const params = useLocalSearchParams<{ view?: string; t?: string }>();
  const options = useMemo(
    () => [
      ...(support.weekly ? [{ value: 'report' as View_, label: 'Report Card' }] : []),
      { value: 'trade' as View_, label: 'Trades' },
      { value: 'league' as View_, label: 'League' },
    ],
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
        {view === 'report' && <ReportView />}
        {view === 'trade' && <TradeView />}
        {view === 'league' && <LeagueView />}
      </View>
    </Screen>
  );
}
