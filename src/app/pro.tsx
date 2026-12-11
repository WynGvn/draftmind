import { Stack, router } from 'expo-router';
import { Linking, Pressable, ScrollView, Text, View } from 'react-native';
import { FONT } from '@/components/typography';
import { Card, colors, H2, Screen, styles } from '@/components/ui';
import { ENABLED, FEATURES, PERIOD, PRICE } from '@/lib/membership';

const PRIVACY = 'https://wyngvn.github.io/draftmind/privacy.html';
/** Apple's standard EULA, which applies unless a custom one is supplied. */
const TERMS = 'https://www.apple.com/legal/internet-services/itunes/dev/stdeula/';

/**
 * The membership screen.
 *
 * Built to what App Review asks of a subscription: the price and the period stated
 * plainly rather than buried, what the money buys, a way to restore a purchase made on
 * another device, links to the terms and the privacy policy, and a way out of the
 * screen. A paywall that opens on launch with no dismiss is a rejection; so is one that
 * hides what it costs until after the tap.
 *
 * None of it is wired to a payment, and while the tier is off this screen says so
 * rather than pretending to sell anything.
 */
export default function ProScreen() {
  return (
    <Screen>
      <Stack.Screen options={{ title: 'Fantasy Scout Pro' }} />
      <ScrollView contentContainerStyle={{ padding: 16, paddingBottom: 40 }}>
        {!ENABLED && (
          <Card>
            <H2>Not open yet</H2>
            <Text style={[styles.text, { marginTop: 8, lineHeight: 21 }]}>
              Fantasy Scout is free, and everything below is already switched on for everybody. This page is here
              so the option exists later; nothing on it charges anything today.
            </Text>
          </Card>
        )}

        <View style={{ alignItems: 'center', paddingVertical: 18 }}>
          <Text style={{ fontFamily: FONT, fontSize: 26, fontWeight: '800', color: colors.text }}>Fantasy Scout Pro</Text>
          <Text style={{ fontFamily: FONT, fontSize: 15, color: colors.muted, marginTop: 6, textAlign: 'center' }}>
            More of the work the app already does, for the people who use it most.
          </Text>
          <Text style={{ fontFamily: FONT, fontSize: 34, fontWeight: '800', color: colors.accent, marginTop: 16 }}>
            {PRICE}
            <Text style={{ fontSize: 16, color: colors.muted, fontWeight: '600' }}> / {PERIOD}</Text>
          </Text>
          <Text style={[styles.muted, { marginTop: 4, fontSize: 12 }]}>Cancel any time. Renews monthly until you do.</Text>
        </View>

        <Card>
          {FEATURES.map((f, i) => (
            <View key={f.key} style={{ paddingVertical: 10, borderTopWidth: i === 0 ? 0 : 1, borderTopColor: colors.border }}>
              <Text style={{ fontFamily: FONT, color: colors.text, fontWeight: '700' }}>{f.title}</Text>
              <Text style={[styles.muted, { marginTop: 2, lineHeight: 19 }]}>{f.detail}</Text>
            </View>
          ))}
        </Card>

        <Card>
          <Text style={[styles.text, { lineHeight: 21 }]}>
            Nothing you use today moves behind this. Projections, rankings, the draft board, your team and the
            accuracy record stay free and stay as they are.
          </Text>
        </Card>

        <Pressable
          disabled={!ENABLED}
          accessibilityRole="button"
          accessibilityLabel={ENABLED ? `Subscribe for ${PRICE} per ${PERIOD}` : 'Memberships are not available yet'}
          style={{
            backgroundColor: ENABLED ? colors.accent : colors.border,
            borderRadius: 14, paddingVertical: 15, alignItems: 'center', marginTop: 8,
          }}
        >
          <Text style={{ fontFamily: FONT, color: ENABLED ? '#04140C' : colors.muted, fontWeight: '800', fontSize: 16 }}>
            {ENABLED ? `Subscribe — ${PRICE}/${PERIOD}` : 'Not available yet'}
          </Text>
        </Pressable>

        {/* Required: somebody who paid on another device has to be able to get it back. */}
        <Pressable disabled={!ENABLED} accessibilityRole="button" hitSlop={8} style={{ paddingVertical: 14, alignItems: 'center' }}>
          <Text style={{ fontFamily: FONT, color: ENABLED ? colors.accent : colors.muted, fontWeight: '700' }}>Restore purchases</Text>
        </Pressable>

        <Text style={[styles.muted, { fontSize: 11, lineHeight: 17, textAlign: 'center', marginTop: 4 }]}>
          Payment is charged to your Apple Account at confirmation. The subscription renews each {PERIOD} unless
          cancelled at least 24 hours before the period ends. Manage or cancel it in your Apple Account settings.
        </Text>

        <View style={[styles.row, { justifyContent: 'center', marginTop: 14 }]}>
          <Pressable onPress={() => Linking.openURL(TERMS)} accessibilityRole="link" hitSlop={8}>
            <Text style={{ fontFamily: FONT, color: colors.muted, fontSize: 12, textDecorationLine: 'underline' }}>Terms of Use</Text>
          </Pressable>
          <Text style={[styles.muted, { fontSize: 12 }]}>   ·   </Text>
          <Pressable onPress={() => Linking.openURL(PRIVACY)} accessibilityRole="link" hitSlop={8}>
            <Text style={{ fontFamily: FONT, color: colors.muted, fontSize: 12, textDecorationLine: 'underline' }}>Privacy Policy</Text>
          </Pressable>
        </View>

        <Pressable onPress={() => router.back()} accessibilityRole="button" hitSlop={8} style={{ paddingVertical: 18, alignItems: 'center' }}>
          <Text style={{ fontFamily: FONT, color: colors.muted, fontWeight: '600' }}>Not now</Text>
        </Pressable>
      </ScrollView>
    </Screen>
  );
}
