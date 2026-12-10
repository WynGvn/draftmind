import { useEffect, useState } from 'react';
import { Pressable, RefreshControl, ScrollView, Text, View } from 'react-native';
import { FONT } from '@/components/typography';
import { Card, colors, LoadingState, Screen, styles } from '@/components/ui';
import { formatAmerican, profitOnHundred, type GameOdds, type OddsData } from '@/lib/odds';
import { staticJson } from '@/lib/staticData';

/**
 * The betting board.
 *
 * Two rules hold this screen together.
 *
 * The first is that it reports and stops. No pick is flagged, nothing is rated, and the
 * market is never set beside Fantasy Scout's own projections — a book prices these with
 * staff, live money and better data than this app has, and dressing a disagreement up as
 * an edge tells somebody something untrue about their own money.
 *
 * The second is that a price has to be readable. "-230" is a trade convention, not a
 * number most people can act on, so every price here is shown as a chance and a payout
 * as well: how likely the market thinks it is, and what a hundred pounds gets back. The
 * bar is the fastest of the three to read and so it is the one that carries the row.
 *
 * Blue throughout, never the app's emerald. Emerald means Fantasy Scout worked a number
 * out; blue means somebody else is charging it. Nothing on this screen is ours.
 */
export default function BetsScreen() {
  const [data, setData] = useState<OddsData | null>(null);
  const [loading, setLoading] = useState(true);
  const [failed, setFailed] = useState(false);
  const [explain, setExplain] = useState(false);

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
        contentContainerStyle={{ padding: 14, paddingBottom: 32 }}
        refreshControl={<RefreshControl refreshing={loading} onRefresh={load} tintColor={colors.market} />}
      >
        <View style={{ marginBottom: 14 }}>
          <Text style={[styles.h1, { marginBottom: 4 }]}>What the market is charging</Text>
          <Text style={styles.muted}>
            Week {data?.week ?? ''}, priced by {data?.sources.join(' and ') ?? 'the books'}
            {data?.generatedAt ? `, updated ${timeAgo(data.generatedAt)}` : ''}
          </Text>
          <Pressable onPress={() => setExplain((v) => !v)} hitSlop={8} style={{ marginTop: 10 }}>
            <Text style={{ fontFamily: FONT, color: colors.market, fontWeight: '600' }}>
              {explain ? 'Hide the explainer' : 'How to read a line'}
            </Text>
          </Pressable>
          {explain && (
            <Card style={{ marginTop: 10, borderColor: colors.marketDim }}>
              <Explainer />
            </Card>
          )}
        </View>

        {failed && (
          <Card>
            <Text style={[styles.text, { color: colors.warn }]}>
              This week's lines aren't loading. Pull down to try again.
            </Text>
          </Card>
        )}

        {data?.games.map((game) => <GameBoard key={game.id} game={game} />)}

        {!!data?.kalshi.length && <KalshiCard markets={data.kalshi} />}

        <Text style={[styles.muted, { marginTop: 10, textAlign: 'center', fontSize: 11, lineHeight: 16 }]}>
          Information only, for adults where betting is legal.{'\n'}
          Fantasy Scout does not recommend bets and has no edge over the books.
        </Text>
      </ScrollView>
    </Screen>
  );
}

function Explainer() {
  const rows: [string, string][] = [
    ['The spread', 'Points the favourite gives away. MIN −4.5 wins the bet only by 5 or more.'],
    ['The chance', "What the price implies, with the book's cut removed so the two sides total 100."],
    ['The payout', 'What $100 staked returns in profit if the bet lands.'],
    ['The total', 'Both teams’ points added together. You bet whether the real number lands over or under.'],
    ['The cost', "How much more than certainty the two prices add up to. It is the book's margin, and you pay it either way."],
  ];
  return (
    <View>
      {rows.map(([term, meaning], i) => (
        <View key={term} style={{ marginBottom: i === rows.length - 1 ? 0 : 10 }}>
          <Text style={{ fontFamily: FONT, color: colors.text, fontWeight: '700', marginBottom: 2 }}>{term}</Text>
          <Text style={[styles.muted, { lineHeight: 19 }]}>{meaning}</Text>
        </View>
      ))}
    </View>
  );
}

