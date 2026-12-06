import { Stack } from 'expo-router';
import { useMemo, useState } from 'react';
import { FlatList, ScrollView, View } from 'react-native';
import { SportGate, useSportBundle } from '@/components/sport/common';
import { SNewsCard } from '@/components/sport/SNewsCard';
import { Chip, colors, Screen } from '@/components/ui';

/** All news for the chosen sport, filterable by source. */
export default function SportNewsScreen() {
  const { sport, data, error, refresh, byId } = useSportBundle();
  const [source, setSource] = useState('All');
  const sources = useMemo(() => ['All', ...new Set((data?.news ?? []).map((n) => n.source))], [data]);
  const list = useMemo(() => (data?.news ?? []).filter((n) => source === 'All' || n.source === source), [data, source]);
  return (
    <Screen>
      <Stack.Screen options={{ title: `${sport.short} News` }} />
      <SportGate data={data} error={error} refresh={() => refresh(true)}>
        {() => (
          <View style={{ flex: 1 }}>
            <ScrollView horizontal showsHorizontalScrollIndicator={false} style={{ flexGrow: 0, flexShrink: 0 }} contentContainerStyle={{ paddingHorizontal: 14, paddingTop: 10 }}>
              {sources.map((s) => (
                <Chip key={s} label={s} active={source === s} onPress={() => setSource(s)} />
              ))}
            </ScrollView>
            <FlatList data={list} keyExtractor={(n) => n.id} style={{ backgroundColor: colors.card }} renderItem={({ item }) => <SNewsCard item={item} byId={byId} />} />
          </View>
        )}
      </SportGate>
    </Screen>
  );
}
