import { router } from 'expo-router';
import { useState } from 'react';
import { Pressable, ScrollView, Text, TextInput, View } from 'react-native';
import { Button, Card, Chip, colors, H2, Screen, styles } from '@/components/ui';
import {
  formatLabel, isSuperflex, presetFromRec, PRESET_LABELS, slotsFromRosterPositions, STANDARD_SLOTS, SUPERFLEX_SLOTS,
} from '@/lib/scoring';
import { findUser, getUserLeagues, type SleeperLeague } from '@/lib/sleeper';
import { useData } from '@/lib/store';
import type { ScoringPreset } from '@/lib/types';

const TEAM_COUNTS = [8, 10, 12, 14, 16];

export function LeagueView() {
  const { settings, setSettings, nfl, newsStatus } = useData();
  const [username, setUsername] = useState('');
  const [leagues, setLeagues] = useState<SleeperLeague[] | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const manual = settings.leagueId === null;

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

  async function lookUp() {
    if (!username.trim()) return;
    setBusy(true);
    setError(null);
    setLeagues(null);
    try {
      const user = await findUser(username);
      const seasons = [...new Set([nfl?.league_season, nfl?.season].filter((s): s is string => !!s))];
      if (seasons.length === 0) seasons.push(String(new Date().getFullYear()));
      const all = (await Promise.all(seasons.map((s) => getUserLeagues(user.user_id, s)))).flat();
      const unique = [...new Map(all.map((l) => [l.league_id, l])).values()];
      setLeagues(unique);
      if (unique.length === 0) setError(`No ${seasons.join(' or ')} leagues found for ${user.display_name}.`);
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Lookup failed.');
    } finally {
      setBusy(false);
    }
  }

  function importLeague(l: SleeperLeague) {
    setSettings({
      name: l.name,
      leagueId: l.league_id,
      teams: l.total_rosters || 12,
      slots: slotsFromRosterPositions(l.roster_positions ?? []),
      scoringPreset: presetFromRec(l.scoring_settings?.rec),
      customScoring: l.scoring_settings ?? null,
    });
  }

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

        <Card>
          <H2>Import from Sleeper</H2>
          <Text style={[styles.muted, { marginBottom: 10 }]}>
            Uses your league's exact scoring, roster spots and team count. No password needed.
          </Text>
          <TextInput
            value={username}
            onChangeText={setUsername}
            placeholder="Sleeper username"
            placeholderTextColor={colors.muted}
            autoCapitalize="none"
            autoCorrect={false}
            onSubmitEditing={lookUp}
            returnKeyType="search"
            style={[styles.input, { marginBottom: 10 }]}
          />
          <Button label="Find my leagues" onPress={lookUp} loading={busy} disabled={!username.trim()} />
          {error && <Text style={[styles.muted, { color: colors.danger, marginTop: 10 }]}>{error}</Text>}
          {leagues?.map((l) => {
            const active = settings.leagueId === l.league_id;
            return (
              <Pressable
                key={l.league_id}
                onPress={() => importLeague(l)}
                accessibilityRole="button"
                style={{
                  marginTop: 10,
                  padding: 12,
                  borderRadius: 12,
                  borderWidth: 1,
                  borderColor: active ? colors.accent : colors.border,
                  backgroundColor: colors.cardAlt,
                }}
              >
                <Text style={[styles.text, { fontWeight: '700' }]}>{l.name}</Text>
                <Text style={styles.muted}>
                  {l.season} · {l.total_rosters} teams · {PRESET_LABELS[presetFromRec(l.scoring_settings?.rec)]}
                  {l.roster_positions?.includes('SUPER_FLEX') ? ' · Superflex' : ''}
                  {active ? '  ✓ In use' : ''}
                </Text>
              </Pressable>
            );
          })}
        </Card>

        <Card>
          <H2>Or set it up yourself</H2>
          <Text style={[styles.muted, { marginBottom: 8 }]}>For ESPN, Yahoo or any other league.</Text>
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

        <Text style={[styles.muted, { textAlign: 'center', marginVertical: 8 }]}>
          ESPN and Yahoo league import are coming in a later version.
        </Text>

        <Pressable onPress={() => router.navigate({ pathname: '/team', params: { view: 'report', t: String(Date.now()) } })} accessibilityRole="button">
          <Card style={{ borderColor: colors.accentDim }}>
            <H2>Report Card</H2>
            <Text style={styles.muted}>Sync your team from Sleeper or ESPN, or paste your roster from Yahoo, NFL, CBS or any site, and get graded.</Text>
          </Card>
        </Pressable>

        <Card>
          <H2>News sources</H2>
          <Text style={[styles.muted, { marginBottom: 8 }]}>Headlines are matched to players automatically every 15 minutes.</Text>
          {newsStatus.length === 0 && <Text style={styles.muted}>Not checked yet.</Text>}
          {newsStatus.map((s) => (
            <View key={s.source.id} style={[styles.row, { paddingVertical: 4 }]}>
              <Text style={{ width: 22, color: s.ok ? colors.accent : colors.danger }}>{s.ok ? '✓' : '✗'}</Text>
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
