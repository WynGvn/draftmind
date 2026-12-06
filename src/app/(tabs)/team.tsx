import { useLocalSearchParams } from 'expo-router';
import { useEffect, useState } from 'react';
import { View } from 'react-native';
import { Segmented } from '@/components/Segmented';
import { Screen } from '@/components/ui';
import { LeagueView } from '@/components/views/LeagueView';
import { ReportView } from '@/components/views/ReportView';
import { TradeView } from '@/components/views/TradeView';
import { SportLeague, SportReport, SportTrade } from '@/components/sport/SportTeam';
import { useSport } from '@/lib/sportContext';

type View_ = 'report' | 'trade' | 'league';

/** My Team: grading your team, evaluating trades, and your league's settings. */
export default function TeamTab() {
  const params = useLocalSearchParams<{ view?: string; t?: string }>();
  const [view, setView] = useState<View_>('report');
  const { sport } = useSport();
  const nfl = !sport || sport === 'nfl';
  useEffect(() => {
    if (params.view === 'report' || params.view === 'trade' || params.view === 'league') setView(params.view);
  }, [params.view, params.t]);

  return (
    <Screen>
      <Segmented
        value={view}
        onChange={setView}
        options={[
          { value: 'report', label: 'Report Card' },
          { value: 'trade', label: 'Trades' },
          { value: 'league', label: 'League' },
        ]}
      />
      <View style={{ flex: 1 }}>
        {view === 'report' && (nfl ? <ReportView /> : <SportReport key={sport} />)}
        {view === 'trade' && (nfl ? <TradeView /> : <SportTrade key={sport} />)}
        {view === 'league' && (nfl ? <LeagueView /> : <SportLeague key={sport} />)}
      </View>
    </Screen>
  );
}
