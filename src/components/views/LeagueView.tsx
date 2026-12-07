import { router } from 'expo-router';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { useEffect, useState } from 'react';
import { Pressable, ScrollView, Text, View } from 'react-native';
import { FONT } from '@/components/typography';
import { Card, Chip, colors, H2, Screen, styles } from '@/components/ui';
import {
  formatLabel, isSuperflex, PRESET_LABELS, STANDARD_SLOTS, SUPERFLEX_SLOTS,
} from '@/lib/scoring';
import { useData } from '@/lib/store';
import type { ScoringPreset } from '@/lib/types';

/** Every league size a real draft uses, 4 through 16. */
const TEAM_COUNTS = Array.from({ length: 13 }, (_, i) => i + 4);

export function LeagueView() {
  const { settings, setSettings, newsStatus } = useData();

  const manual = settings.leagueId === null;
  const [connected, setConnected] = useState<string | null>(null);
  useEffect(() => {
    AsyncStorage.getItem('my-team-v1')
      .then((raw) => {
        const t = raw ? (JSON.parse(raw) as { source: string; teamName?: string; platform?: string }) : null;
        if (!t) return setConnected(null);
        const where = { sleeper: 'Sleeper', espn: 'ESPN', fantrax: 'Fantrax', draft: 'Sleeper draft' }[t.source] ?? 'Pasted roster';
        setConnected(`${t.teamName ?? 'My team'} · ${where}`);
      })
      .catch(() => setConnected(null));
  }, []);

  const setPreset = (scoringPreset: ScoringPreset) =>
    setSettings({ ...settings, scoringPreset, customScoring: null, leagueId: null, name: 'Custom setup' });
  const setTeams = (teams: number) => setSettings({ ...settings, teams, leagueId: null, customScoring: null, name: 'Custom setup' });
  const setSuperflex = (on: boolean) =>
    setSettings({
      ...settings,
      slots: { ...(on ? SUPERFLEX_SLOTS : STANDARD_SLOTS) },
      leagueId: null,
      customScoring: null,
      name: 'Custom setup',
    });



  return (
    <Screen>
      <ScrollView contentContainerStyle={{ padding: 14 }} keyboardShouldPersistTaps="handled">
        <Card style={{ borderColor: colors.accentDim }}>
          <Text style={styles.muted}>Rankings and mock drafts use</Text>
          <Text style={[styles.h2, { marginTop: 4 }]}>{settings.name}</Text>
          <Text style={[styles.text, { color: colors.accent }]}>{formatLabel(settings)}</Text>
          <Text style={[styles.muted, { marginTop: 6 }]}>
            Lineup:{' '}
            {Object.entries(settings.slots)
              .filter(([k]) => k !== 'BN')
              .map(([k, v]) => `${v} ${k.replace('_', ' ')}`)
              .join(', ')}
            {settings.slots.BN ? ` + ${settings.slots.BN} bench` : ''}
          </Text>
        </Card>

        <Pressable onPress={() => router.navigate({ pathname: '/team', params: { view: 'report', t: String(Date.now()) } })} accessibilityRole="button">
          <Card style={{ borderColor: colors.accent, borderWidth: 1.5 }}>
            <H2>{connected ? 'Your league' : 'Connect your league'}</H2>
            <Text style={styles.muted}>
              {connected
                ? `${connected}. Tap to see your report card or switch leagues.`
                : 'Sleeper, ESPN, Fantrax, Yahoo, NFL Fantasy, CBS, Fleaflicker, MyFantasyLeague and more. Your scoring, roster spots and team come with it.'}
            </Text>
          </Card>
        </Pressable>

        <Card>
          <H2>Or set it up yourself</H2>
          <Text style={[styles.muted, { marginBottom: 8 }]}>If your league isn't connected, pick its format here.</Text>
          <Text style={[styles.text, { marginBottom: 8 }]}>Scoring</Text>
          <View style={[styles.row, { flexWrap: 'wrap' }]}>
            {(Object.keys(PRESET_LABELS) as ScoringPreset[]).map((p) => (
              <Chip key={p} label={PRESET_LABELS[p]} active={manual && settings.scoringPreset === p} onPress={() => setPreset(p)} />
            ))}
          </View>
          <Text style={[styles.text, { marginVertical: 8 }]}>Teams</Text>
          <View style={[styles.row, { flexWrap: 'wrap' }]}>
            {TEAM_COUNTS.map((n) => (
              <Chip key={n} label={String(n)} active={manual && settings.teams === n} onPress={() => setTeams(n)} />
            ))}
          </View>
          <Text style={[styles.text, { marginVertical: 8 }]}>Lineup</Text>
          <View style={[styles.row, { flexWrap: 'wrap' }]}>
            <Chip label="1 QB" active={manual && !isSuperflex(settings)} onPress={() => setSuperflex(false)} />
            <Chip label="Superflex" active={manual && isSuperflex(settings)} onPress={() => setSuperflex(true)} />
          </View>
        </Card>

        <Card>
          <H2>News sources</H2>
          <Text style={[styles.muted, { marginBottom: 8 }]}>Headlines are matched to players automatically every 15 minutes.</Text>
          {newsStatus.length === 0 && <Text style={styles.muted}>Not checked yet.</Text>}
          {newsStatus.map((s) => (
            <View key={s.source.id} style={[styles.row, { paddingVertical: 4 }]}>
              <Text style={{ fontFamily: FONT, width: 22, color: s.ok ? colors.accent : colors.danger }}>{s.ok ? '✓' : '✗'}</Text>
              <Text style={[styles.text, { flex: 1 }]}>{s.source.name}</Text>
              <Text style={styles.muted}>{s.ok ? `${s.count} stories` : 'unavailable'}</Text>
            </View>
          ))}
          <Text style={[styles.muted, { marginTop: 8 }]}>
            Draft ADP from Fantasy Football Calculator. Trending data from Sleeper.
          </Text>
        </Card>
      </ScrollView>
    </Screen>
  );
}
