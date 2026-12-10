import { FONT } from '@/components/typography';
import { plural } from '@/lib/multi/project';
import { Stack, useLocalSearchParams } from 'expo-router';
import { useMemo } from 'react';
import { ScrollView, Text, View } from 'react-native';
import { pts, SPhoto, SportGate, StatusTag, useSportBundle } from '@/components/sport/common';
import { SNewsCard } from '@/components/sport/SNewsCard';
import { Card, colors, H2, Screen, styles } from '@/components/ui';
import { weekValue } from '@/lib/multi/engine';
import { creditLine, usePhotoCredits } from '@/lib/multi/credits';

function fmt(v: number | undefined, key: string): string {
  if (v == null || !Number.isFinite(v)) return '–';
  if (key === 'savePct') return v.toFixed(3).replace(/^0/, '');
  if (key === 'avg' || key === 'ops') return v.toFixed(3).replace(/^0/, '');
  if (key === 'era' || key === 'whip') return v.toFixed(2);
  if (key === 'ip') return v.toFixed(1);
  return Math.abs(v) >= 100 || Number.isInteger(v) ? String(Math.round(v)) : v.toFixed(1);
}

/** A player in any sport other than the NFL: projection, stats and news. */
export default function SportPlayerScreen() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const { sport, data, error, refresh, byId, valued } = useSportBundle();
  const credits = usePhotoCredits(sport?.id);
  const p = byId.get(id);
  const news = useMemo(() => (data && p ? data.news.filter((n) => n.playerIds.includes(p.id)) : []), [data, p]);
  const vor = valued.find((v) => v.player.id === id)?.vor;
  const alt = p && sport.altPositions?.includes(p.pos);
  const cols = (alt ? sport.altStatColumns : sport.statColumns) ?? [];
  const inSeason = data?.phase === 'in season';

  return (
    <Screen>
      <Stack.Screen options={{ title: p?.name ?? 'Player' }} />
      <SportGate data={data} error={error} refresh={() => refresh(true)}>
        {() =>
          !p ? (
            <Text style={[styles.muted, { padding: 20 }]}>This player isn't in the {sport.name} player pool right now.</Text>
          ) : (
            <ScrollView contentContainerStyle={{ padding: 14, paddingBottom: 40 }}>
              <Card style={{ flexDirection: 'row', alignItems: 'center' }}>
                <SPhoto player={p} sport={sport} size={72} />
                <View style={{ flex: 1, marginLeft: 12 }}>
                  <View style={styles.row}>
                    <Text style={{ fontFamily: FONT, fontSize: 22, fontWeight: '900', color: colors.text, flexShrink: 1 }}>{p.name}</Text>
                    <StatusTag player={p} />
                  </View>
                  <Text style={styles.muted}>
                    {p.positions.join('/')} · {p.team ?? 'Free agent'}{p.age ? ` · ${p.age} yrs` : ''}
                  </Text>
                  {p.photo && credits[p.photo] && (
                    // CC-BY and CC-BY-SA both require the photographer's name and the
                    // licence, so this line is a condition of showing the picture at all.
                    <Text style={{ fontFamily: FONT, color: colors.muted, fontSize: 10 }} accessibilityLabel={creditLine(credits[p.photo])}>
                      {creditLine(credits[p.photo])}
                    </Text>
                  )}
                  <Text style={[styles.muted, { marginTop: 2 }]}>#{p.rank} overall · {p.pos}{p.posRank}{p.owned != null ? ` · ${p.owned}% owned in FPL` : ''}</Text>
                </View>
              </Card>

              {p.status && (
                <Card style={{ borderColor: p.availability === 0 ? colors.danger : colors.warn }}>
                  <Text style={[styles.text, { fontFamily: FONT, fontWeight: '800' }]}>{p.status}{p.injury ? `: ${p.injury}` : ''}</Text>
                  <Text style={styles.muted}>{Math.round(p.availability * 100)}% chance to play this {inSeason ? (sport.periodLabel === 'match' ? 'round' : 'week') : 'season opener'} in our projection.</Text>
                </Card>
              )}

              <Card>
                <H2>Fantasy Scout projection</H2>
                <View style={{ flexDirection: 'row', gap: 8, marginBottom: 8 }}>
                  {[
                    inSeason ? { label: 'This week', value: pts(weekValue(p)), sub: p.week.games ? `${p.week.games} ${p.week.games === 1 ? sport.periodLabel : plural(sport.periodLabel)}` : 'no games' } : null,
                    { label: `Per ${sport.periodLabel}`, value: pts(p.projPerGame), sub: `${pts(p.fppg)} this season` },
                    { label: inSeason ? 'Rest of season' : 'Next season', value: p.ros.toLocaleString(), sub: vor != null ? `${vor >= 0 ? '+' : ''}${Math.round(vor)} over replacement` : '' },
                  ]
                    .filter((x): x is { label: string; value: string; sub: string } => !!x)
                    .map((t) => (
                      <View key={t.label} style={{ flex: 1, backgroundColor: colors.cardAlt, borderRadius: 12, padding: 10 }}>
                        <Text style={{ fontFamily: FONT, color: colors.muted, fontSize: 12, fontWeight: '700' }}>{t.label}</Text>
                        <Text style={{ fontFamily: FONT, fontSize: 22, fontWeight: '900', color: colors.text }}>{t.value}</Text>
                        <Text style={{ fontFamily: FONT, color: colors.muted, fontSize: 11 }}>{t.sub}</Text>
                      </View>
                    ))}
                </View>
                {inSeason && p.week.opp.length > 0 && <Text style={styles.text}>This week: {p.week.opp.join(', ')}</Text>}
                {!!p.note && <Text style={[styles.muted, { marginTop: 4 }]}>{p.note}.</Text>}
                {p.recent != null && <Text style={[styles.muted, { marginTop: 2 }]}>Last two weeks: {pts(p.recent)} pts per {sport.periodLabel}.</Text>}
              </Card>

              <Card>
                <H2>{data!.season} stats</H2>
                <ScrollView horizontal showsHorizontalScrollIndicator={false}>
                  <View>
                    <View style={[styles.row, { borderBottomWidth: 1, borderBottomColor: colors.border, paddingBottom: 6 }]}>
                      <Text style={[styles.muted, { width: 70 }]} />
                      {cols.map(([, label]) => (
                        <Text key={label} style={{ fontFamily: FONT, width: 52, textAlign: 'right', fontWeight: '700', color: colors.muted, fontSize: 12 }}>{label}</Text>
                      ))}
                    </View>
                    {(['Total', `Per ${sport.periodLabel}`] as const).map((row, ri) => (
                      <View key={row} style={[styles.row, { paddingVertical: 6 }]}>
                        <Text style={{ fontFamily: FONT, width: 70, color: colors.muted, fontSize: 12, fontWeight: '700' }}>{row}</Text>
                        {cols.map(([key]) => {
                          const isRate = ['avg', 'ops', 'era', 'whip', 'savePct', 'fgPct', 'ftPct'].includes(key);
                          const v = key === 'gp' || key === 'app' ? (ri === 0 ? p.gp : undefined) : isRate ? (ri === 0 ? p.perGame[key] : undefined) : key === 'ip' ? (ri === 0 ? p.perGame.ip : (p.perGame.outs ?? 0) / 3) : ri === 0 ? (p.totals[key] ?? (p.perGame[key] != null ? p.perGame[key] * p.gp : undefined)) : p.perGame[key];
                          return (
                            <Text key={key} style={{ fontFamily: FONT, width: 52, textAlign: 'right', color: colors.text, fontWeight: '600' }}>{fmt(v, key)}</Text>
                          );
                        })}
                      </View>
                    ))}
                  </View>
                </ScrollView>
                <Text style={[styles.muted, { marginTop: 6 }]}>{p.gp} {plural(sport.periodLabel)} played · {pts(p.fppg)} fantasy points per {sport.periodLabel}</Text>
              </Card>

              <H2>News</H2>
              <View style={{ backgroundColor: colors.card, borderRadius: 14, borderWidth: 1, borderColor: colors.border, overflow: 'hidden' }}>
                {news.map((n) => (
                  <SNewsCard key={n.id} item={n} byId={byId} hidePlayerId={p.id} />
                ))}
                {!news.length && <Text style={[styles.muted, { padding: 14 }]}>No recent articles mention {p.name}.</Text>}
              </View>
            </ScrollView>
          )
        }
      </SportGate>
    </Screen>
  );
}
