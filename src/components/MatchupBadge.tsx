import { Text, View } from 'react-native';
import { FONT } from '@/components/typography';
import type { PlayerMatchup } from '@/lib/matchups';
import type { Verdict } from '@/lib/startSit';

export const GRADE_COLORS: Record<PlayerMatchup['grade'], string> = {
  A: '#0E7C4A',
  B: '#5A9E2F',
  C: '#8A8F9C',
  D: '#D98B0B',
  F: '#DC3B30',
};

export const VERDICT_COLORS: Record<Verdict, string> = {
  Start: '#0E7C4A',
  Flex: '#1F6FD1',
  Sit: '#DC3B30',
  Out: '#DC3B30',
  Bye: '#8A8F9C',
};

export function GradeBadge({ grade }: { grade: PlayerMatchup['grade'] }) {
  return (
    <View style={{ width: 30, height: 30, borderRadius: 8, backgroundColor: GRADE_COLORS[grade], alignItems: 'center', justifyContent: 'center' }}>
      <Text style={{ fontFamily: FONT, color: '#FFFFFF', fontWeight: '900', fontSize: 16 }}>{grade}</Text>
    </View>
  );
}

