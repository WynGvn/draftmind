import { Text, View } from 'react-native';
import { FONT } from '@/components/typography';
import { colors, radius } from '@/components/ui';
import type { WeekScore } from '@/lib/liveWeek';

const LABEL: Record<WeekScore['state'], string> = {
  live: 'playing now',
  final: 'final',
  upcoming: 'kickoff',
  bye: 'on bye',
};

/** "7:05 pm" in the reader's own time, since a kickoff hour is only useful locally. */
function kickoffTime(iso: string | null): string | null {
  if (!iso) return null;
  const at = new Date(iso);
  if (Number.isNaN(at.getTime())) return null;
  return at.toLocaleString(undefined, { weekday: 'short', hour: 'numeric', minute: '2-digit' });
}

/**
 * The week's score, at the top of a player's screen.
 *
 * The heading names the week the number belongs to, so there is never a question of
 * which one is being shown: "Week 13" until he plays, "Week 14" the moment he does.
 */
export default function LiveScore({ score, updatedAt }: { score: WeekScore; updatedAt: number | null }) {
  const isLive = score.state === 'live';
  const kickoff = kickoffTime(score.kickoff);
  const shown = score.points;

  return (
    <View
      style={{
        marginTop: 12,
        padding: 14,
        borderRadius: radius.md,
        backgroundColor: isLive ? colors.accentWash : colors.card,
        borderWidth: 1,
        borderColor: isLive ? colors.accentDim : colors.border,
      }}
    >
      <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' }}>
        <View style={{ flexDirection: 'row', alignItems: 'center', gap: 7 }}>
          {isLive && <View style={{ width: 8, height: 8, borderRadius: 4, backgroundColor: colors.accent }} />}
          <Text style={{ fontFamily: FONT, color: colors.text, fontWeight: '800', fontSize: 15 }}>
            Week {score.week}
          </Text>
        </View>
        <Text style={{ fontFamily: FONT, color: isLive ? colors.accent : colors.muted, fontSize: 12, fontWeight: '700' }}>
          {LABEL[score.state]}
          {score.state === 'upcoming' && kickoff ? ` ${kickoff}` : ''}
        </Text>
      </View>

      <View style={{ flexDirection: 'row', alignItems: 'flex-end', marginTop: 6, gap: 8 }}>
        <Text
          style={{
            fontFamily: FONT,
            color: shown == null ? colors.muted : colors.text,
            fontWeight: '800',
            fontSize: shown == null ? 20 : 34,
            lineHeight: shown == null ? 26 : 38,
          }}
        >
          {shown == null ? '—' : shown.toFixed(1)}
        </Text>
        <Text style={{ fontFamily: FONT, color: colors.muted, fontSize: 13, marginBottom: 6 }}>
          {shown == null ? 'no points recorded' : 'PPR points'}
          {score.opponent ? ` · ${score.opponent}` : ''}
        </Text>
      </View>

      {isLive && updatedAt && (
        <Text style={{ fontFamily: FONT, color: colors.muted, fontSize: 11, marginTop: 4 }}>
          Updating while he plays · last checked {new Date(updatedAt).toLocaleTimeString(undefined, { hour: 'numeric', minute: '2-digit' })}
        </Text>
      )}
    </View>
  );
}
