import { Stack } from 'expo-router';
import { useEffect, useState } from 'react';
import { ScrollView, Text, View } from 'react-native';
import { FONT } from '@/components/typography';
import { Card, colors, H2, Screen, styles } from '@/components/ui';
import type { Source, SourceScore, WeekScore } from '@/lib/accuracy';
import { staticJson } from '@/lib/staticData';

interface AccuracyFile {
  generatedAt: string;
  season: number;
  pending: number | null;
  overall: Partial<Record<Source, SourceScore>>;
  weeks: WeekScore[];
}

const LABEL: Record<Source, string> = { model: 'Fantasy Scout', espn: 'ESPN', sleeper: 'Sleeper' };
/**
 * ESPN is still listed because weeks scored before December 2026 hold its numbers, and
 * a chart that silently dropped them would misrepresent those weeks rather than tidy
 * them. Nothing produces an ESPN line any more, so recent weeks simply have none.
 */
const ORDER: Source[] = ['model', 'espn', 'sleeper'];

/** One source's average miss, drawn as a bar so three of them can be compared at a glance. */
function Bar({ source, score, worst }: { source: Source; score: SourceScore; worst: number }) {
  const mine = source === 'model';
  return (
    <View style={{ marginTop: 10 }}>
      <View style={[styles.row, { justifyContent: 'space-between', marginBottom: 4 }]}>
        <Text style={{ fontFamily: FONT, color: mine ? colors.text : colors.muted, fontWeight: mine ? '800' : '600' }}>
          {LABEL[source]}
        </Text>
        <Text style={{ fontFamily: FONT, color: mine ? colors.accent : colors.muted, fontWeight: '800' }}>
          {score.mae.toFixed(1)} pts
        </Text>
      </View>
      <View style={{ height: 8, borderRadius: 4, backgroundColor: colors.border, overflow: 'hidden' }}>
        <View
          style={{
            width: `${Math.max(4, Math.min(100, (score.mae / (worst || 1)) * 100))}%`,
            height: 8,
            backgroundColor: mine ? colors.accent : colors.muted,
          }}
        />
      </View>
    </View>
  );
}

/**
 * How close the projections have been.
 *
 * Published whether or not it flatters the model. A projection nobody checks is a
 * guess with a decimal point on it, and a manager deciding who to start deserves to
 * know how much to trust the number he is being shown.
 */
export default function AccuracyScreen() {
  const [file, setFile] = useState<AccuracyFile | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    let live = true;
    staticJson<AccuracyFile>('accuracy.json')
      .then((f) => live && setFile(f))
      .catch(() => live && setError('No accuracy record published yet.'));
    return () => { live = false; };
  }, []);

  const weeks = file?.weeks ?? [];
  const overall = file?.overall ?? {};
  const worst = Math.max(...ORDER.map((s) => overall[s]?.mae ?? 0), 0.1);
  const model = overall.model;

  return (
    <Screen>
      <Stack.Screen options={{ title: 'Projection accuracy' }} />
      <ScrollView contentContainerStyle={{ padding: 14, paddingBottom: 40 }}>
        {error && <Text style={[styles.muted, { padding: 20, textAlign: 'center' }]}>{error}</Text>}
        {!file && !error && <Text style={[styles.muted, { padding: 20, textAlign: 'center' }]}>Loading…</Text>}

        {file && weeks.length === 0 && (
          <Card>
            <H2>Nothing scored yet</H2>
            <Text style={[styles.text, { marginTop: 8, lineHeight: 20 }]}>
              Projections are recorded before each week kicks off and graded once the games finish.
              {file.pending ? ` Week ${file.pending} is being tracked now.` : ''}
            </Text>
          </Card>
        )}

        {model && (
          <Card>
            <H2>Typical miss, last {weeks.length} week{weeks.length === 1 ? '' : 's'}</H2>
            <Text style={[styles.muted, { marginTop: 4 }]}>
              Average points between the projection and what the player actually scored. Lower is better.
            </Text>
            {ORDER.map((s) => overall[s] && <Bar key={s} source={s} score={overall[s]!} worst={worst} />)}
            <Text style={[styles.muted, { marginTop: 12, fontSize: 12, lineHeight: 18 }]}>
              Measured over {model.n.toLocaleString()} player-weeks, counting only players a source projected for at
              least 5 points — the ones somebody might actually start. A player who didn't play counts as zero.
            </Text>
          </Card>
        )}

        {model && (
          <Card>
            <H2>Running high or low</H2>
            <Text style={[styles.text, { marginTop: 6, lineHeight: 20 }]}>
              {Math.abs(model.bias) < 0.3
                ? 'Fantasy Scout is projecting about even overall — its misses go both ways rather than leaning one way.'
                : model.bias > 0
                  ? `Fantasy Scout is projecting about ${model.bias.toFixed(1)} points too high per starter. Expect the numbers to flatter a little.`
                  : `Fantasy Scout is projecting about ${Math.abs(model.bias).toFixed(1)} points too low per starter. Expect the numbers to be a little pessimistic.`}
            </Text>
          </Card>
        )}

        {weeks.length > 0 && (
          <Card>
            <H2>Week by week</H2>
            {weeks.map((w) => (
              <View key={`${w.season}-${w.week}`} style={{ paddingVertical: 8, borderBottomWidth: 1, borderBottomColor: colors.border }}>
                <View style={[styles.row, { justifyContent: 'space-between' }]}>
                  <Text style={{ fontFamily: FONT, color: colors.text, fontWeight: '700' }}>Week {w.week}</Text>
                  <Text style={{ fontFamily: FONT, color: colors.accent, fontWeight: '800' }}>
                    {w.overall.model ? `${w.overall.model.mae.toFixed(1)} pts off` : '–'}
                  </Text>
                </View>
                <Text style={styles.muted}>
                  {ORDER.filter((s) => s !== 'model' && w.overall[s])
                    .map((s) => `${LABEL[s]} ${w.overall[s]!.mae.toFixed(1)}`)
                    .join(' · ') || `${w.n} starters`}
                </Text>
                {w.modelCloserThan.espn != null && (
                  <Text style={[styles.muted, { fontSize: 12 }]}>
                    Closer than ESPN on {Math.round(w.modelCloserThan.espn * 100)}% of players
                  </Text>
                )}
              </View>
            ))}
          </Card>
        )}

        {weeks[0] && Object.keys(weeks[0].byPos).length > 0 && (
          <Card>
            <H2>By position, week {weeks[0].week}</H2>
            {Object.entries(weeks[0].byPos)
              .filter(([, row]) => row.model)
              .sort((a, b) => (b[1].model?.mae ?? 0) - (a[1].model?.mae ?? 0))
              .map(([pos, row]) => (
                <View key={pos} style={[styles.row, { justifyContent: 'space-between', paddingVertical: 6 }]}>
                  <Text style={{ fontFamily: FONT, color: colors.text, fontWeight: '700' }}>{pos}</Text>
                  <Text style={styles.muted}>
                    {row.model!.mae.toFixed(1)} pts off · {row.model!.n} player{row.model!.n === 1 ? '' : 's'}
                  </Text>
                </View>
              ))}
            <Text style={[styles.muted, { marginTop: 8, fontSize: 12, lineHeight: 18 }]}>
              Quarterbacks and running backs score more points than kickers, so they are harder to pin down in
              absolute terms. Compare a position against the other sources, not against another position.
            </Text>
          </Card>
        )}
      </ScrollView>
    </Screen>
  );
}
