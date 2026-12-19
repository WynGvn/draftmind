import { useEffect, useState } from 'react';
import { ActivityIndicator, Pressable, Text, View } from 'react-native';
import { FONT } from '@/components/typography';
import { colors, radius, styles } from '@/components/ui';
import { canScan, onPastedImage, pickImage, readImageText } from '@/lib/ocr';
import { scanRoster, type Candidate } from '@/lib/ocrRoster';

/**
 * Take a screenshot of a team and turn it into a list of players.
 *
 * Typing out fifteen names is the reason people give up on entering their roster, and
 * everyone already has the screenshot. What comes back is read back to them to confirm:
 * reading from a picture goes wrong in ways typing does not, and a roster that is
 * quietly one man wrong produces advice that is wrong all week.
 */
export default function RosterScan({
  pool,
  onFound,
  label = 'Scan a screenshot',
}: {
  pool: Candidate[];
  onFound: (ids: string[]) => void;
  label?: string;
}) {
  const [busy, setBusy] = useState(false);
  const [problem, setProblem] = useState<string | null>(null);
  const [missed, setMissed] = useState<string[]>([]);

  const handle = async (dataUrl: string) => {
    setBusy(true);
    setProblem(null);
    setMissed([]);
    const text = await readImageText(dataUrl);
    setBusy(false);
    if (text === null) {
      setProblem("Couldn't start the screenshot reader. Check your connection, or paste the names as text instead.");
      return;
    }
    const { ids, unmatched } = scanRoster(text, pool);
    if (!ids.length) {
      setProblem("No players found in that image. A screenshot of your roster list works best — team names and scores can confuse it.");
      return;
    }
    setMissed(unmatched.slice(0, 4));
    onFound(ids);
  };

  useEffect(() => onPastedImage(handle), [pool]);

  if (!canScan()) return null;

  return (
    <View style={{ marginTop: 10 }}>
      <Pressable
        onPress={async () => {
          const img = await pickImage();
          if (img) await handle(img);
        }}
        disabled={busy}
        accessibilityRole="button"
        style={{
          paddingVertical: 12,
          borderRadius: radius.sm,
          borderWidth: 1,
          borderColor: colors.accentDim,
          backgroundColor: colors.accentWash,
          alignItems: 'center',
          opacity: busy ? 0.6 : 1,
        }}
      >
        {busy ? (
          <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8 }}>
            <ActivityIndicator size="small" color={colors.accent} />
            <Text style={{ fontFamily: FONT, color: colors.accent, fontWeight: '800', fontSize: 14 }}>
              Reading the screenshot…
            </Text>
          </View>
        ) : (
          <Text style={{ fontFamily: FONT, color: colors.accent, fontWeight: '800', fontSize: 14 }}>{label}</Text>
        )}
      </Pressable>
      <Text style={[styles.muted, { fontSize: 12, marginTop: 6, lineHeight: 17 }]}>
        Pick a screenshot of your roster, or paste one straight onto this screen. It is read on your phone and
        never uploaded anywhere.
      </Text>

      {problem && (
        <Text style={{ fontFamily: FONT, color: colors.danger, fontSize: 12, marginTop: 8, lineHeight: 17 }}>
          {problem}
        </Text>
      )}
      {missed.length > 0 && (
        <Text style={[styles.muted, { fontSize: 12, marginTop: 8, lineHeight: 17 }]}>
          Couldn&apos;t place: {missed.join(', ')}. Add those by hand if they are yours.
        </Text>
      )}
    </View>
  );
}
