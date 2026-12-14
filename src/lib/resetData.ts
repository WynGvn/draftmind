import AsyncStorage from '@react-native-async-storage/async-storage';

/**
 * Everything the app has stored about this person, on this device.
 *
 * There is no account and no server, so this is the whole of it: a league's settings, a
 * connected team, a followed club, a sport's roster sizes, and whatever any sport
 * screen has saved. Clearing it puts the app back to how it opened the first time.
 *
 * Rather than listing keys and going stale the moment someone adds another, this takes
 * everything the app owns, which is everything except the caches that merely hold a
 * copy of public data and will refill on their own.
 */

/** Prefixes for data that is only a cached copy of something public, not a choice. */
const CACHES = ['cache:', 'sleeper-cache', 'static-'];

export async function appKeys(): Promise<string[]> {
  const all = await AsyncStorage.getAllKeys();
  return all.filter((k) => !CACHES.some((c) => k.startsWith(c)));
}

/** Wipe every stored preference. Returns how many keys went. */
export async function resetAppData(): Promise<number> {
  const keys = await appKeys();
  if (keys.length) await AsyncStorage.multiRemove(keys);
  return keys.length;
}
