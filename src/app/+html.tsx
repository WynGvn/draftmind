import { ScrollViewStyleReset } from 'expo-router/html';
import type { PropsWithChildren } from 'react';

/**
 * The HTML the web build is served inside.
 *
 * Without this file Expo ships a default shell that lets the document itself scroll, and
 * on a phone that produces the bug you see when you tap a search box: the keyboard opens,
 * iOS shrinks the visible area, and because the page is taller than the window the whole
 * thing slides — tab bar and all — instead of only the list underneath your finger. The
 * tab bar disappears off the bottom and the header slides off the top.
 *
 * The fix is to make the document exactly the size of the window and never scrollable, so
 * the only things that can scroll are the lists, which manage their own. `position: fixed`
 * on the body is what actually holds it still on iOS; height alone is not enough there.
 *
 * `interactive-widget=resizes-content` tells the browser to resize the page when the
 * keyboard appears rather than slide it, which is the same fix stated to the browser
 * instead of imposed on it. Not every browser honors it yet, hence both.
 */
const lockDocumentScroll = `
  html, body {
    height: 100%;
    margin: 0;
    overflow: hidden;
    /* Stop the rubber-band bounce dragging the page away from the tab bar. */
    overscroll-behavior: none;
  }
  body {
    position: fixed;
    inset: 0;
    width: 100%;
    -webkit-text-size-adjust: 100%;
  }
  #root {
    height: 100%;
    display: flex;
    flex-direction: column;
    overflow: hidden;
  }
  /* A list inside the app scrolls on its own, with momentum, and does not hand the
     gesture back to the page when it reaches the end. */
  #root [data-scrollable] {
    -webkit-overflow-scrolling: touch;
    overscroll-behavior: contain;
  }
`;

export default function Root({ children }: PropsWithChildren) {
  return (
    <html lang="en">
      <head>
        <meta charSet="utf-8" />
        <meta httpEquiv="X-UA-Compatible" content="IE=edge" />
        <meta
          name="viewport"
          content="width=device-width, initial-scale=1, maximum-scale=1, user-scalable=no, interactive-widget=resizes-content"
        />
        <meta name="apple-mobile-web-app-capable" content="yes" />
        <meta name="apple-mobile-web-app-status-bar-style" content="black-translucent" />
        <meta name="theme-color" content="#0B131E" />
        {/* Expo's own reset, which makes a ScrollView scroll itself rather than the page. */}
        <ScrollViewStyleReset />
        <style dangerouslySetInnerHTML={{ __html: lockDocumentScroll }} />
      </head>
      <body>{children}</body>
    </html>
  );
}
