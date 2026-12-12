import { Text, View } from 'react-native';
import { FONT } from '@/components/typography';
import { colors, radius } from '@/components/ui';
import { fieldSpan, type Play } from '@/lib/playByPlay';

const TURF = '#15402C';
const TURF_ALT = '#18492F';
const LINE = 'rgba(255,255,255,0.22)';
const ENDZONE = '#0E2E20';

/** Height of the playing surface. Tall enough to read, short enough to sit above a list. */
const H = 92;

/**
 * One play drawn on a field.
 *
 * The offense always moves left to right, whichever way they are really facing, so the
 * picture never flips between possessions. Three things are marked, in the order a
 * viewer looks for them: where the ball was snapped, where it ended up, and the line
 * they needed to reach. That last one is why a 7-yard gain can be a disaster, and a
 * field without it makes every play look the same.
 */
export default function FieldPlay({ play }: { play: Play }) {
  const span = fieldSpan(play);
  const pct = (n: number) => `${Math.max(0, Math.min(100, n * 100))}%`;

  const from = span?.from ?? null;
  const to = span?.to ?? null;
  const landed = span?.landed ?? null;
  const isKick = landed != null;
  // The line to gain, when there is one and it is on the field.
  const marker =
    !isKick && play.toGo != null && play.yardsToGoal != null && play.toGo < play.yardsToGoal
      ? (100 - play.yardsToGoal + play.toGo) / 100
      : null;

  const gained = play.yards > 0;
  const pathColor = play.turnover ? colors.danger : play.scoring ? colors.gold : gained ? colors.accent : '#EF8E5A';

  return (
    <View>
      <View style={{ height: H, borderRadius: radius.md, overflow: 'hidden', backgroundColor: TURF, flexDirection: 'row' }}>
        {/* Ten-yard bands, alternating just enough to read as a field. */}
        {Array.from({ length: 10 }).map((_, i) => (
          <View
            key={i}
            style={{
              flex: 1,
              backgroundColor: i % 2 ? TURF_ALT : TURF,
              borderRightWidth: i === 9 ? 0 : 1,
              borderRightColor: LINE,
            }}
          />
        ))}

        {/* The end zone they are heading for. */}
        <View style={{ position: 'absolute', right: 0, top: 0, bottom: 0, width: '4%', backgroundColor: ENDZONE, borderLeftWidth: 2, borderLeftColor: 'rgba(255,255,255,0.45)' }} />
        <View style={{ position: 'absolute', left: 0, top: 0, bottom: 0, width: '4%', backgroundColor: ENDZONE, borderRightWidth: 2, borderRightColor: 'rgba(255,255,255,0.45)' }} />

        {/* Midfield, so the eye has an anchor. */}
        <View style={{ position: 'absolute', left: '50%', top: 0, bottom: 0, width: 1, backgroundColor: 'rgba(255,255,255,0.34)' }} />

        {/* The line to gain. */}
        {marker != null && (
          <View style={{ position: 'absolute', left: pct(marker), top: 0, bottom: 0, width: 2, backgroundColor: colors.gold }} />
        )}

        {/* The ball's path. On a kick, the flight out and the return back. */}
        {from != null && to != null && (
          <>
            {landed != null && (
              <View
                style={{
                  position: 'absolute',
                  left: pct(Math.min(from, landed)),
                  width: pct(Math.abs(landed - from)),
                  top: H / 2 - 9,
                  height: 3,
                  borderRadius: 2,
                  backgroundColor: 'rgba(255,255,255,0.5)',
                }}
              />
            )}
            <View
              style={{
                position: 'absolute',
                left: pct(Math.min(landed ?? from, to)),
                width: pct(Math.abs(to - (landed ?? from))),
                top: H / 2 - 3,
                height: 6,
                borderRadius: 3,
                backgroundColor: pathColor,
                opacity: 0.95,
              }}
            />
            {/* The snap. */}
            <View
              style={{
                position: 'absolute',
                left: pct(from),
                top: H / 2 - 13,
                marginLeft: -1,
                width: 2,
                height: 26,
                backgroundColor: 'rgba(255,255,255,0.85)',
              }}
            />
            {/* Where it ended. */}
            <View
              style={{
                position: 'absolute',
                left: pct(to),
                top: H / 2 - 7,
                marginLeft: -7,
                width: 14,
                height: 14,
                borderRadius: 7,
                backgroundColor: pathColor,
                borderWidth: 2,
                borderColor: 'rgba(11,19,30,0.55)',
              }}
            />
          </>
        )}

        {from == null && (
          <Text
            style={{
              position: 'absolute',
              alignSelf: 'center',
              width: '100%',
              textAlign: 'center',
              top: H / 2 - 9,
              fontFamily: FONT,
              color: 'rgba(255,255,255,0.6)',
              fontSize: 12,
            }}
          >
            No field position for this play
          </Text>
        )}
      </View>

      {/* What the colours mean, said once rather than guessed at. */}
      <View style={{ flexDirection: 'row', justifyContent: 'center', gap: 14, marginTop: 8, flexWrap: 'wrap' }}>
        <Key color="rgba(255,255,255,0.85)" label="Snap" />
        {!isKick && <Key color={colors.gold} label="Line to gain" />}
        {isKick ? (
          <>
            <Key color="rgba(255,255,255,0.5)" label="Kick" />
            <Key color={pathColor} label="Return" />
          </>
        ) : (
          <Key color={pathColor} label={play.turnover ? 'Turnover' : play.scoring ? 'Score' : gained ? 'Gain' : 'No gain'} />
        )}
      </View>
    </View>
  );
}

function Key({ color, label }: { color: string; label: string }) {
  return (
    <View style={{ flexDirection: 'row', alignItems: 'center', gap: 5 }}>
      <View style={{ width: 9, height: 9, borderRadius: 2, backgroundColor: color }} />
      <Text style={{ fontFamily: FONT, color: colors.muted, fontSize: 11 }}>{label}</Text>
    </View>
  );
}
