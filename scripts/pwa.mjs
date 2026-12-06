// Turns the exported website into an installable home-screen app:
// adds a web app manifest and iPhone home-screen tags, and makes deep links work on
// GitHub Pages by serving the app for unknown paths (404.html).
//
//   node scripts/pwa.mjs dist /repo-name
import { copyFile, readFile, writeFile } from 'node:fs/promises';
import { join } from 'node:path';

const dist = process.argv[2] ?? 'dist';
const base = (process.argv[3] ?? '').replace(/\/$/, '');

const manifest = {
  name: 'Fantasy Scout',
  short_name: 'Fantasy Scout',
  description: 'Fantasy projections, news, start/sit, trades, report cards and mock drafts for the NFL, NBA, WNBA, NHL, MLB and top soccer leagues.',
  start_url: `${base}/`,
  scope: `${base}/`,
  display: 'standalone',
  background_color: '#F3F5FA',
  theme_color: '#0B1F3A',
  icons: [{ src: `${base}/icon-512.png`, sizes: '1024x1024', type: 'image/png', purpose: 'any' }],
};
await writeFile(join(dist, 'manifest.webmanifest'), JSON.stringify(manifest, null, 2));
await copyFile('assets/icon.png', join(dist, 'icon-512.png'));
await copyFile('assets/icon.png', join(dist, 'apple-touch-icon.png'));

// The page stays below the iPhone status bar and above the home indicator (no
// viewport-fit=cover, status bar style "default"), so headers and back buttons are
// never hidden under the clock or the notch.
let html = await readFile(join(dist, 'index.html'), 'utf8');
const tags = [
  `<link rel="manifest" href="${base}/manifest.webmanifest">`,
  `<link rel="apple-touch-icon" href="${base}/apple-touch-icon.png">`,
  '<meta name="apple-mobile-web-app-capable" content="yes">',
  '<meta name="mobile-web-app-capable" content="yes">',
  '<meta name="apple-mobile-web-app-status-bar-style" content="default">',
  '<meta name="apple-mobile-web-app-title" content="Fantasy Scout">',
  '<meta name="theme-color" content="#0B1F3A">',
].join('\n    ');
if (!html.includes('apple-mobile-web-app-capable')) html = html.replace('</head>', `    ${tags}\n  </head>`);
await writeFile(join(dist, 'index.html'), html);
await writeFile(join(dist, '404.html'), html);
await writeFile(join(dist, '.nojekyll'), '');
console.log('PWA files written');
