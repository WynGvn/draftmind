import { Stack, useLocalSearchParams } from 'expo-router';
import { useMemo } from 'react';
import { Pressable, ScrollView, Text, View } from 'react-native';
import { FONT } from '@/components/typography';
import { GradeBadge, VERDICT_COLORS } from '@/components/MatchupBadge';
import { NewsCard, openArticle } from '@/components/NewsCard';
import LiveScore from '@/components/LiveScore';
import { Card, colors, H2, InjuryTag, PosBadge, Screen, styles } from '@/components/ui';
import { timeAgo } from '@/lib/newsParse';
import { moreLinks, NEWS_SOURCES } from '@/lib/newsSources';
import { formatLabel, pointsFor } from '@/lib/scoring';
import { useLiveWeek } from '@/lib/liveScore';
import { weekToShow } from '@/lib/liveWeek';
import { useData } from '@/lib/store';
import type { StatLine } from '@/lib/types';

const STAT_LABELS: [string, string][] = [
  ['gp', 'Games'],
  ['pass_att', 'Pass att'],
  ['pass_yd', 'Pass yds'],
  ['pass_td', 'Pass TD'],
  ['pass_int', 'INT'],
  ['rush_att', 'Rush att'],
  ['rush_yd', 'Rush yds'],
  ['rush_td', 'Rush TD'],
  ['rec_tgt', 'Targets'],
  ['rec', 'Rec'],
  ['rec_yd', 'Rec yds'],
  ['rec_td', 'Rec TD'],
  ['fgm', 'FG made'],
  ['xpm', 'XP made'],
  ['sack', 'Sacks'],
  ['int', 'INT'],
  ['def_td', 'Def TD'],
];

