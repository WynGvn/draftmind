import { memo } from 'react';
import { Pressable, Text, View } from 'react-native';
import { FONT } from '@/components/typography';
import type { Player } from '@/lib/types';
import { Headshot } from './Headshot';
import { colors, InjuryTag, PosBadge, styles } from './ui';

interface Props {
  player: Player;
  /** Left-side number, such as a rank or pick. */
  index?: number | string;
  primary?: { label: string; value: string };
  secondary?: { label: string; value: string };
  onPress?: () => void;
  right?: React.ReactNode;
  /** Recent articles mentioning the player. */
  newsCount?: number;
  /** One line on what he has been doing lately, from his game log. */
  note?: string;
  /** Weeks in the window where he has no game. */
  byeWeeks?: number[];
  /**
   * Show his photo in place of the position chip.
   *
   * The headshot already carries his position in the colour of its border, so showing
   * both says the same thing twice and costs about forty points of width that the name
   * needs. The position moves to the line underneath, where there is room for the word.
   */
  photo?: boolean;
}

export const PlayerRow = memo(function PlayerRow({ player, index, primary, secondary, onPress, right, newsCount, note, byeWeeks, photo }: Props) {
  return (
    <Pressable
      onPress={onPress}
      accessibilityRole={onPress ? 'button' : undefined}
      style={({ pressed }) => [
        {
          flexDirection: 'row',
          alignItems: 'center',
          paddingVertical: 11,
          paddingHorizontal: 14,
          borderBottomWidth: 1,
          borderBottomColor: colors.border,
          backgroundColor: pressed ? colors.cardAlt : colors.bg,
        },
      ]}
    >
      {index !== undefined && (
        <Text style={{ fontFamily: FONT, color: colors.muted, width: 32, fontVariant: ['tabular-nums'], fontSize: 13 }}>{index}</Text>
      )}
      {photo ? <Headshot player={player} size={38} /> : <PosBadge pos={player.pos} />}
      <View style={{ flex: 1, marginLeft: 10 }}>
        {/*
          The name gets the line to itself. Sharing it with an injury tag, a "Playing"
          chip, a bye badge and a news count meant four things that cannot shrink against
          one that can, so the only thing that ever gave way was the name — the list read
          "Jahmyr …", "Kenneth Walke…", "Jaxon Smith-Nj…". The badges say less than the
          name does and they are short, so they go on the line below with the team.
        */}
        <Text style={[styles.text, { fontFamily: FONT, fontWeight: '700' }]} numberOfLines={1}>
          {player.name}
        </Text>
        <View style={[styles.row, { flexWrap: 'wrap', marginTop: 1 }]}>
          <Text style={styles.muted}>
            {player.pos === 'DEF'
              ? 'Team defense'
              : `${photo ? `${player.pos} · ` : ''}${player.team ?? 'FA'}${player.age ? ` · ${player.age}` : ''}`}
          </Text>
          <InjuryTag status={player.injury} />
          {player.update?.playing && (
            <Text style={{ fontFamily: FONT, color: colors.good, borderColor: colors.good, borderWidth: 1, borderRadius: 5, paddingHorizontal: 5, marginLeft: 6, fontSize: 11, fontWeight: '700' }}>
              Playing
            </Text>
          )}
          {!!byeWeeks?.length && (
            <Text
              style={{ fontFamily: FONT, color: colors.gold, borderColor: colors.gold, borderWidth: 1, borderRadius: 5, paddingHorizontal: 5, marginLeft: 6, fontSize: 11, fontWeight: '700' }}
              accessibilityLabel={`No game in week ${byeWeeks.join(', ')}`}
            >
              BYE {byeWeeks.join(', ')}
            </Text>
          )}
          {!!newsCount && (
            <Text style={{ fontFamily: FONT, color: colors.info, fontSize: 11, fontWeight: '700', marginLeft: 6 }} accessibilityLabel={`${newsCount} recent articles`}>
              📰 {newsCount}
            </Text>
          )}
        </View>
        {!!note && (
          <Text style={[styles.muted, { color: colors.textSoft, marginTop: 2 }]} numberOfLines={2}>
            {note}
          </Text>
        )}
      </View>
      {secondary && <Stat {...secondary} dim />}
      {primary && <Stat {...primary} />}
      {right}
    </Pressable>
  );
});

function Stat({ label, value, dim }: { label: string; value: string; dim?: boolean }) {
  return (
    <View style={{ alignItems: 'flex-end', minWidth: 58 }}>
      <Text style={{ fontFamily: FONT, color: dim ? colors.muted : colors.text, fontWeight: '700', fontVariant: ['tabular-nums'] }}>{value}</Text>
      <Text style={{ fontFamily: FONT, color: colors.muted, fontSize: 10 }}>{label}</Text>
    </View>
  );
}
