import AsyncStorage from '@react-native-async-storage/async-storage';
import MaterialCommunityIcons from '@expo/vector-icons/MaterialCommunityIcons';
import { router } from 'expo-router';
import { useEffect, useMemo, useState, type ReactNode } from 'react';
import { FlatList, Image, Modal, Pressable, ScrollView, Text, TextInput, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { FONT } from '@/components/typography';
import { Silhouette } from '@/components/Silhouette';
import { Button, Chip, colors, ErrorState, LoadingState, styles } from '@/components/ui';
import { valuePlayers, type Valued } from '@/lib/multi/engine';
import type { SPlayer, SportData } from '@/lib/multi/types';
import { useSportData } from '@/lib/multi/useSportData';
import { useSport } from '@/lib/sportContext';
import { SPORTS, type SportConfig, type SportId } from '@/lib/sports';

export type IconName = React.ComponentProps<typeof MaterialCommunityIcons>['name'];

export function SportIcon({ sport, size = 22, color }: { sport: SportConfig; size?: number; color?: string }) {
  return <MaterialCommunityIcons name={sport.icon as IconName} size={size} color={color ?? sport.color} />;
}

const POS_COLORS = ['#4790E8', '#12A76B', '#DE8C06', '#E06B63', '#A57CDA', '#189BC4', '#838FA4', '#CC7E06', '#A27BE1'];
export function posColor(sport: SportConfig, pos: string): string {
  const i = sport.positions.indexOf(pos);
  return POS_COLORS[(i < 0 ? 0 : i) % POS_COLORS.length];
}

/**
 * A player's photo, cropped so his face survives.
 *
 * Soccer is why this is not just `resizeMode="cover"`. Those photos come from wherever
 * one exists — a league studio portrait, a Wikipedia infobox, a touchline shot — so they
 * arrive in every proportion, and `cover` centres the crop, which on anything taller
 * than it is wide takes the slice out of the top of the head. The face is the one thing
 * reliably in the upper half of a photo of a person.
 *
 * So the image is measured as it loads and placed by hand: centred left to right, and
 * vertically positioned so only {@link HEAD_BIAS} of what has to go comes off the top.
 * Until it loads there is nothing to measure, so it falls back to plain `cover`.
 */
const HEAD_BIAS = 0.15;

export function SPhoto({ player, sport, size = 44 }: { player: SPlayer; sport: SportConfig; size?: number }) {
  const [failed, setFailed] = useState(false);
  const [natural, setNatural] = useState<{ w: number; h: number } | null>(null);
  const c = posColor(sport, player.pos);

  let fitted: { width: number; height: number; top: number; left: number } | null = null;
  if (sport.photoAlign === 'head' && natural && natural.w > 0 && natural.h > 0) {
    const scale = Math.max(size / natural.w, size / natural.h);
    const width = natural.w * scale;
    const height = natural.h * scale;
    fitted = { width, height, top: -(height - size) * HEAD_BIAS, left: -(width - size) / 2 };
  }

  return (
    <View
      style={{
        width: size, height: size, borderRadius: size * 0.22, overflow: 'hidden', backgroundColor: c + '22',
        borderWidth: 2, borderColor: c, alignItems: 'center', justifyContent: 'center',
      }}
    >
      {player.photo && !failed ? (
        <Image
          source={{ uri: player.photo }}
          onError={() => setFailed(true)}
          onLoad={(e) => {
            const src = (e.nativeEvent as { source?: { width?: number; height?: number } } | undefined)?.source;
            if (src?.width && src?.height) setNatural({ w: src.width, h: src.height });
          }}
          style={fitted ? { position: 'absolute', ...fitted } : { width: size, height: size }}
          resizeMode="cover"
          accessibilityLabel={player.name}
        />
      ) : (
        <Silhouette size={size} />
      )}
    </View>
  );
}

export function StatusTag({ player }: { player: SPlayer }) {
  if (!player.status) return null;
  const color = player.availability === 0 ? colors.danger : colors.warn;
  return <Text style={[styles.injury, { color, borderColor: color }]}>{player.status}</Text>;
}

export function SPlayerRow({ player, sport, right, sub, onPress }: { player: SPlayer; sport: SportConfig; right?: ReactNode; sub?: string; onPress?: () => void }) {
  return (
    <Pressable
      onPress={onPress ?? (() => router.push({ pathname: '/sp/[id]', params: { id: player.id } }))}
      accessibilityRole="button"
      style={({ pressed }) => [styles.row, { paddingVertical: 9, paddingHorizontal: 14, borderBottomWidth: 1, borderBottomColor: colors.border, backgroundColor: pressed ? colors.cardAlt : 'transparent' }]}
    >
      <SPhoto player={player} sport={sport} size={40} />
      <View style={{ flex: 1, marginLeft: 10 }}>
        <View style={styles.row}>
          <Text style={[styles.text, { fontFamily: FONT, fontWeight: '700', flexShrink: 1 }]} numberOfLines={1}>{player.name}</Text>
          <StatusTag player={player} />
        </View>
        <Text style={styles.muted} numberOfLines={1}>
          {player.positions.join('/')} · {player.team ?? 'FA'}
          {sub ? ` · ${sub}` : ''}
        </Text>
      </View>
      {typeof right === 'string' || typeof right === 'number' ? <Text style={{ fontFamily: FONT, fontWeight: '800', color: colors.text, marginLeft: 8 }}>{right}</Text> : right}
    </Pressable>
  );
}

/** Points with one decimal, or a whole number when large. */
export const pts = (n: number) => (Math.abs(n) >= 100 ? Math.round(n).toLocaleString() : n.toFixed(1));

/** Everything a sport screen needs: config, data, players by id, values over replacement. */
export function useSportBundle() {
  const { sport: id } = useSport();
  const sportId = (id && id !== 'nfl' ? id : 'nba') as Exclude<SportId, 'nfl'>;
  const sport = SPORTS[sportId];
  const { data, error, loading, refresh } = useSportData(sportId);
  const [teams, setTeamsState] = useState(sport.teams);
  useEffect(() => {
    setTeamsState(sport.teams);
    AsyncStorage.getItem(`sport-teams-${sportId}`)
      .then((v) => v && setTeamsState(Math.max(4, Math.min(20, Number(v) || sport.teams))))
      .catch(() => {});
  }, [sportId, sport.teams]);
  const setTeams = (n: number) => {
    setTeamsState(n);
    AsyncStorage.setItem(`sport-teams-${sportId}`, String(n)).catch(() => {});
  };
  const byId = useMemo(() => new Map((data?.players ?? []).map((p) => [p.id, p])), [data]);
  const valued: Valued[] = useMemo(() => (data ? valuePlayers(data.players, sport, teams) : []), [data, sport, teams]);
  return { sportId, sport, data, error, loading, refresh, byId, valued, teams, setTeams };
}

/** Shows loading and error states until the sport's data is ready. */
export function SportGate({ data, error, refresh, children }: { data: SportData | null; error: string | null; refresh: () => void; children: () => ReactNode }) {
  if (!data && error) return <ErrorState message={error} onRetry={refresh} />;
  if (!data) return <LoadingState message="Loading players, stats and news…" />;
  return <>{children()}</>;
}

/** Full-screen player search for any sport. */
export function SPlayerPicker({
  visible, title, players, sport, exclude, onPick, onClose, right,
}: {
  visible: boolean;
  title: string;
  players: SPlayer[];
  sport: SportConfig;
  exclude: Set<string>;
  onPick: (p: SPlayer) => void;
  onClose: () => void;
  right?: (p: SPlayer) => string;
}) {
  const insets = useSafeAreaInsets();
  const [query, setQuery] = useState('');
  const [pos, setPos] = useState('ALL');
  const list = useMemo(() => {
    const q = query.trim().toLowerCase();
    return players
      .filter((p) => !exclude.has(p.id) && (pos === 'ALL' || p.positions.includes(pos)))
      .filter((p) => !q || p.name.toLowerCase().includes(q) || p.team?.toLowerCase() === q)
      .slice(0, 150);
  }, [players, query, pos, exclude]);
  return (
    <Modal visible={visible} animationType="slide" presentationStyle="pageSheet" onRequestClose={onClose}>
      <View style={{ flex: 1, backgroundColor: colors.bg, paddingTop: 16 }}>
        <View style={[styles.row, { justifyContent: 'space-between', paddingHorizontal: 16 }]}>
          <Text style={[styles.h2, { marginBottom: 0 }]}>{title}</Text>
          <Pressable onPress={onClose} accessibilityRole="button" hitSlop={10}>
            <Text style={{ fontFamily: FONT, color: colors.accent, fontWeight: '700', fontSize: 16 }}>Done</Text>
          </Pressable>
        </View>
        <View style={{ paddingHorizontal: 16, paddingTop: 12 }}>
          <TextInput value={query} onChangeText={setQuery} placeholder="Search players or team" placeholderTextColor={colors.muted} autoFocus autoCorrect={false} style={[styles.input, { marginBottom: 10 }]} />
          <ScrollView horizontal showsHorizontalScrollIndicator={false}>
            {['ALL', ...sport.positions].map((p) => (
              <Chip key={p} label={p} active={pos === p} onPress={() => setPos(p)} />
            ))}
          </ScrollView>
        </View>
        <FlatList
          data={list}
          keyExtractor={(p) => p.id}
          keyboardShouldPersistTaps="handled"
          contentContainerStyle={{ paddingBottom: insets.bottom + 20 }}
          renderItem={({ item }) => (
            <SPlayerRow
              player={item}
              sport={sport}
              right={right?.(item)}
              onPress={() => {
                setQuery('');
                onPick(item);
              }}
            />
          )}
        />
      </View>
    </Modal>
  );
}

export function EmptyNote({ text, action }: { text: string; action?: { label: string; onPress: () => void } }) {
  return (
    <View style={{ padding: 24, alignItems: 'center' }}>
      <Text style={[styles.muted, { textAlign: 'center', marginBottom: action ? 12 : 0 }]}>{text}</Text>
      {action && <Button label={action.label} onPress={action.onPress} kind="secondary" />}
    </View>
  );
}

/** "This week" vs "per game" wording depending on whether games are scheduled. */
export function weekLabel(data: SportData): string {
  return data.phase === 'in season' ? 'this week' : 'per game';
}
