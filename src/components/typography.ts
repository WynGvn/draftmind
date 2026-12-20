/**
 * The app's typeface.
 *
 * Inter, one family, five weights. It is the most boring choice available and that is
 * the argument for it: it was drawn for screens at small sizes, its numerals are
 * genuinely tabular, and it gets out of the way of the data. An app people use to make
 * a decision in thirty seconds on a Sunday morning should not make them notice its
 * lettering at all.
 *
 * It replaced Rubik, which was picked for having a bit of warmth in its terminals and
 * read as soft rather than friendly once it was carrying columns of numbers. Before
 * that, Archivo — competent and anonymous. The lesson across all three is that a stats
 * app wants a face with no opinion; the personality belongs to the content.
 *
 * Every face is registered under the single family name `Inter`, so any style that sets
 * `fontWeight` picks the right cut on its own and no screen has to name a face.
 */
import { Inter_400Regular } from '@expo-google-fonts/inter/400Regular';
import { Inter_500Medium } from '@expo-google-fonts/inter/500Medium';
import { Inter_600SemiBold } from '@expo-google-fonts/inter/600SemiBold';
import { Inter_700Bold } from '@expo-google-fonts/inter/700Bold';
import { Inter_800ExtraBold } from '@expo-google-fonts/inter/800ExtraBold';
import type { FontFamilyDefinition } from 'expo-font';

/** The family name every style refers to. */
export const FONT = 'Inter';

/** Passed to `useFonts` in the root layout. Every weight the app styles with. */
export const FONT_FACES: FontFamilyDefinition[] = [
  {
    fontFamily: FONT,
    fontDefinitions: [
      { path: Inter_400Regular, weight: 400 },
      { path: Inter_500Medium, weight: 500 },
      { path: Inter_600SemiBold, weight: 600 },
      { path: Inter_700Bold, weight: 700 },
      { path: Inter_800ExtraBold, weight: 800 },
    ],
  },
];
