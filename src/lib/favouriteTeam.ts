import AsyncStorage from '@react-native-async-storage/async-storage';
import { useCallback, useEffect, useState } from 'react';

const KEY = 'fs.favouriteTeam';

/**
 * The club someone follows, kept on their own device.
 *
 * This deliberately needs no account. A favourite team is one short string that only
 * matters on the phone it was chosen on, and asking someone to hand over an email
 * address to filter a news list would be charging them a real price — a password to
 * remember, a record to delete, an App Store requirement to honour — for something the
 * device can remember by itself. An account earns its keep when there is something to
 * sync or an entitlement to check; until then this is the honest version.
 */
export function useFavouriteTeam(): [string | null, (team: string | null) => void, boolean] {
  const [team, setTeam] = useState<string | null>(null);
  const [loaded, setLoaded] = useState(false);

  useEffect(() => {
    AsyncStorage.getItem(KEY)
      .then((v) => setTeam(v || null))
      .catch(() => {})
      .finally(() => setLoaded(true));
  }, []);

  const choose = useCallback((next: string | null) => {
    setTeam(next);
    if (next) AsyncStorage.setItem(KEY, next).catch(() => {});
    else AsyncStorage.removeItem(KEY).catch(() => {});
  }, []);

  return [team, choose, loaded];
}
