import { useMemo, useState } from 'react';
import { FlatList, ScrollView, Text, TextInput, View } from 'react-native';
import { FONT } from '@/components/typography';
import { Chip, colors, styles } from '@/components/ui';
import { weekValue } from '@/lib/multi/engine';
import { pts, SPlayerRow, SportGate, useSportBundle } from './common';

type Sort = 'rank' | 'week' | 'season';

/** Every player in the chosen sport: search, filter by position, sort. */
export function SportPlayers() {
  const { sport, data, error, refresh } = useSportBundle();
  const [query, setQuery] = useState('');
  const [pos, setPos] = useState('ALL');
  const [sort, setSort] = useState<Sort>('rank');
  const inSeason = data?.phase === 'in season';
  const list = useMemo(() => {
    if (!data) return [];
    const q = query.trim().toLowerCase();
    const value = sort === 'week' ? weekValue : sort === 'season' ? (p: { fppg: number }) => p.fppg : (p: { ros: number }) => p.ros;
    return data.players
      .filter((p) => (pos === 'ALL' || p.positions.includes(pos)) && (!q || p.name.toLowerCase().includes(q) || p.team?.toLowerCase() === q))
      .sort((a, b) => value(b as never) - value(a as never))
      .slice(0, 300);
  }, [data, query, pos, sort]);

  return (
    <SportGate data={data} error={error} refresh={() => refresh(true)}>
      {() => (
        <View style={{ flex: 1 }}>
          <View style={{ paddingHorizontal: 14, paddingTop: 10 }}>
            <TextInput value={query} onChangeText={setQuery} placeholder={`Search ${sport.name} players or team`} placeholderTextColor={colors.muted} autoCorrect={false} style={[styles.input, { marginBottom: 10 }]} />
            <ScrollView horizontal showsHorizontalScrollIndicator={false}>
              {['ALL', ...sport.positions].map((p) => (
                <Chip key={p} label={p} active={pos === p} onPress={() => setPos(p)} />
              ))}
            </ScrollView>
            <View style={styles.row}>
              <Text style={[styles.muted, { marginRight: 8, marginBottom: 8 }]}>Sort</Text>
              <Chip label={inSeason ? 'Rest of season' : 'Next season'} active={sort === 'rank'} onPress={() => setSort('rank')} />
              {inSeason && <Chip label="This week" active={sort === 'week'} onPress={() => setSort('week')} />}
              <Chip label={`Per ${sport.periodLabel}`} active={sort === 'season'} onPress={() => setSort('season')} />
            </View>
          </View>
          <FlatList
            data={list}
            keyExtractor={(p) => p.id}
            keyboardShouldPersistTaps="handled"
            style={{ backgroundColor: colors.card }}
            renderItem={({ item }) => (
              <SPlayerRow
                player={item}
                sport={sport}
                sub={`#${item.rank} · ${item.pos}${item.posRank}`}
                right={
                  <View style={{ alignItems: 'flex-end' }}>
                    <Text style={{ fontFamily: FONT, fontWeight: '800', color: colors.text }}>{sort === 'week' ? pts(weekValue(item)) : sort === 'season' ? pts(item.fppg) : item.ros.toLocaleString()}</Text>
                    <Text style={{ fontFamily: FONT, color: colors.muted, fontSize: 11 }}>{sort === 'week' ? 'this week' : sort === 'season' ? `per ${sport.periodLabel}` : 'proj pts'}</Text>
                  </View>
                }
              />
            )}
          />
        </View>
      )}
    </SportGate>
  );
}
