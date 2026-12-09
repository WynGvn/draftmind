import { useEffect, useState } from 'react';
import { RefreshControl, ScrollView, Text, View } from 'react-native';
import { FONT } from '@/components/typography';
import { Card, colors, H2, LoadingState, Metric, Screen, styles } from '@/components/ui';
import { formatAmerican, type GameOdds, type OddsData } from '@/lib/odds';
import { staticJson } from '@/lib/staticData';

/**
 * The betting board.
 *
 * It reports the market and converts it to probabilities. It does not pick anything, and
 * it deliberately does not compare the lines with the app's own projections: a sportsbook
 * prices these with staff, live money and better data than this app has, and dressing a
 * free-data disagreement up as an edge would be telling people something untrue about
 * their chances with their own money.
 *
 * What it does do that a book's own app will not is quote the hold on every game — the
 * amount by which the two prices add up to more than certainty, which is the cost of
 * placing the bet at all.
 */
export default function BetsScreen() {
  const [data, setData] = useState<OddsData | null>(null);
  const [loading, setLoading] = useState(true);
  const [failed, setFailed] = useState(false);

  const load = () => {
    setLoading(true);
    staticJson<OddsData>('odds.json')
      .then((d) => {
        setData(d);
        setFailed(false);
      })
      .catch(() => setFailed(true))
      .finally(() => setLoading(false));
  };
  useEffect(load, []);

  if (loading && !data) return <LoadingState message="Loading this week's lines…" />;

  return (
    <Screen>
      <ScrollView
        contentContainerStyle={{ padding: 14 }}
        refreshControl={<RefreshControl refreshing={loading} onRefresh={load} tintColor={colors.gold} />}
      >
        <Card style={{ borderColor: colors.gold + '55' }}>
          <H2>Week {data?.week ?? ''} betting board</H2>
          <Text style={styles.muted}>
            {data?.sources.join(' · ') ?? 'Odds'}
            {data?.generatedAt ? ` · updated ${new Date(data.generatedAt).toLocaleString()}` : ''}
          </Text>
          <Text style={[styles.text, { marginTop: 10, lineHeight: 21 }]}>
            These are the market's prices, converted to the chances they imply. Fantasy Scout does not pick bets and
            does not claim an edge over the books — they price these with better data than this app has.
          </Text>
          <Text style={[styles.muted, { marginTop: 8 }]}>
            The hold on each game is the amount the two prices add up to over certainty. It is what the book charges
            you to bet, and it comes out of your side whichever way the game goes.
          </Text>
        </Card>

        {failed && (
          <Card>
            <Text style={[styles.text, { color: colors.warn }]}>
              This week's lines aren't available right now. Pull down to try again.
            </Text>
          </Card>
        )}

        {data?.games.map((game) => <GameCard key={game.id} game={game} />)}

        {!!data?.kalshi.length && (
          <Card>
            <H2>Kalshi</H2>
            <Text style={[styles.muted, { marginBottom: 10 }]}>
              A regulated exchange rather than a sportsbook: a contract pays 100¢ if it happens, so the price in cents
              is the probability the market is charging. The margin is far thinner than a book's.
            </Text>
            {data.kalshi.slice(0, 20).map((m) => (
              <View key={m.ticker} style={[styles.row, { justifyContent: 'space-between', paddingVertical: 7, borderBottomWidth: 1, borderBottomColor: colors.border }]}>
                <Text style={[styles.text, { flex: 1, marginRight: 10 }]} numberOfLines={2}>{m.title}</Text>
                <Metric value={m.yesPrice != null ? `${Math.round(m.yesPrice)}¢` : '–'} unit="yes" size="sm" />
              </View>
            ))}
          </Card>
        )}

        <Text style={[styles.muted, { marginTop: 6, marginBottom: 24, textAlign: 'center', fontSize: 11 }]}>
          Information only, for adults where betting is legal. Nothing here is a recommendation to place a bet.
        </Text>
      </ScrollView>
    </Screen>
  );
}

function GameCard({ game }: { game: GameOdds }) {
  const kickoff = game.kickoff ? new Date(game.kickoff) : null;
  return (
    <Card>
      <View style={[styles.row, { justifyContent: 'space-between', marginBottom: 2 }]}>
        <Text style={[styles.h2, { marginBottom: 0 }]}>{game.name}</Text>
        {game.hold != null && (
          <Text style={{ fontFamily: FONT, color: colors.gold, fontSize: 12, fontWeight: '700' }}>
            {game.hold.toFixed(1)}% hold
          </Text>
        )}
      </View>
      <Text style={[styles.muted, { marginBottom: 10 }]}>
        {kickoff ? kickoff.toLocaleString(undefined, { weekday: 'short', hour: 'numeric', minute: '2-digit' }) : game.status}
        {game.provider ? ` · ${game.provider}` : ''}
      </Text>

      {game.teams.map((team) => (
        <View
          key={team.abbr}
          style={[styles.row, { justifyContent: 'space-between', paddingVertical: 6, borderBottomWidth: 1, borderBottomColor: colors.border }]}
        >
          <View style={{ flex: 1 }}>
            <Text style={[styles.text, { fontFamily: FONT, fontWeight: '700' }]}>
              {team.abbr}
              {game.favorite === team.abbr && game.spread != null ? ` −${game.spread}` : ''}
            </Text>
            <Text style={styles.muted}>
              {team.home ? 'Home' : 'Away'}
              {team.record ? ` · ${team.record}` : ''}
            </Text>
          </View>
          <Metric value={formatAmerican(team.moneyLine)} unit="money" size="sm" />
          <View style={{ width: 14 }} />
          <Metric
            value={team.winChance != null ? `${Math.round(team.winChance * 100)}%` : '–'}
            unit="to win"
            size="sm"
            tone={team.winChance == null ? 'dim' : 'default'}
          />
        </View>
      ))}

      {game.total != null && (
        <View style={[styles.row, { justifyContent: 'space-between', paddingTop: 10 }]}>
          <Text style={[styles.text, { fontFamily: FONT, fontWeight: '700' }]}>Total {game.total}</Text>
          <Text style={styles.muted}>
            Over {formatAmerican(game.totalOdds.over)} · Under {formatAmerican(game.totalOdds.under)}
          </Text>
        </View>
      )}
      {game.hold != null && (
        <Text style={[styles.muted, { marginTop: 8, fontSize: 11 }]}>
          Win chances have the {game.hold.toFixed(1)}% margin taken out, so they add to 100. The prices beside them do
          not.
        </Text>
      )}
    </Card>
  );
}
