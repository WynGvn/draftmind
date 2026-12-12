import { Link, Stack } from 'expo-router';
import { useEffect, useState } from 'react';
import { Pressable, ScrollView, Text, View } from 'react-native';
import { FONT } from '@/components/typography';
import { Card, colors, H2, Screen, styles } from '@/components/ui';
import type { GameMeta } from '@/lib/playByPlay';
import { staticJson } from '@/lib/staticData';

interface IndexFile {
  generatedAt: string;
  season: number;
  games: GameMeta[];
}

const dayOf = (iso: string | null): string => {
  if (!iso) return '';
  const d = new Date(`${iso}T12:00:00Z`);
  return Number.isNaN(d.getTime()) ? '' : d.toLocaleDateString(undefined, { weekday: 'short', month: 'short', day: 'numeric' });
};

/** Every game of the last two weeks, newest first, each one openable play by play. */
export default function GamesScreen() {
  const [file, setFile] = useState<IndexFile | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    let live = true;
    staticJson<IndexFile>('pbp-index.json')
      .then((f) => live && setFile(f))
      .catch(() => live && setError('No games published yet.'));
    return () => { live = false; };
  }, []);

  const weeks = [...new Set((file?.games ?? []).map((g) => g.week))].sort((a, b) => b - a);

  return (
    <Screen>
      <Stack.Screen options={{ title: 'Game replays' }} />
      <ScrollView contentContainerStyle={{ padding: 14, paddingBottom: 40 }}>
        {error && <Text style={[styles.muted, { padding: 20, textAlign: 'center' }]}>{error}</Text>}
        {!file && !error && <Text style={[styles.muted, { padding: 20, textAlign: 'center' }]}>Loading…</Text>}

        {file && (
          <Card>
            <H2>Play by play</H2>
            <Text style={[styles.text, { marginTop: 6, lineHeight: 20 }]}>
              Open a game to walk through it play by play, with the ball drawn on the field.
            </Text>
            <Text style={[styles.muted, { marginTop: 8, fontSize: 12, lineHeight: 18 }]}>
              These are replays, not live. Plays appear a few hours after a game finishes, not while it is being
              played.
            </Text>
          </Card>
        )}

        {weeks.map((week) => (
          <View key={week} style={{ marginTop: 16 }}>
            <Text style={{ fontFamily: FONT, color: colors.muted, fontWeight: '800', marginBottom: 8, marginLeft: 4 }}>
              Week {week}
            </Text>
            <Card style={{ padding: 0, overflow: 'hidden' }}>
              {(file?.games ?? [])
                .filter((g) => g.week === week)
                .map((g, i) => (
                  <Link key={g.id} href={`/game/${g.id}`} asChild>
                    <Pressable
                      style={{
                        paddingVertical: 13,
                        paddingHorizontal: 14,
                        borderTopWidth: i === 0 ? 0 : 1,
                        borderTopColor: colors.border,
                      }}
                    >
                      <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' }}>
                        <Text style={{ fontFamily: FONT, color: colors.text, fontWeight: '800', fontSize: 15 }}>
                          {g.away} at {g.home}
                        </Text>
                        <Text style={{ fontFamily: FONT, color: colors.textSoft, fontWeight: '700' }}>
                          {g.awayScore ?? '–'} – {g.homeScore ?? '–'}
                        </Text>
                      </View>
                      <Text style={{ fontFamily: FONT, color: colors.muted, fontSize: 12, marginTop: 3 }}>
                        {dayOf(g.date)}
                      </Text>
                    </Pressable>
                  </Link>
                ))}
            </Card>
          </View>
        ))}
      </ScrollView>
    </Screen>
  );
}
