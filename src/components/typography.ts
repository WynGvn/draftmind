/**
 * The app's typeface.
 *
 * One family, five weights. Archivo is a grotesque with sturdy, even numerals and a
 * tabular figure set, which is what a stats app needs: in a column of points, every
 * digit has to occupy the same width or the numbers stop lining up. Five static cuts
 * come to 600 KB, where Inter's four would have been over 1 MB — and the site gets
 * installed on phones, so weight matters.
 *
 * Every face is registered under the single family name `Archivo`, so any style that
 * sets `fontWeight` picks the right cut on its own and no screen has to name a face.
 */
import { Archivo_400Regular } from '@expo-google-fonts/archivo/400Regular';
import { Archivo_600SemiBold } from '@expo-google-fonts/archivo/600SemiBold';
import { Archivo_700Bold } from '@expo-google-fonts/archivo/700Bold';
import { Archivo_800ExtraBold } from '@expo-google-fonts/archivo/800ExtraBold';
import { Archivo_900Black } from '@expo-google-fonts/archivo/900Black';
import type { FontFamilyDefinition } from 'expo-font';

/** The family name every style refers to. */
export const FONT = 'Archivo';

/** Passed to `useFonts` in the root layout. Every weight the app styles with. */
export const FONT_FACES: FontFamilyDefinition[] = [
  {
    fontFamily: FONT,
    fontDefinitions: [
      { path: Archivo_400Regular, weight: 400 },
      { path: Archivo_600SemiBold, weight: 600 },
      { path: Archivo_700Bold, weight: 700 },
      { path: Archivo_800ExtraBold, weight: 800 },
      { path: Archivo_900Black, weight: 900 },
    ],
  },
];
