import { Text, View } from 'react-native';
import { FONT } from '@/components/typography';
import type { PlayerMatchup } from '@/lib/matchups';
import type { Verdict } from '@/lib/startSit';

/**
 * The grade ramp, held in the same 5.2-7.6:1 band on white as the rest of the data
 * palette, so a letter reads as 12px text on paper and as white text on a solid plate.
 */
export const GRADE_COLORS: Record<PlayerMatchup['grade'], string> = {
  A: '#0F7A4B',
  B: '#3F7A2A',
  C: '#4A5568',
  D: '#9A5B00',
  F: '#C32B22',
};

export const VERDICT_COLORS: Record<Verdict, string> = {
  Start: '#0F7A4B',
  Flex: '#1B5FB0',
  Sit: '#C32B22',
  Out: '#C32B22',
  Bye: '#4A5568',
};

export function GradeBadge({ grade }: { grade: PlayerMatchup['grade'] }) {
  return (
    <View style={{ width: 30, height: 30, borderRadius: 8, backgroundColor: GRADE_COLORS[grade], alignItems: 'center', justifyContent: 'center' }}>
      <Text style={{ fontFamily: FONT, color: '#FFFFFF', fontWeight: '800', fontSize: 16, letterSpacing: -0.3 }}>{grade}</Text>
    </View>
  );
}

