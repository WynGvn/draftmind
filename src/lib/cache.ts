import { Directory, File, Paths } from 'expo-file-system';
import { Platform } from 'react-native';

interface Cached<T> {
  savedAt: number;
  data: T;
}

// Cached data lives in files on phones: the player list and a season of game logs are
// several MB, more than AsyncStorage handles well on Android. The website skips this
// cache; it reads small prepared files instead.
const useFiles = Platform.OS !== 'web';
let dir: Directory | null = null;

function cacheFile(key: string): File | null {
  if (!useFiles) return null;
  try {
    dir ??= new Directory(Paths.document, 'data-cache');
    if (!dir.exists) dir.create();
    return new File(dir, `${key}.json`);
  } catch {
    return null;
  }
}

async function readCache<T>(key: string): Promise<Cached<T> | null> {
  try {
    const file = cacheFile(key);
    if (!file || !file.exists) return null;
    return JSON.parse(await file.text()) as Cached<T>;
  } catch {
    return null;
  }
}

async function writeCache<T>(key: string, data: T): Promise<void> {
  try {
    const file = cacheFile(key);
    if (!file) return;
    if (!file.exists) file.create();
    await file.write(JSON.stringify({ savedAt: Date.now(), data } satisfies Cached<T>));
  } catch {
    // Caching is best-effort.
  }
}

/** Returns cached data while fresh; otherwise refetches, falling back to stale cache on error. */
export async function cached<T>(key: string, maxAgeMs: number, load: () => Promise<T>, force = false): Promise<T> {
  const stale = await readCache<T>(key);
  if (!force && stale && Date.now() - stale.savedAt < maxAgeMs) return stale.data;
  try {
    const data = await load();
    await writeCache(key, data);
    return data;
  } catch (err) {
    if (stale) return stale.data;
    throw err;
  }
}
