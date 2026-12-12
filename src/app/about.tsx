import { Stack, router } from 'expo-router';
import { Linking, Pressable, ScrollView, Text, View } from 'react-native';
import { FONT } from '@/components/typography';
import { Card, colors, H2, Screen, styles } from '@/components/ui';

function P({ children }: { children: React.ReactNode }) {
  return <Text style={[styles.text, { marginTop: 8, lineHeight: 20 }]}>{children}</Text>;
}

/**
 * What this app does with data, and where the numbers come from.
 *
 * Three different readers need this page: anyone wondering whether the projections can
 * be trusted, anyone wondering what happens to their information, and App Review.
 */
export default function AboutScreen() {
  return (
    <Screen>
      <Stack.Screen options={{ title: 'About' }} />
      <ScrollView contentContainerStyle={{ padding: 14, paddingBottom: 40 }}>
        <Card>
          <H2>Your information</H2>
          <P>
            Fantasy Scout has no accounts and no sign-in. Your league, your roster and your settings are
            stored on this device only. Nothing you enter is sent anywhere, and there is no server holding
            a copy of it.
          </P>
          <P>
            There is no advertising, no analytics and no tracking. The app downloads the same public
            stats file for everyone and does the work on your device, so there is nothing to collect.
          </P>
          <P>Deleting the app deletes everything it knows about you.</P>
          <Pressable onPress={() => Linking.openURL('https://wyngvn.github.io/draftmind/privacy.html')} accessibilityRole="link" hitSlop={8}>
            <Text style={{ fontFamily: FONT, color: colors.accent, fontWeight: '700', marginTop: 10 }}>Full privacy policy</Text>
          </Pressable>
        </Card>

        <Card>
          <H2>Where the numbers come from</H2>
          <P>
            Player and league data comes from Sleeper. Schedules, betting lines and play-by-play come
            from nflverse, under a Creative Commons licence. Projections are Fantasy Scout's own, built
            from those stats; they are estimates and they are often wrong.
          </P>
          <P>Rankings and projections are rebuilt every hour.</P>
          <P>
            Fantasy Scout is free and non-commercial — no purchase, no subscription, no advertising and no
            affiliate links. Several of these feeds are free on exactly that condition, so it stays that way.
          </P>
          <Pressable onPress={() => router.push('/accuracy')} accessibilityRole="link" hitSlop={8}>
            <Text style={{ fontFamily: FONT, color: colors.accent, fontWeight: '700', marginTop: 10 }}>How accurate have they been?</Text>
          </Pressable>
        </Card>

        <Card>
          <H2>Photographs</H2>
          <P>
            Many player photographs come from Wikimedia Commons, contributed by photographers who allow
            anyone to use them provided they are credited. Each photograph is credited on the player's
            page, and all of them are listed together.
          </P>
          <Pressable onPress={() => router.push('/credits')} accessibilityRole="link" hitSlop={8}>
            <Text style={{ fontFamily: FONT, color: colors.accent, fontWeight: '700', marginTop: 10 }}>Photo credits</Text>
          </Pressable>
        </Card>

        <Card>
          <H2>Built with</H2>
          <P>
            The typeface is Archivo, by Omnibus-Type, used under the SIL Open Font License. The app is built on
            open-source software released under the MIT, ISC, Apache and BSD licences.
          </P>
          <P>
            News headlines and snippets come from each publisher's own feed, credited by name, and every article
            opens on the publisher's site. Fantasy Scout does not reproduce article text.</P>
          <P>
            NFL schedule and play-by-play data: nflverse (github.com/nflverse), used under CC BY 4.0.
          </P>
          <P>
            College football data: CollegeFootballData (collegefootballdata.com). College players show a photo
            only where a freely licensed one exists, and games played is taken from the team's completed games,
            so a player who missed time is credited with more than he played.
          </P>
        </Card>

        <View style={{ height: 8 }} />
        <Text style={[styles.muted, { textAlign: 'center' }]}>
          Fantasy Scout is not affiliated with the NFL, the NCAA or any college or conference, ESPN,
          CollegeFootballData or Sleeper.
        </Text>
      </ScrollView>
    </Screen>
  );
}
