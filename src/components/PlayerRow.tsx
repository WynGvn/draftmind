import { memo } from 'react';
import { Pressable, Text, View } from 'react-native';
import { FONT } from '@/components/typography';
import type { Player } from '@/lib/types';
import { Headshot } from './Headshot';
import { colors, PosBadge, styles } from './ui';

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
   * An explanation that belongs to this player, drawn inside the row.
   *
   * It has to live in here rather than beside the row, because the row owns the line
   * that separates it from the next one. Anything rendered after the row lands on the
   * far side of that line, which makes it read as a caption for the wrong player — the
   * list says "Bucky Irving" and then, under the rule, a sentence about somebody else.
   */
  below?: React.ReactNode;
  /**
   * Show his photo in place of the position chip.
   *
   * The headshot already carries his position in the colour of its border, so showing
   * both says the same thing twice and costs about forty points of width that the name
   * needs. The position moves to the line underneath, where there is room for the word.
   */
  photo?: boolean;
}

/**
 * One player in a list.
 *
 * The row carries five or six facts and a list shows a dozen rows, so the whole screen
 * is nearly all small print. What makes that readable is not shrinking the print but
 * refusing to let everything shout at once: the name is the thing being scanned, the
 * sorted number is the thing being compared, and everything else is context that should
 * stay out of the way until the eye goes looking for it.
 *
 * So the status, the bye and the news count are words on the detail line rather than
 * outlined chips. As chips they were two orange boxes of near-identical colour fighting
 * each other and the name, they wrapped onto a third line whenever both appeared, and a
 * row with one stood a different height from a row with none. Colour alone separates
 * them now, and every row is exactly three lines tall.
 */
export const PlayerRow = memo(function PlayerRow({ player, index, primary, secondary, onPress, right, newsCount, note, byeWeeks, photo, below }: Props) {
  const injury = player.injury?.trim() || null;
  // Out and doubtful are decisions; questionable is a thing to keep an eye on.
  const injuryColor = injury && /out|ir|pup|sus|doubt/i.test(injury) ? colors.danger : colors.warn;
  // Age is the first thing to go when the line is full: a status, a bye or a headline
  // all change what you do about this player, and his age does not.
  const crowded = !!injury || !!byeWeeks?.length || !!newsCount || !!player.update?.playing;
  const meta =
    player.pos === 'DEF'
      ? 'Team defense'
      : `${photo ? `${player.pos} · ` : ''}${player.team ?? 'FA'}${player.age && !crowded ? ` · ${player.age}` : ''}`;

  const spoken = [
    player.name,
    meta.replace(/ · /g, ', '),
    injury,
    player.update?.playing ? 'expected to play' : null,
    byeWeeks?.length ? `no game in week ${byeWeeks.join(', ')}` : null,
    newsCount ? `${newsCount} recent articles` : null,
    note,
  ].filter(Boolean).join('. ');

  return (
    <Pressable
      onPress={onPress}
      accessibilityRole={onPress ? 'button' : undefined}
      accessibilityLabel={spoken}
      style={({ pressed }) => [
        {
          paddingVertical: 11,
          paddingHorizontal: 16,
          borderBottomWidth: 1,
          borderBottomColor: colors.border,
          backgroundColor: pressed ? colors.cardAlt : colors.bg,
        },
      ]}
    >
      <View style={{ flexDirection: 'row', alignItems: 'center' }}>
      {index !== undefined && (
        <Text style={{ fontFamily: FONT, color: colors.muted, width: 28, fontVariant: ['tabular-nums'], fontSize: 13 }}>{index}</Text>
      )}
      {photo ? <Headshot player={player} size={38} /> : <PosBadge pos={player.pos} />}

      <View style={{ flex: 1, marginLeft: 10, marginRight: 8 }}>
        <Text style={[styles.text, { fontFamily: FONT, fontWeight: '700' }]} numberOfLines={1}>
          {player.name}
        </Text>

        {/*
          One line, never wrapped. Four separate chips could wrap to a second and third
          line, which is what made a list of rows look ragged rather than listed.
        */}
        <Text style={[styles.muted, { marginTop: 1 }]} numberOfLines={1}>
          {meta}
          {injury && <Text style={{ color: injuryColor, fontWeight: '700' }}> · {injury}</Text>}
          {player.update?.playing && <Text style={{ color: colors.good, fontWeight: '700' }}> · Playing</Text>}
          {!!byeWeeks?.length && <Text style={{ color: colors.gold, fontWeight: '700' }}> · Bye {byeWeeks.join(', ')}</Text>}
          {!!newsCount && <Text style={{ color: colors.info, fontWeight: '700' }}> · {newsCount} news</Text>}
        </Text>

        {!!note && (
          <Text style={[styles.muted, { color: colors.textSoft, marginTop: 2 }]} numberOfLines={1}>
            {note}
          </Text>
        )}
      </View>

      {/*
        The number the list is sorted by is the one being compared, so it is the only
        number given any size. The other is reference, and sits under it quietly.
      */}
      {(primary || secondary) && (
        <View style={{ alignItems: 'flex-end', minWidth: 58, marginLeft: 4 }}>
          {primary && (
            <>
              <Text style={{ fontFamily: FONT, color: colors.text, fontWeight: '800', fontSize: 17, fontVariant: ['tabular-nums'] }}>
                {primary.value}
              </Text>
              <Text style={{ fontFamily: FONT, color: colors.muted, fontSize: 10 }} numberOfLines={1}>{primary.label}</Text>
            </>
          )}
          {secondary && (
            <Text style={{ fontFamily: FONT, color: colors.muted, fontSize: 11, marginTop: primary ? 3 : 0, fontVariant: ['tabular-nums'] }} numberOfLines={1}>
              {secondary.value}
              <Text style={{ fontSize: 9 }}> {secondary.label}</Text>
            </Text>
          )}
        </View>
      )}
        {right}
      </View>
      {below}
    </Pressable>
  );
});