export default function PlayerScreen() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const { players, byId, ranked, settings, stats, sleeperProjections, seasonPoints, model, nfl, newsByPlayer, newsStatus, newsLoading, matchups, startSitResults, playerNotes, sleeperRos, horizon, byesFor } = useData();
  const byes = byesFor(id);
  const scouting = playerNotes?.players[id];
  const matchup = matchups?.available ? matchups.players[id] : undefined;
  const ss = startSitResults.get(id);
  const articles = newsByPlayer.get(id) ?? [];
  const sourcesWorking = newsStatus.filter((s) => s.ok).length;
  const mine = model.get(id);
  const inSeason = nfl?.season_type === 'regular' || nfl?.season_type === 'post';
  const player = players[id];
  const rankedPlayer = byId.get(id);

  // Which week's score belongs at the top, decided from the schedule, then fetched.
  // The heading names that week, so "Week 13" before he plays and "Week 14" once he
  // does — the number and the label can never disagree.
  const season = matchups?.season ?? (nfl ? Number(nfl.season) : null);
  const games = useMemo(
    () => (matchups?.schedule ?? []).map((g) => ({ ...g, season: season ?? 0, spread: null, total: null })),
    [matchups, season],
  );
  const currentWeek = matchups?.week ?? (nfl ? Number(nfl.week) : null);
  const candidate =
    season != null && currentWeek != null && games.length
      ? weekToShow(games, player?.team ?? null, season, currentWeek)
      : null;
  const { points: livePoints, updatedAt } = useLiveWeek(
    season,
    candidate?.week ?? null,
    candidate?.state === 'live',
  );
  const score = candidate ? { ...candidate, points: livePoints?.get(id) ?? null } : null;

  if (!player) {
    return (
      <Screen style={{ padding: 20 }}>
        <Text style={styles.muted}>Player not found.</Text>
      </Screen>
    );
  }

  const overall = rankedPlayer ? ranked.indexOf(rankedPlayer) + 1 : null;
  const posRank = rankedPlayer ? ranked.filter((p) => p.pos === player.pos).indexOf(rankedPlayer) + 1 : null;

  return (
    <Screen>
      <Stack.Screen options={{ title: player.name }} />
      <ScrollView contentContainerStyle={{ padding: 14 }}>
        <Card>
          <View style={styles.row}>
            <PosBadge pos={player.pos} />
            <Text style={[styles.h2, { marginLeft: 10, marginBottom: 0, flexShrink: 1 }]}>{player.name}</Text>
            <InjuryTag status={player.injury} />
          </View>
          <Text style={[styles.muted, { marginTop: 8 }]}>
            {[
              player.team ?? 'Free agent',
              player.age ? `${player.age} years old` : null,
              player.exp !== null ? (player.exp === 0 ? 'Rookie' : `${player.exp} yrs exp`) : null,
              player.depth ? `Depth chart #${player.depth}` : null,
            ]
              .filter(Boolean)
              .join(' · ')}
          </Text>
          {score && <LiveScore score={score} updatedAt={updatedAt} />}
          {player.injuryNotes && <Text style={[styles.text, { color: colors.warn, marginTop: 8 }]}>Injury: {player.injuryNotes}</Text>}
          {byes.length > 0 && (
            <Text style={[styles.text, { color: colors.gold, marginTop: 8, fontFamily: FONT, fontWeight: '700' }]}>
              No game in {byes.length === 1 ? `Week ${byes[0]}` : `Weeks ${byes.join(', ')}`}
              {horizon === 'ros' ? ' — counted against his rest-of-season total.' : '.'}
            </Text>
          )}
          {player.update && (
            <Pressable
              onPress={() => openArticle(player.update!.url)}
              accessibilityRole="link"
              style={{ marginTop: 10, padding: 10, borderRadius: 10, backgroundColor: (player.update.playing ? colors.good : colors.danger) + '18' }}
            >
              <Text style={{ fontFamily: FONT, color: player.update.playing ? colors.good : colors.danger, fontWeight: '800' }}>
                {player.update.playing ? 'Expected to play' : 'Ruled out'} (was listed {player.update.listed})
              </Text>
              <Text style={[styles.text, { marginTop: 2 }]}>{player.update.text}</Text>
              <Text style={styles.muted}>
                {player.update.source} · {timeAgo(player.update.at)} · Tap to read
              </Text>
            </Pressable>
          )}
        </Card>

        {matchup && (
          <Card>
            <View style={[styles.row, { marginBottom: 8 }]}>
              <GradeBadge grade={matchup.grade} />
              <View style={{ flex: 1, marginLeft: 10 }}>
                <Text style={[styles.h2, { marginBottom: 0 }]}>
                  Week {matchups?.week} matchup: {matchup.home ? 'vs' : '@'} {matchup.opp}
                </Text>
                {ss && (
                  <Text style={styles.muted}>
                    <Text style={{ fontFamily: FONT, color: VERDICT_COLORS[ss.verdict], fontWeight: '800' }}>{ss.verdict}</Text>
                    {ss.adjusted > 0 ? ` · ${ss.adjusted.toFixed(1)} pts after matchup · ${player.pos}${ss.posRank}` : ''}
                  </Text>
                )}
              </View>
            </View>
            {matchup.reasons.map((r) => (
              <Text key={r} style={[styles.text, { marginTop: 6, lineHeight: 21 }]}>• {r}</Text>
            ))}
            {matchup.cb && (
              <Text style={[styles.muted, { marginTop: 8 }]}>
                Cornerback matchups are estimated from depth-chart alignment; some teams move their top corner to follow the best receiver.
              </Text>
            )}
          </Card>
        )}

        {!!scouting?.notes.length && (
          <Card>
            <H2>The read</H2>
            <Text style={[styles.muted, { marginBottom: 8 }]}>From his {playerNotes?.season} game log, updated hourly.</Text>
            {scouting.notes.map((note) => (
              <View key={note} style={{ flexDirection: 'row', marginBottom: 7 }}>
                <View style={{ width: 3, borderRadius: 2, backgroundColor: colors.accent, marginRight: 9, marginTop: 3, marginBottom: 1 }} />
                <Text style={[styles.text, { flex: 1, lineHeight: 21 }]}>{note}</Text>
              </View>
            ))}
          </Card>
        )}

        {!!scouting?.games.length && <PprCard games={scouting.games} total={scouting.total} season={playerNotes!.season} />}

        <Card style={{ paddingHorizontal: 0, paddingBottom: 4 }}>
          <View style={{ paddingHorizontal: 14 }}>
            <H2>Latest news</H2>
            <Text style={[styles.muted, { marginBottom: 4 }]}>
              {newsLoading && articles.length === 0
                ? 'Checking news sources…'
                : articles.length
                  ? `${articles.length} article${articles.length === 1 ? '' : 's'} from ${sourcesWorking} of ${NEWS_SOURCES.length} sources. Tap to read.`
                  : `No recent articles mention ${player.name} in ${sourcesWorking} news sources.`}
            </Text>
          </View>
          {articles.slice(0, 15).map((item) => (
            <NewsCard key={item.id} item={item} players={players} hidePlayerId={id} />
          ))}
          <View style={[styles.row, { flexWrap: 'wrap', paddingHorizontal: 14, paddingTop: 10 }]}>
            <Text style={[styles.muted, { marginRight: 6, marginBottom: 8 }]}>More on:</Text>
            {moreLinks(player.name).map((l) => (
              <Pressable
                key={l.label}
                onPress={() => openArticle(l.url)}
                accessibilityRole="link"
                style={{ borderWidth: 1, borderColor: colors.border, borderRadius: 999, paddingHorizontal: 10, paddingVertical: 4, marginRight: 6, marginBottom: 8 }}
              >
                <Text style={{ fontFamily: FONT, color: colors.info, fontSize: 13, fontWeight: '600' }}>{l.label} ↗</Text>
              </Pressable>
            ))}
          </View>
        </Card>

        <Card>
          <H2>Draft outlook</H2>
          <Text style={styles.muted}>{formatLabel(settings)}</Text>
          <View style={[styles.row, { marginTop: 12, justifyContent: 'space-between' }]}>
            <Big label="Projected pts" value={rankedPlayer ? rankedPlayer.proj.toFixed(0) : '–'} />
            <Big label="Value vs. replacement" value={rankedPlayer ? `${rankedPlayer.vor > 0 ? '+' : ''}${rankedPlayer.vor.toFixed(0)}` : '–'} />
            <Big label="Rank" value={overall ? `#${overall}` : '–'} sub={posRank ? `${player.pos}${posRank}` : undefined} />
          </View>
        </Card>

        {mine && (
          <Card style={{ borderColor: colors.accentDim }}>
            <H2>Fantasy Scout projection</H2>
            <View style={[styles.row, { marginTop: 4, justifyContent: 'space-between' }]}>
              {inSeason && <Big label={`Week ${nfl?.week}`} value={pointsFor(mine.week, settings).toFixed(1)} />}
              <Big label="Per game" value={pointsFor(mine.perGame, settings).toFixed(1)} />
              <Big label={`Rest of season (${mine.expectedGames} g)`} value={pointsFor(mine.season, settings).toFixed(0)} />
            </View>
            {mine.notes.length > 0 && (
              <View style={{ marginTop: 12 }}>
                <Text style={[styles.text, { fontFamily: FONT, fontWeight: '700', marginBottom: 4 }]}>Why</Text>
                {mine.notes.map((note) => (
                  <Text key={note} style={[styles.muted, { marginBottom: 3 }]}>• {note}</Text>
                ))}
              </View>
            )}
            <View style={{ marginTop: 10 }}>
              <Text style={[styles.text, { fontFamily: FONT, fontWeight: '700', marginBottom: 4 }]}>The other opinions</Text>
              {sleeperRos?.lines[id] ? (
                <Text style={[styles.muted, { marginBottom: 2 }]}>
                  • Sleeper: {pointsFor(sleeperRos.lines[id], settings).toFixed(0)} pts over the weeks left, from their weekly projections.
                </Text>
              ) : sleeperProjections?.lines[id] ? (
                <Text style={[styles.muted, { marginBottom: 2 }]}>
                  • Sleeper: {pointsFor(sleeperProjections.lines[id], settings).toFixed(0)} pts for the {sleeperProjections.season} season.
                </Text>
              ) : null}
              <Text style={[styles.muted, { marginTop: 4, fontSize: 11 }]}>
                The board averages these with the Fantasy Scout number rather than trusting either one.
              </Text>
            </View>
          </Card>
        )}
        {mine && <StatCard title="Projected per game" line={mine.perGame} points={pointsFor(mine.perGame, settings)} />}
        {stats && stats.lines[id] && (
          <StatCard title={`${stats.season} season`} line={stats.lines[id]} points={seasonPoints(id)} />
        )}
        {!mine && sleeperProjections?.lines[id] && (
          <StatCard
            title={`Sleeper ${sleeperProjections.season} projection`}
            line={sleeperProjections.lines[id]}
            points={pointsFor(sleeperProjections.lines[id], settings)}
          />
        )}
      </ScrollView>
    </Screen>
  );
}

