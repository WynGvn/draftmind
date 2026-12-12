/**
 * Fantasy Scout Pro — the shape of a paid tier, not a working one.
 *
 * This is scaffolding, deliberately switched off. It exists so that the day the data
 * underneath the app can lawfully be sold, turning it on is a flag rather than a
 * project. Nothing here takes money and nothing here checks whether anyone has paid.
 *
 * Two things have to be true before `ENABLED` becomes true, and neither is a coding
 * task:
 *
 * 1. The data has to be licensed for commercial use. Sleeper's API is free for
 *    non-commercial use and licensed otherwise, and that is the open question. College
 *    football moved to CollegeFootballData, which permits commercial use in writing,
 *    and nflverse is CC BY 4.0. The news feeds are the other blocker: publisher feed
 *    terms turn on the word non-commercial almost without exception. See SOURCES.md.
 * 2. There has to be somewhere to check an entitlement. A static site cannot know who
 *    has paid: that needs In-App Purchase on iOS, and a receipt check behind it.
 *
 * Until both hold, every feature stays available to everyone, which is what
 * `useIsPro` returning true means while this is off.
 */

/** The master switch. See the note above before changing it. */
export const ENABLED = false;

/** Shown on the paywall. Apple requires the price and the period to be unmissable. */
export const PRICE = '$5';
export const PERIOD = 'month';
export const PRODUCT_ID = 'com.fantasyscout.pro.monthly';

export interface ProFeature {
  key: string;
  title: string;
  detail: string;
}

/**
 * What a membership would actually buy.
 *
 * Chosen on one rule: a paid tier should sell more of the app's own work, never
 * withhold something a free user already relies on. Taking away what people have is
 * how a free app loses the audience it spent a season earning. Everything here is
 * computed by Fantasy Scout rather than fetched from someone else, which also keeps
 * the paid tier on the right side of the licensing question.
 */
export const FEATURES: ProFeature[] = [
  {
    key: 'accuracy-history',
    title: 'Full accuracy record',
    detail: 'Every week scored since launch, by position, against Sleeper and the model — not just the last few.',
  },
  {
    key: 'trade-finder-deep',
    title: 'Two-for-one trades',
    detail: 'The trade finder looks at packages as well as straight swaps, across every roster in your league.',
  },
  {
    key: 'multi-league',
    title: 'More than one league',
    detail: 'Keep several leagues side by side instead of swapping between them.',
  },
  {
    key: 'draft-sims',
    title: 'Unlimited draft simulations',
    detail: 'Run the mock draft as many times as you like, with league tendencies remembered between runs.',
  },
  {
    key: 'alerts',
    title: 'Alerts on your players',
    detail: 'A ruling or a real projection move on someone you roster, pushed to you rather than waited for.',
  },
];

/**
 * Whether this person has Pro.
 *
 * While the tier is off this is true for everyone, so that gating written now does
 * nothing until there is something to gate. When it is switched on, this is where the
 * receipt check belongs — not a flag in local storage, which anyone can set.
 */
export function useIsPro(): boolean {
  if (!ENABLED) return true;
  // Deliberately unimplemented. Wire this to StoreKit / RevenueCat, verify the receipt
  // server-side, and never trust a value the device can write.
  return false;
}

/** True when a feature should be hidden or limited for this person. */
export function useIsLocked(_feature: string): boolean {
  return ENABLED && !useIsPro();
}