function GameBoard({ game }: { game: GameOdds }) {
  const kickoff = game.kickoff ? new Date(game.kickoff) : null;
  // Favourite first: it is the way a board is read and the way people talk about a game.
  const teams = [...game.teams].sort((a, b) => (b.winChance ?? 0) - (a.winChance ?? 0));
  return (
    <Card style={{ paddingHorizontal: 0, overflow: 'hidden' }}>
      <View style={{ paddingHorizontal: 14, paddingBottom: 10 }}>
        <Text style={{ fontFamily: FONT, color: colors.text, fontSize: 19, fontWeight: '800' }}>{game.name}</Text>
        <Text style={styles.muted}>
          {kickoff
            ? kickoff.toLocaleString(undefined, { weekday: 'short', hour: 'numeric', minute: '2-digit' })
            : game.status}
        </Text>
      </View>

      {teams.map((team, i) => {
        const favored = game.favorite === team.abbr && game.spread != null;
        const spread = game.spread == null ? null : favored ? -game.spread : game.spread;
        const profit = profitOnHundred(team.moneyLine);
        const pct = team.winChance != null ? Math.round(team.winChance * 100) : null;
        return (
          <View
            key={team.abbr}
            style={{
              paddingHorizontal: 14,
              paddingVertical: 11,
              borderTopWidth: 1,
              borderTopColor: colors.border,
              backgroundColor: i === 0 ? colors.marketWash : undefined,
            }}
          >
            <View style={[styles.row, { justifyContent: 'space-between', alignItems: 'baseline' }]}>
              <Text style={{ fontFamily: FONT, color: colors.text, fontSize: 17, fontWeight: '800' }}>
                {team.abbr}
                {spread != null && (
                  <Text style={{ color: colors.textSoft, fontWeight: '600' }}>
                    {'  '}
                    {spread > 0 ? `+${spread}` : spread}
                  </Text>
                )}
              </Text>
              <Text
                style={{
                  fontFamily: FONT, fontSize: 19, fontWeight: '800',
                  color: i === 0 ? colors.market : colors.textSoft,
                  fontVariant: ['tabular-nums'],
                }}
              >
                {pct != null ? `${pct}%` : '–'}
              </Text>
            </View>

            {pct != null && (
              <View style={{ height: 6, borderRadius: 3, backgroundColor: colors.track, marginTop: 7, overflow: 'hidden' }}>
                <View
                  style={{
                    width: `${pct}%`, height: '100%', borderRadius: 3,
                    backgroundColor: i === 0 ? colors.market : colors.marketDim,
                  }}
                />
              </View>
            )}

            <View style={[styles.row, { justifyContent: 'space-between', marginTop: 6 }]}>
              <Text style={styles.muted}>
                {team.home ? 'Home' : 'Away'}
                {team.record ? `, ${team.record}` : ''}
              </Text>
              {profit != null && (
                <Text style={[styles.muted, { fontVariant: ['tabular-nums'] }]}>
                  {formatAmerican(team.moneyLine)} — $100 wins ${Math.round(profit)}
                </Text>
              )}
            </View>
          </View>
        );
      })}

      <View
        style={[
          styles.row,
          {
            justifyContent: 'space-between', alignItems: 'center',
            paddingHorizontal: 14, paddingTop: 11, paddingBottom: 2,
            borderTopWidth: 1, borderTopColor: colors.border,
          },
        ]}
      >
        <View>
          {game.total != null ? (
            <>
              <Text style={{ fontFamily: FONT, color: colors.text, fontWeight: '700', fontVariant: ['tabular-nums'] }}>
                Total {game.total}
              </Text>
              <Text style={styles.muted}>
                over {formatAmerican(game.totalOdds.over)} · under {formatAmerican(game.totalOdds.under)}
              </Text>
            </>
          ) : (
            <Text style={styles.muted}>No total posted</Text>
          )}
        </View>
        {game.hold != null && (
          <View style={{ alignItems: 'flex-end' }}>
            <Text style={{ fontFamily: FONT, color: colors.gold, fontWeight: '700', fontVariant: ['tabular-nums'] }}>
              {game.hold.toFixed(1)}%
            </Text>
            <Text style={styles.muted}>costs to bet</Text>
          </View>
        )}
      </View>
    </Card>
  );
}

function KalshiCard({ markets }: { markets: OddsData['kalshi'] }) {
  return (
    <Card>
      <Text style={[styles.h2, { marginBottom: 2 }]}>Kalshi</Text>
      <Text style={[styles.muted, { marginBottom: 12, lineHeight: 19 }]}>
        An exchange rather than a book: people trade against each other and a winning contract pays 100¢, so the price
        in cents is the chance the market is giving it. The margin is far thinner than a sportsbook's.
      </Text>
      {markets.slice(0, 16).map((m, i) => (
        <View
          key={m.ticker}
          style={{ paddingVertical: 9, borderTopWidth: i === 0 ? 0 : 1, borderTopColor: colors.border }}
        >
          <View style={[styles.row, { justifyContent: 'space-between', alignItems: 'baseline' }]}>
            <Text style={[styles.text, { flex: 1, marginRight: 12 }]} numberOfLines={1}>{m.title}</Text>
            <Text
              style={{ fontFamily: FONT, color: colors.market, fontSize: 16, fontWeight: '800', fontVariant: ['tabular-nums'] }}
            >
              {m.yesPrice}¢
            </Text>
          </View>
          <View style={{ height: 4, borderRadius: 2, backgroundColor: colors.track, marginTop: 6, overflow: 'hidden' }}>
            <View style={{ width: `${m.yesPrice ?? 0}%`, height: '100%', backgroundColor: colors.marketDim }} />
          </View>
        </View>
      ))}
    </Card>
  );
}

/** "20 minutes ago" beats a timestamp with seconds in it. */
function timeAgo(iso: string): string {
  const mins = Math.round((Date.now() - new Date(iso).getTime()) / 60000);
  if (!Number.isFinite(mins) || mins < 0) return 'just now';
  if (mins < 2) return 'just now';
  if (mins < 60) return `${mins} minutes ago`;
  const hours = Math.round(mins / 60);
  if (hours < 24) return hours === 1 ? 'an hour ago' : `${hours} hours ago`;
  return new Date(iso).toLocaleDateString(undefined, { month: 'short', day: 'numeric' });
}