/**
 * What he has actually scored, week by week, in standard PPR.
 *
 * Standard PPR regardless of the user's own scoring: it is the common currency people
 * quote at each other, so a number here can be compared with any ranking page. The
 * league-specific total is on the season card below.
 */
function PprCard({ games, total, season }: { games: [number, number][]; total: number; season: number }) {
  const best = games.reduce((m, [, p]) => Math.max(m, p), 0);
  const perGame = games.length ? total / games.length : 0;
  const scale = Math.max(best, 1);
  return (
    <Card>
      <H2>Fantasy points scored</H2>
      <Text style={[styles.muted, { marginBottom: 10 }]}>{season} season, standard PPR</Text>
      <View style={[styles.row, { justifyContent: 'space-between', marginBottom: 14 }]}>
        <Big label="Total" value={total.toFixed(1)} />
        <Big label="Per game" value={perGame.toFixed(1)} />
        <Big label="Best week" value={best.toFixed(1)} />
        <Big label="Games" value={String(games.length)} />
      </View>
      <View style={{ flexDirection: 'row', alignItems: 'flex-end', height: 76 }}>
        {games.map(([week, pts]) => (
          <View key={week} style={{ flex: 1, alignItems: 'center', marginHorizontal: 1 }}>
            <Text style={{ fontFamily: FONT, color: colors.muted, fontSize: 9, marginBottom: 2, fontVariant: ['tabular-nums'] }}>
              {pts >= 10 ? Math.round(pts) : pts.toFixed(1)}
            </Text>
            <View
              accessibilityLabel={`Week ${week}: ${pts.toFixed(1)} points`}
              style={{
                width: '100%',
                height: Math.max(2, (pts / scale) * 48),
                borderRadius: 2,
                backgroundColor: pts >= 18 ? colors.gold : pts >= 10 ? colors.accent : colors.accentDim,
              }}
            />
            <Text style={{ fontFamily: FONT, color: colors.muted, fontSize: 9, marginTop: 3, fontVariant: ['tabular-nums'] }}>{week}</Text>
          </View>
        ))}
      </View>
      <Text style={[styles.muted, { marginTop: 6, fontSize: 11 }]}>Week number along the bottom. Gold is 18 points or more.</Text>
    </Card>
  );
}

