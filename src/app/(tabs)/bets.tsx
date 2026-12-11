import { useCallback, useEffect, useState } from 'react';
import { Pressable, RefreshControl, ScrollView, Text, View } from 'react-native';
import { FONT } from '@/components/typography';
import { Card, colors, LoadingState, Screen, styles } from '@/components/ui';
import { formatAmerican, profitOnHundred, type GameOdds, type OddsData } from '@/lib/odds';
import { useSport } from '@/lib/sportContext';
import { SPORTS } from '@/lib/sports';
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
  const { sport } = useSport();
  const [data, setData] = useState<OddsData | null>(null);
  const [loading, setLoading] = useState(true);
  const [missing, setMissing] = useState(false);
  const [explain, setExplain] = useState(false);
  /** Set when the boards are switched off deliberately, rather than simply unpriced. */
  const [offReason, setOffReason] = useState<string | null>(null);
  const leagueName = sport ? (SPORTS[sport]?.name ?? sport) : 'this league';

  // Each league has its own board. Reading one shared file is how the NBA's Betting tab
  // came to show football.
  const load = useCallback(() => {
    if (!sport) return;
    setLoading(true);
    setData(null);
    staticJson<OddsData>(`odds-${sport}.json`)
      .then((d) => {
        setData(d);
        setMissing(false);
      })
      .catch(() => setMissing(true))
      .finally(() => setLoading(false));
    // Why there is no board matters: "nobody is pricing these games" is a different
    // thing from "we are not allowed to republish the prices", and saying the first
    // when the second is true would be a lie told by an empty state.
    staticJson<{ disabled?: string }>('odds-index.json')
      .then((i) => setOffReason(i.disabled ?? null))
      .catch(() => setOffReason(null));
  }, [sport]);
  useEffect(load, [load]);

  if (loading && !data) return <LoadingState message={`Loading ${leagueName} lines…`} />;

  // No file means no games priced. Say so plainly rather than showing an empty board;
  // the tab itself is normally hidden in this case, so this is the belt to that braces.
  if (missing || (data && !data.games.length)) {
    return (
      <Screen>
        <View style={{ padding: 24, paddingTop: 48 }}>
          <Text style={[styles.h2, { marginBottom: 8 }]}>
            {offReason ? 'The odds board is off' : `No ${leagueName} betting right now`}
          </Text>
          <Text style={[styles.muted, { lineHeight: 21 }]}>
            {offReason
              ? 'Fantasy Scout showed prices collected from other companies\u2019 feeds, and their terms do not allow those prices to be passed on to you. Rather than keep doing it, the board is switched off until there is a source that permits it.'
              : `Nobody is pricing ${leagueName} games at the moment — usually because the season is over or has not started. The board comes back when the fixtures do.`}
          </Text>
        </View>
      </Screen>
    );
  }

  return (
    <Screen>
      <ScrollView
        contentContainerStyle={{ padding: 14, paddingBottom: 32 }}
        refreshControl={<RefreshControl refreshing={loading} onRefresh={load} tintColor={colors.market} />}
      >
        <View style={{ marginBottom: 14 }}>
          <Text style={[styles.h1, { marginBottom: 4 }]}>What the market is charging</Text>
          <Text style={styles.muted}>
            {data?.sportName ?? leagueName}
            {data?.week ? `, week ${data.week}` : ''}, priced by {data?.sources.join(' and ') ?? 'the books'}
            {data?.generatedAt ? `, updated ${timeAgo(data.generatedAt)}` : ''}
          </Text>
          {/*
            Without the role this renders as a plain div: it looks like a link, works like
            a button, and announces as neither. The larger hit area is for thumbs.
          */}
          <Pressable
            onPress={() => setExplain((v) => !v)}
            accessibilityRole="button"
            accessibilityState={{ expanded: explain }}
            hitSlop={12}
            style={{ marginTop: 10, paddingVertical: 4, alignSelf: 'flex-start' }}
          >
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

/**
 * Written against one real game rather than in the abstract, because every one of these
 * terms is obvious once you have seen it attached to a specific score and bewildering
 * until then.
 */
function Explainer() {
  const rows: [string, string, string][] = [
    [
      '\u22124.5 next to a team',
      'That team is favored by 4.5 points.',
      'Betting them pays only if they win by 5 or more. Betting the other side pays if they win outright, or lose by 4 or fewer.',
    ],
    [
      '67%',
      'How likely the market thinks that team is to win.',
      'Worked out from the price, with the sportsbook\u2019s cut taken back out so the two teams add up to 100%.',
    ],
    [
      '\u2212230 and +191',
      'The price, in the odds format US sportsbooks use.',
      'A minus number is what you have to bet to win $100. A plus number is what you win if you bet $100. Confusing enough that the payout is spelled out beside it.',
    ],
    [
      'Total 39.5',
      'Both teams\u2019 scores added together.',
      'You are betting on whether the real combined score finishes above or below that number. Who wins does not matter.',
    ],
    [
      '4.1% costs to bet',
      'The sportsbook\u2019s cut on this game.',
      'Both sides are priced a little against you, and that gap is the house\u2019s. You pay it whichever team you back and however the game ends, so a lower number is a cheaper game to bet.',
    ],
  ];
  return (
    <View>
      {rows.map(([term, short, detail], i) => (
        <View key={term} style={{ marginBottom: i === rows.length - 1 ? 0 : 14 }}>
          <Text
            style={{ fontFamily: FONT, color: colors.market, fontWeight: '800', fontVariant: ['tabular-nums'], marginBottom: 2 }}
          >
            {term}
          </Text>
          <Text style={{ fontFamily: FONT, color: colors.text, fontWeight: '600', lineHeight: 20, marginBottom: 2 }}>
            {short}
          </Text>
          <Text style={[styles.muted, { lineHeight: 19 }]}>{detail}</Text>
        </View>
      ))}
    </View>
  );
}

function GameBoard({ game }: { game: GameOdds }) {
  const kickoff = game.kickoff ? new Date(game.kickoff) : null;
  // Favorite first: it is the way a board is read and the way people talk about a game.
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

      {/*
        A draw is a result in soccer, priced alongside the two teams. Leaving it off the
        card would not only hide a bet people place, it would leave two percentages that
        visibly fail to reach a hundred.
      */}
      {game.draw && (
        <View style={{ paddingHorizontal: 14, paddingVertical: 11, borderTopWidth: 1, borderTopColor: colors.border }}>
          <View style={[styles.row, { justifyContent: 'space-between', alignItems: 'baseline' }]}>
            <Text style={{ fontFamily: FONT, color: colors.textSoft, fontSize: 17, fontWeight: '700' }}>Draw</Text>
            <Text
              style={{ fontFamily: FONT, fontSize: 19, fontWeight: '800', color: colors.textSoft, fontVariant: ['tabular-nums'] }}
            >
              {game.draw.chance != null ? `${Math.round(game.draw.chance * 100)}%` : '–'}
            </Text>
          </View>
          {game.draw.chance != null && (
            <View style={{ height: 6, borderRadius: 3, backgroundColor: colors.track, marginTop: 7, overflow: 'hidden' }}>
              <View
                style={{ width: `${Math.round(game.draw.chance * 100)}%`, height: '100%', borderRadius: 3, backgroundColor: colors.marketDim }}
              />
            </View>
          )}
          {profitOnHundred(game.draw.moneyLine) != null && (
            <Text style={[styles.muted, { marginTop: 6, textAlign: 'right', fontVariant: ['tabular-nums'] }]}>
              {formatAmerican(game.draw.moneyLine)} — $100 wins ${Math.round(profitOnHundred(game.draw.moneyLine)!)}
            </Text>
          )}
        </View>
      )}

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
