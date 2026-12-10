/**
 * Who took the photographs, loaded only when something is going to show it.
 *
 * The pictures are Wikimedia Commons files under CC-BY or CC-BY-SA. Both allow anyone
 * to use the photograph for anything, including this app, on one condition: name the
 * photographer and the licence. So the credit is not decoration and not a footnote
 * nobody reads — it is the thing that makes using the picture lawful.
 *
 * Credits live in a file of their own rather than on every player, because a list of a
 * thousand photographers is dead weight on a screen showing projections.
 */
import { useEffect, useState } from 'react';
import { staticJson } from '../staticData';
import type { SportId } from '../sports';

export interface PhotoCredit {
  artist: string;
  licence: string;
  licenceUrl: string | null;
  page: string;
}

type File = { generatedAt: string; credits: Record<string, PhotoCredit> };

const cache = new Map<SportId, Record<string, PhotoCredit>>();
const misses = new Set<SportId>();

/** Every credit for one sport, or an empty map while loading or if there are none. */
export function usePhotoCredits(sport: SportId | null | undefined): Record<string, PhotoCredit> {
  const [credits, setCredits] = useState<Record<string, PhotoCredit>>(() => (sport ? (cache.get(sport) ?? {}) : {}));

  useEffect(() => {
    let live = true;
    if (!sport) { setCredits({}); return; }
    const hit = cache.get(sport);
    if (hit) { setCredits(hit); return; }
    if (misses.has(sport)) { setCredits({}); return; }
    staticJson<File>(`sports/credits-${sport}.json`)
      .then((f) => {
        cache.set(sport, f.credits ?? {});
        if (live) setCredits(f.credits ?? {});
      })
      // A sport whose credits have not been published yet is not an error worth showing.
      .catch(() => { misses.add(sport); });
    return () => { live = false; };
  }, [sport]);

  return credits;
}

/** The one line that has to appear beside a photograph for its licence to be met. */
export function creditLine(c: PhotoCredit): string {
  return `Photo: ${c.artist} · ${c.licence} · Wikimedia Commons`;
}
