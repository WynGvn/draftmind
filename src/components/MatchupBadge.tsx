import { Text, View } from 'react-native';
import { FONT } from '@/components/typography';
import type { PlayerMatchup } from '@/lib/matchups';
import type { Verdict } from '@/lib/startSit';
import { colors } from './ui';

export const GRADE_COLORS: Record<PlayerMatchup['grade'], string> = {
  A: '#0EA35F',
  B: '#59A12C',
  C: '#9099A8',
  D: '#DE8C06',
  F: '#E7665D',
};

export const VERDICT_COLORS: Record<Verdict, string> = {
  Start: '#0EA35F',
  Flex: '#4790E8',
  Sit: '#E7665D',
  Out: '#E7665D',
  Bye: '#9099A8',
};

export function GradeBadge({ grade }: { grade: PlayerMatchup['grade'] }) {
  return (
    <View style={{ width: 30, height: 30, borderRadius: 8, backgroundColor: GRADE_COLORS[grade], alignItems: 'center', justifyContent: 'center' }}>
      <Text style={{ fontFamily: FONT, color: colors.onAccent, fontWeight: '900', fontSize: 16 }}>{grade}</Text>
    </View>
  );
}

