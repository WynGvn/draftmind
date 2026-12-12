import { Stack, useLocalSearchParams } from 'expo-router';
import { useEffect, useMemo, useState } from 'react';
import { Pressable, ScrollView, Text, View } from 'react-native';
import FieldPlay from '@/components/FieldPlay';
import { FONT } from '@/components/typography';
import { Card, colors, radius, Screen, styles } from '@/components/ui';
import { drives, playSummary, situation, type GameMeta, type Play } from '@/lib/playByPlay';
import { staticJson } from '@/lib/staticData';

interface GameFile extends GameMeta {
  plays: Play[];
}

const QUARTER = (q: number): string => (q >= 5 ? 'OT' : `Q${q}`);

/**
 * A game, walked through play by play.
 *
 * The field sits at the top and stays there; tapping a play below draws it. That is the
 * whole interaction, and it is deliberately the whole interaction — the point is to see
 * where the ball went, which takes one tap, not a set of controls to learn.
 */
export default function GameScreen() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const [file, setFile] = useState<GameFile | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [selected, setSelected] = useState(0);

  useEffect(() => {
    let live = true;
    if (!id) return;
    staticJson<GameFile>(`pbp/${id}.json`)
      .then((f) => live && setFile(f))
      .catch(() => live && setError("Couldn't load that game."));
    return () => { live = false; };
  }, [id]);

  // Only plays that are football: the data also carries timeouts and quarter markers.
  const plays = useMemo(() => (file?.plays ?? []).filter((p) => p.kind && p.kind !== 'no_play'), [file]);
  const grouped = useMemo(() => drives(plays), [plays]);
  const current = plays[Math.min(selected, Math.max(0, plays.length - 1))];

  const step = (by: number) => setSelected((s) => Math.max(0, Math.min(plays.length - 1, s + by)));

  return (
    <Screen>
      <Stack.Screen options={{ title: file ? `${file.away} at ${file.home}` : 'Game' }} />

      {error && <Text style={[styles.muted, { padding: 20, textAlign: 'center' }]}>{error}</Text>}
      {!file && !error && <Text style={[styles.muted, { padding: 20, textAlign: 'center' }]}>Loading…</Text>}

      {file && current && (
        <>
          {/* The field, pinned above the list. */}
          <View style={{ padding: 14, paddingBottom: 10, borderBottomWidth: 1, borderBottomColor: colors.border }}>
            <View style={{ flexDirection: 'row', justifyContent: 'space-between', marginBottom: 8 }}>
              <Text style={{ fontFamily: FONT, color: colors.text, fontWeight: '800' }}>
                {file.away} {file.awayScore ?? '–'} · {file.home} {file.homeScore ?? '–'}
              </Text>
              <Text style={{ fontFamily: FONT, color: colors.muted, fontSize: 12 }}>
                Play {selected + 1} of {plays.length}
              </Text>
            </View>

            <FieldPlay play={current} />

            <Text style={{ fontFamily: FONT, color: colors.text, fontWeight: '800', fontSize: 15, marginTop: 12 }}>
              {playSummary(current)}
            </Text>
            <Text style={{ fontFamily: FONT, color: colors.muted, fontSize: 12, marginTop: 3 }}>
              {QUARTER(current.qtr)} {current.clock} · {current.team ?? ''}
              {situation(current, file.home, file.away) ? ` · ${situation(current, file.home, file.away)}` : ''}
            </Text>

            <View style={{ flexDirection: 'row', gap: 8, marginTop: 10 }}>
              <StepButton label="‹ Previous" onPress={() => step(-1)} disabled={selected === 0} />
              <StepButton label="Next ›" onPress={() => step(1)} disabled={selected >= plays.length - 1} />
            </View>
          </View>

          {/* Every play, in drives. */}
          <ScrollView contentContainerStyle={{ padding: 14, paddingBottom: 40 }}>
            {grouped.map((drive, d) => {
              const first = plays.indexOf(drive.plays[0]);
              return (
                <View key={d} style={{ marginBottom: 14 }}>
                  <Text style={{ fontFamily: FONT, color: colors.muted, fontWeight: '800', fontSize: 12, marginBottom: 6, marginLeft: 4 }}>
                    {drive.team ?? 'Drive'} · {drive.plays.length} play{drive.plays.length === 1 ? '' : 's'}
                  </Text>
                  <Card style={{ padding: 0, overflow: 'hidden' }}>
                    {drive.plays.map((play, i) => {
                      const index = first + i;
                      const active = index === selected;
                      return (
                        <Pressable
                          key={play.id}
                          onPress={() => setSelected(index)}
                          style={{
                            paddingVertical: 11,
                            paddingHorizontal: 13,
                            borderTopWidth: i === 0 ? 0 : 1,
                            borderTopColor: colors.border,
                            backgroundColor: active ? colors.accentWash : 'transparent',
                            borderLeftWidth: 3,
                            borderLeftColor: active ? colors.accent : 'transparent',
                          }}
                        >
                          <Text
                            style={{
                              fontFamily: FONT,
                              color: active ? colors.text : colors.textSoft,
                              fontWeight: active ? '800' : '600',
                              fontSize: 14,
                            }}
                          >
                            {playSummary(play)}
                          </Text>
                          <Text style={{ fontFamily: FONT, color: colors.muted, fontSize: 11, marginTop: 2 }}>
                            {QUARTER(play.qtr)} {play.clock}
                            {situation(play, file.home, file.away) ? ` · ${situation(play, file.home, file.away)}` : ''}
                          </Text>
                          {active && play.text ? (
                            <Text style={{ fontFamily: FONT, color: colors.muted, fontSize: 12, marginTop: 6, lineHeight: 17 }}>
                              {play.text}
                            </Text>
                          ) : null}
                        </Pressable>
                      );
                    })}
                  </Card>
                </View>
              );
            })}

            <Text style={[styles.muted, { fontSize: 11, lineHeight: 17, marginTop: 4, textAlign: 'center' }]}>
              Plays from nflverse, CC BY 4.0. Published after games finish, so this is a replay rather than a live
              feed.
            </Text>
          </ScrollView>
        </>
      )}
    </Screen>
  );
}

function StepButton({ label, onPress, disabled }: { label: string; onPress: () => void; disabled: boolean }) {
  return (
    <Pressable
      onPress={onPress}
      disabled={disabled}
      style={{
        flex: 1,
        paddingVertical: 9,
        borderRadius: radius.sm,
        borderWidth: 1,
        borderColor: disabled ? colors.border : colors.accentDim,
        backgroundColor: disabled ? 'transparent' : colors.accentWash,
        alignItems: 'center',
        opacity: disabled ? 0.45 : 1,
      }}
    >
      <Text style={{ fontFamily: FONT, color: disabled ? colors.muted : colors.accent, fontWeight: '800', fontSize: 13 }}>
        {label}
      </Text>
    </Pressable>
  );
}
