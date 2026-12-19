import { strict as assert } from 'node:assert';
import { test } from 'node:test';
import { headWindow } from '../src/lib/photoCrop.ts';
import { SPORTS } from '../src/lib/sports.ts';

test('college football frames on the head but does not hunt for a face', () => {
  // Measured against real college photos: the detector reported a face in 112 of 114
  // and put the window on a jersey, a shoulder or a chest, because the face is behind
  // a facemask and the biggest skin-coloured shapes are arms. The plain assumption beat
  // it on every photo checked, so the measurement is off and the assumption stands.
  assert.equal(SPORTS.cfb.photoAlign, 'head');
  assert.equal(SPORTS.cfb.detectFaces, false);
});

test('soccer still measures, where faces are bare', () => {
  assert.equal(SPORTS.epl.photoAlign, 'head');
  assert.notEqual(SPORTS.epl.detectFaces, false);
});

test('an upright photo is cropped near the top, where a head is', () => {
  // A 250x394 Wikipedia thumbnail of a standing player.
  const win = headWindow(250, 394);
  assert.ok(win.y <= 394 * 0.02, 'barely off the top');
  assert.ok(win.x > 0 && win.x < 250, 'and horizontally centred');
  assert.ok(win.side < 250, 'zoomed in rather than showing the whole width');
});

test('a taller photo zooms in further, because the head is a smaller part of it', () => {
  const tall = headWindow(250, 500);
  const short = headWindow(250, 300);
  assert.ok(tall.side < short.side, 'more of the player in frame means a tighter crop');
});

test('a square cutout is left broadly alone', () => {
  const win = headWindow(250, 250);
  assert.ok(win.side > 250 * 0.85, 'already framed; do not zoom into it');
});

test('a measured face is used when it matches the photo it was measured on', () => {
  const win = headWindow(250, 394, [10, 20, 120, 250, 394]);
  assert.deepEqual(win, { side: 120, x: 10, y: 20 });
});

test('a measurement taken on different pixels is ignored', () => {
  // Photo URLs get reused when a source re-crops an image; a stale window would land
  // somewhere arbitrary on the new picture.
  const win = headWindow(250, 394, [10, 20, 120, 300, 500]);
  assert.notEqual(win.side, 120);
});

test('a window computed at build time carries the size it was computed against', () => {
  // The browser never reports an image's dimensions through React Native's load event,
  // so the build records them. Without this the app framed nothing on the web and every
  // photo showed its middle — on a standing player, his waist.
  const win = headWindow(250, 494);
  const stored = [Math.round(win.x), Math.round(win.y), Math.round(win.side), 250, 494];
  const replayed = headWindow(stored[3], stored[4], stored);
  assert.equal(replayed.side, stored[2], 'the stored window is used as given');
  assert.equal(replayed.x, stored[0]);
  assert.equal(replayed.y, stored[1]);
});

test('the window for a tall photo sits in its top third', () => {
  // Drew Mestemaker's photo: 250x494, a quarterback standing full length.
  const win = headWindow(250, 494);
  assert.ok(win.y + win.side < 494 / 3, 'the whole window is above the halfway line');
  assert.ok(win.side <= 250 * 0.31, 'and tight enough that a head fills it');
});
