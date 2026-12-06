import Constants from 'expo-constants';
import { Platform } from 'react-native';

/**
 * On the website, the app reads data files that the hourly GitHub workflow publishes
 * next to it (see scripts/build-data.mts) instead of calling Sleeper, news sites and
 * ADP directly. Browsers block most of those sites, and one shared copy is faster
 * and kinder to Sleeper than every visitor downloading everything.
 */
export const STATIC_WEB = Platform.OS === 'web';

function basePath(): string {
  const base = (Constants.expoConfig?.experiments as { baseUrl?: string } | undefined)?.baseUrl ?? '';
  return base.replace(/\/$/, '');
}

/** The published website; the phone app reads data that only the website builds (matchups) from here. */
export const HOSTED_SITE = 'https://wyngvn.github.io/draftmind';

export async function staticJson<T>(name: string): Promise<T> {
  const base = STATIC_WEB ? basePath() : HOSTED_SITE;
  const res = await fetch(`${base}/data/${name}`, { cache: 'no-cache' });
  if (!res.ok) throw new Error(`Couldn't load ${name} (${res.status})`);
  return (await res.json()) as T;
}
