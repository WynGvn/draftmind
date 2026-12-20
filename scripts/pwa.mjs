// Turns the exported website into an installable home-screen app:
// adds a web app manifest and iPhone home-screen tags, and makes deep links work on
// GitHub Pages by serving the app for unknown paths (404.html).
//
//   node scripts/pwa.mjs dist /repo-name
import { copyFile, readFile, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { BOOT_BG, bootScreen, bootScript, bootStyles } from './boot-screen.mjs';

const dist = process.argv[2] ?? 'dist';
const base = (process.argv[3] ?? '').replace(/\/$/, '');

const manifest = {
  name: 'Fantasy Scout',
  short_name: 'Fantasy Scout',
  // Must match what the app actually does: Apple rejects metadata that promises more
  // than the app delivers, and the archived sports are no longer in it.
  description: 'Fantasy projections, news, start/sit, trades, report cards, mock drafts for the NFL and college football.',
  start_url: `${base}/`,
  scope: `${base}/`,
  display: 'standalone',
  background_color: BOOT_BG,
  theme_color: BOOT_BG,
  icons: [{ src: `${base}/icon-512.png`, sizes: '1024x1024', type: 'image/png', purpose: 'any' }],
};
await writeFile(join(dist, 'manifest.webmanifest'), JSON.stringify(manifest, null, 2));
await copyFile('assets/icon.png', join(dist, 'icon-512.png'));
await copyFile('assets/icon.png', join(dist, 'apple-touch-icon.png'));

// The page stays below the iPhone status bar and above the home indicator (no
// viewport-fit=cover, status bar style "black"), so headers and back buttons are
// never hidden under the clock or the notch.
let html = await readFile(join(dist, 'index.html'), 'utf8');
const tags = [
  `<link rel="manifest" href="${base}/manifest.webmanifest">`,
  `<link rel="apple-touch-icon" href="${base}/apple-touch-icon.png">`,
  '<meta name="apple-mobile-web-app-capable" content="yes">',
  '<meta name="mobile-web-app-capable" content="yes">',
  '<meta name="apple-mobile-web-app-status-bar-style" content="black">',
  '<meta name="apple-mobile-web-app-title" content="Fantasy Scout">',
  `<meta name="theme-color" content="${BOOT_BG}">`,
].join('\n    ');
if (!html.includes('apple-mobile-web-app-capable')) html = html.replace('</head>', `    ${tags}\n  </head>`);

// Hold the page still when the keyboard opens.
//
// Tap a search box on a phone and iOS shrinks the visible area. If the document is even
// slightly taller than what is left, Safari scrolls it — the header goes off the top and
// the tab bar off the bottom — instead of scrolling only the list under your finger.
//
// Expo's own reset sets `body { overflow: hidden }`, which is not enough on iOS: the
// page still moves. `position: fixed` on the body is what actually pins it, and
// `interactive-widget=resizes-content` asks the browser to resize the page rather than
// slide it, which is the same fix stated to the browser instead of imposed on it. Not
// every browser honors that yet, hence both.
//
// This is patched in here rather than written in src/app/+html.tsx because this app
// exports with `web.output: "single"`, and Expo ignores +html.tsx in that mode — it
// serves its own shell, which is where the expo-reset block below comes from.
html = html.replace(
  /<meta name="viewport"[^>]*>/,
  '<meta name="viewport" content="width=device-width, initial-scale=1, maximum-scale=1, user-scalable=no, shrink-to-fit=no, interactive-widget=resizes-content">',
);
if (!html.includes('id="fs-viewport-lock"')) {
  html = html.replace(
    '</head>',
    `    <style id="fs-viewport-lock">
      html, body { height: 100%; margin: 0; overflow: hidden; overscroll-behavior: none; }
      /* Height alone does not hold iOS still once the keyboard is up; this does. */
      body { position: fixed; inset: 0; width: 100%; -webkit-text-size-adjust: 100%; }
      #root { height: 100%; display: flex; flex-direction: column; overflow: hidden; }
    </style>\n  </head>`,
  );
}

// The loading screen. It goes in ahead of everything so the first paint is the brand and
// not a blank page, and the page colour is set on <html> too in case the body is replaced
// before React mounts.
if (!html.includes('id="fs-boot"')) {
  html = html.replace('</head>', `    <style>html,body{background:${BOOT_BG};margin:0;}${bootStyles}</style>\n  </head>`);
  html = html.replace(/<body([^>]*)>/, `<body$1>${bootScreen}<script>${bootScript}<\/script>`);
}
// Deep links, reloads, and reopening the installed app on a tab other than Home.
//
// This is a single-page app: every route is drawn by JavaScript after index.html loads.
// GitHub Pages does not know that. Ask it for /draftmind/players and it looks for a file at
// that path, does not find one, and serves 404.html with an HTTP 404 status.
//
// Copying index.html to 404.html — which is what this script used to do — makes the app
// appear, but it is still delivered under a 404. A desktop browser renders it anyway. An
// app installed to an iPhone home screen does not: it treats the error status as an error
// and shows a blank screen, which is the bug where tapping Betting opened nothing.
//
// So 404.html no longer pretends to be the app. It is a stub that rewrites the path into
// a query string and bounces to index.html, which GitHub Pages does have and does serve
// with a 200. A script at the top of index.html turns the query back into the real path
// before the app boots, so Expo Router comes up on the right screen and the address bar
// never shows the detour.
const redirectToIndex = `<!doctype html>
<html lang="en">
  <head>
    <meta charset="utf-8" />
    <title>Fantasy Scout</title>
    <style>html,body{background:${BOOT_BG};margin:0;}</style>
    <script>
      (function () {
        var base = ${JSON.stringify(base)};
        var l = window.location;
        var path = l.pathname.indexOf(base) === 0 ? l.pathname.slice(base.length) : l.pathname;
        path = path.replace(/^\\//, '');
        var query = l.search ? '&' + l.search.slice(1).replace(/&/g, '~and~') : '';
        l.replace(base + '/?/' + path.replace(/&/g, '~and~') + query + l.hash);
      })();
    </script>
  </head>
  <body></body>
</html>
`;

const restorePath = `(function () {
  var base = ${JSON.stringify(base)};
  var s = window.location.search;
  if (s && s.charAt(1) === '/') {
    var decoded = s.slice(2).split('&').map(function (part) { return part.replace(/~and~/g, '&'); }).join('?');
    window.history.replaceState(null, '', base + '/' + decoded + window.location.hash);
  }
})();`;
if (!html.includes('~and~')) {
  html = html.replace(/<head([^>]*)>/, `<head$1>\n    <script>${restorePath}<\/script>`);
}

// Make the installed app notice that it has been rebuilt.
//
// A home-screen web app is not a page you reload. Tap the icon and iOS restores the
// session you left, often without asking the network for anything at all, so a deploy
// can go out and the app on the phone carries on showing the build from last week.
// From the user's side the changes simply did not happen, and the only cure is knowing
// to force-quit it from the app switcher — which is not something anyone should have to
// know about their own app.
//
// So the build stamps an id into the page and writes the same id to version.json. The
// app asks for that file when it comes back to the foreground, and reloads if the id on
// the server is not the id it booted with.
//
// Two things keep this from becoming a reload loop. The request is no-store, so the
// answer is the server's and not the one in the cache that caused the problem. And the
// attempt is recorded against the id it was made for: if the page comes back still
// stale, the reload did not work and repeating it will not help, so it stops rather
// than cycling the app forever.
const buildId = process.env.GITHUB_SHA?.slice(0, 12) ?? String(Date.now());
await writeFile(join(dist, 'version.json'), JSON.stringify({ build: buildId }));

const freshness = `(function () {
  var BUILD = ${JSON.stringify(buildId)};
  var url = ${JSON.stringify(`${base}/version.json`)};
  var checking = false;
  function check() {
    if (checking || document.visibilityState !== 'visible') return;
    checking = true;
    fetch(url, { cache: 'no-store' })
      .then(function (r) { return r.ok ? r.json() : null; })
      .then(function (v) {
        if (!v || !v.build || v.build === BUILD) return;
        var tried = null;
        try { tried = window.sessionStorage.getItem('fs.reloaded-for'); } catch (e) {}
        if (tried === v.build) return;
        try { window.sessionStorage.setItem('fs.reloaded-for', v.build); } catch (e) {}
        window.location.reload();
      })
      .catch(function () {})
      .then(function () { checking = false; });
  }
  document.addEventListener('visibilitychange', check);
  window.addEventListener('focus', check);
  setInterval(check, 15 * 60 * 1000);
  check();
})();`;
if (!html.includes('fs.reloaded-for')) {
  html = html.replace('</head>', `    <script>${freshness}<\/script>\n  </head>`);
}

await writeFile(join(dist, 'index.html'), html);
await writeFile(join(dist, '404.html'), redirectToIndex);
await writeFile(join(dist, '.nojekyll'), '');
console.log('PWA files written (build ' + buildId + ')');
