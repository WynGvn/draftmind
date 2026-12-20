/**
 * The app's typeface.
 *
 * One family, five weights. Rubik is a grotesque with slightly rounded terminals, which
 * is the whole reason it is here: it reads as friendly without reading as a toy, and an
 * app somebody opens on a Sunday afternoon should not feel like a spreadsheet. Its
 * numerals are even-width, which a stats app needs — in a column of points every digit
 * has to occupy the same space or the numbers stop lining up.
 *
 * It replaced Archivo, which was a reasonable grotesque and completely anonymous. The
 * lettering is the quietest way an app has of sounding like itself, and the previous
 * face was not saying anything.
 *
 * Every face is registered under the single family name `Rubik`, so any style that sets
 * `fontWeight` picks the right cut on its own and no screen has to name a face.
 */
import { Rubik_400Regular } from '@expo-google-fonts/rubik/400Regular';
import { Rubik_500Medium } from '@expo-google-fonts/rubik/500Medium';
import { Rubik_600SemiBold } from '@expo-google-fonts/rubik/600SemiBold';
import { Rubik_700Bold } from '@expo-google-fonts/rubik/700Bold';
import { Rubik_800ExtraBold } from '@expo-google-fonts/rubik/800ExtraBold';
import type { FontFamilyDefinition } from 'expo-font';

/** The family name every style refers to. */
export const FONT = 'Rubik';

/** Passed to `useFonts` in the root layout. Every weight the app styles with. */
export const FONT_FACES: FontFamilyDefinition[] = [
  {
    fontFamily: FONT,
    fontDefinitions: [
      { path: Rubik_400Regular, weight: 400 },
      { path: Rubik_500Medium, weight: 500 },
      { path: Rubik_600SemiBold, weight: 600 },
      { path: Rubik_700Bold, weight: 700 },
      { path: Rubik_800ExtraBold, weight: 800 },
    ],
  },
];
