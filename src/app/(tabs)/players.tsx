import { useSport } from '@/lib/sportContext';
import { SportPlayers } from '@/components/sport/SportPlayers';
import { router, useLocalSearchParams } from 'expo-router';
import { useEffect, useMemo, useRef, useState } from 'react';
import { FlatList, RefreshControl, ScrollView, Text, TextInput, View, type TextInputInstance } from 'react-native';
import { PlayerRow } from '@/components/PlayerRow';
import { Chip, colors, ErrorState, LoadingState, Screen, styles } from '@/components/ui';
import { formatLabel } from '@/lib/scoring';
import { sourceLabel, useData } from '@/lib/store';
import { POSITIONS, type Position, type RankedPlayer } from '@/lib/types';

type Sort = 'value' | 'proj' | 'week' | 'season';

function PlayersScreen() {
  const { ranked, loading, error, refresh, settings, seasonPoints, weekPoints, stats, projectionSource, modelProgress, nfl, newsByPlayer, playerNotes, horizon, setHorizon, byesFor } = useData();
  const recentSince = Date.now() - 3 * 24 * 60 * 60 * 1000;
  const inSeason = nfl?.season_type === 'regular' || nfl?.season_type === 'post';
  const hasWeek = inSeason && projectionSource === 'model';
  const [query, setQuery] = useState('');
  const [pos, setPos] = useState<Position | 'ALL'>('ALL');
  const [sort, setSort] = useState<Sort>('value');
  const params = useLocalSearchParams<{ sort?: string; focus?: string; t?: string }>();
  const searchRef = useRef<TextInputInstance>(null);
  // Opened from a Home shortcut: apply its sort, or put the cursor in search.
  useEffect(() => {
    if (params.sort && ['value', 'proj', 'week', 'season'].includes(params.sort)) setSort(params.sort as Sort);
    if (params.focus) setTimeout(() => searchRef.current?.focus(), 300);
  }, [params.sort, params.focus, params.t]);

  const list = useMemo(() => {
    const q = query.trim().toLowerCase();
    let out = ranked.filter((p) => (pos === 'ALL' || p.pos === pos) && (!q || p.name.toLowerCase().includes(q) || p.team?.toLowerCase() === q));
    if (sort === 'proj') out = [...out].sort((a, b) => b.proj - a.proj);
    if (sort === 'season') out = [...out].sort((a, b) => seasonPoints(b.id) - seasonPoints(a.id));
    if (sort === 'week') out = [...out].sort((a, b) => (weekPoints(b.id) ?? 0) - (weekPoints(a.id) ?? 0));
    return out.slice(0, 300);
  }, [ranked, query, pos, sort, seasonPoints, weekPoints]);

  if (loading && ranked.length === 0) return <LoadingState message="Loading the latest NFL players…" />;
  if (error && ranked.length === 0) return <ErrorState message={error} onRetry={() => refresh(true)} />;

  const renderItem = ({ item, index }: { item: RankedPlayer; index: number }) => (
    <PlayerRow
      player={item}
      index={index + 1}
      newsCount={newsByPlayer.get(item.id)?.filter((n) => n.publishedAt >= recentSince).length}
      note={playerNotes?.players[item.id]?.notes[0]}
      photo
      byeWeeks={byesFor(item.id)}
      secondary={stats ? { label: `${stats.season} pts`, value: seasonPoints(item.id).toFixed(1) } : undefined}
      primary={
        sort === 'value'
          ? { label: 'value', value: `${item.vor > 0 ? '+' : ''}${item.vor.toFixed(0)}` }
          : sort === 'week'
            ? { label: `wk ${nfl?.week ?? ''}`, value: (weekPoints(item.id) ?? 0).toFixed(1) }
            : { label: 'proj', value: item.proj.toFixed(0) }
      }
      onPress={() => router.push({ pathname: '/player/[id]', params: { id: item.id } })}
    />
  );

  return (
    <Screen>
      <FlatList
        data={list}
        keyExtractor={(p) => p.id}
        renderItem={renderItem}
        initialNumToRender={20}
        refreshControl={<RefreshControl refreshing={loading} onRefresh={() => refresh(true)} tintColor={colors.accent} />}
        keyboardShouldPersistTaps="handled"
        ListHeaderComponent={
          <View style={{ padding: 14, paddingBottom: 6 }}>
            <Text style={styles.muted}>
              {formatLabel(settings)} · {sourceLabel(projectionSource)}
            </Text>
            <View style={[styles.row, { marginTop: 8 }]}>
              <Chip label="Rest of season" active={horizon === 'ros'} onPress={() => setHorizon('ros')} />
              <Chip label="Playoffs (15–17)" active={horizon === 'playoffs'} onPress={() => setHorizon('playoffs')} />
            </View>
            {horizon === 'playoffs' && (
              <Text style={[styles.muted, { marginTop: 6 }]}>
                Valuing weeks 15 to 17 only. A player on bye in week 14 is not marked down for it.
              </Text>
            )}
            {modelProgress && (
              <Text style={[styles.muted, { color: colors.info, marginTop: 4 }]}>
                Building Fantasy Scout projections from recent games… {modelProgress.done}/{modelProgress.total} weeks
              </Text>
            )}
            <TextInput
              ref={searchRef}
              value={query}
              onChangeText={setQuery}
              placeholder="Search players or team (e.g. KC)"
              placeholderTextColor={colors.muted}
              style={[styles.input, { marginVertical: 10 }]}
              autoCorrect={false}
              clearButtonMode="while-editing"
            />
            <ScrollView horizontal showsHorizontalScrollIndicator={false}>
              {(['ALL', ...POSITIONS] as const).map((p) => (
                <Chip key={p} label={p} active={pos === p} onPress={() => setPos(p)} />
              ))}
            </ScrollView>
            <View style={[styles.row, { flexWrap: 'wrap', marginTop: 2 }]}>
              <Text style={[styles.muted, { marginRight: 8, marginBottom: 8 }]}>Sort:</Text>
              <Chip label="Draft value" active={sort === 'value'} onPress={() => setSort('value')} />
              <Chip label="Season proj" active={sort === 'proj'} onPress={() => setSort('proj')} />
              {hasWeek && <Chip label="This week" active={sort === 'week'} onPress={() => setSort('week')} />}
              {stats && <Chip label="This season" active={sort === 'season'} onPress={() => setSort('season')} />}
            </View>
          </View>
        }
        ListEmptyComponent={<Text style={[styles.muted, { padding: 20, textAlign: 'center' }]}>No players match.</Text>}
      />
    </Screen>
  );
}

/** Players: the NFL version, or the same screen for the chosen sport. */
export default function Tab() {
  const { sport } = useSport();
  if (sport === undefined) return null;
  
  return sport === 'nfl' || sport === null ? <PlayersScreen /> : <SportPlayers key={sport} />;
}
