import AsyncStorage from '@react-native-async-storage/async-storage';
import { createContext, useCallback, useContext, useEffect, useState, type ReactNode } from 'react';
import { isActiveSportId, type SportId } from './sports';

const KEY = 'sport-v1';

interface SportCtx {
  /** undefined while loading from storage, null before the first pick. */
  sport: SportId | null | undefined;
  setSport: (s: SportId) => void;
}

const Ctx = createContext<SportCtx>({ sport: undefined, setSport: () => {} });

export function SportProvider({ children }: { children: ReactNode }) {
  const [sport, setState] = useState<SportId | null | undefined>(undefined);
  useEffect(() => {
    AsyncStorage.getItem(KEY)
      // An archived sport reads as no pick at all, which puts them on the picker
      // rather than into a sport whose data stopped being published.
      .then((v) => setState(isActiveSportId(v) ? v : null))
      .catch(() => setState(null));
  }, []);
  const setSport = useCallback((s: SportId) => {
    setState(s);
    AsyncStorage.setItem(KEY, s).catch(() => {});
  }, []);
  return <Ctx.Provider value={{ sport, setSport }}>{children}</Ctx.Provider>;
}

export function useSport() {
  return useContext(Ctx);
}