function Big({ label, value, sub }: { label: string; value: string; sub?: string }) {
  return (
    <View style={{ alignItems: 'center', flex: 1 }}>
      <Text style={{ fontFamily: FONT, color: colors.text, fontSize: 24, fontWeight: '800' }}>{value}</Text>
      {sub && <Text style={{ fontFamily: FONT, color: colors.accent, fontWeight: '700' }}>{sub}</Text>}
      <Text style={[styles.muted, { textAlign: 'center' }]}>{label}</Text>
    </View>
  );
}

function StatCard({ title, line, points }: { title: string; line: StatLine; points: number }) {
  const rows = STAT_LABELS.filter(([k]) => line[k]);
  return (
    <Card>
      <H2>{title}</H2>
      <Text style={[styles.text, { fontFamily: FONT, color: colors.accent, fontWeight: '700', marginBottom: 8 }]}>
        {points.toFixed(1)} fantasy pts
      </Text>
      <View style={{ flexDirection: 'row', flexWrap: 'wrap' }}>
        {rows.map(([k, label]) => (
          <View key={k} style={{ width: '33%', paddingVertical: 6 }}>
            <Text style={[styles.text, { fontFamily: FONT, fontWeight: '700' }]}>{Math.round(line[k] * 10) / 10}</Text>
            <Text style={styles.muted}>{label}</Text>
          </View>
        ))}
      </View>
    </Card>
  );
}
