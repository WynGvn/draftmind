import { test } from 'node:test';
import assert from 'node:assert/strict';
import { headWindow } from '../src/lib/photoCrop.ts';

/** Where the window lands in the source image, as fractions, for easier reading. */
function frame(w: number, h: number) {
  const win = headWindow(w, h);
  return {
    side: win.side,
    coversTopFraction: (win.y + win.side) / h,
    widthFraction: win.side / w,
    centredX: Math.abs(win.x + win.side / 2 - w / 2) < 0.001,
    withinBounds: win.x >= -0.001 && win.y >= -0.001 && win.x + win.side <= w + 0.001 && win.y + win.side <= h + 0.001,
  };
}

test('a Premier League studio portrait frames the head, not the shirt', () => {
  // 220x280 is what premierleague.com serves.
  const f = frame(220, 280);
  assert.ok(f.centredX);
  assert.ok(f.withinBounds);
  assert.ok(f.coversTopFraction <= 0.55, `window reaches ${f.coversTopFraction} down the photo`);
  assert.ok(f.widthFraction < 0.7, 'the window should be narrower than the full width');
  assert.equal(headWindow(220, 280).y, 0, 'an upright photo keeps every pixel of its headroom');
});

test('a tall full-body photo still frames the top, where the head is', () => {
  const f = frame(240, 480);
  assert.ok(f.withinBounds);
  assert.ok(f.coversTopFraction < 0.35, `a standing player's head is not ${f.coversTopFraction} of the way down`);
});

test('a wide cutout is not zoomed into, because its head already fills it', () => {
  // ESPN serves 600x436 head-and-shoulders cutouts.
  const f = frame(600, 436);
  assert.ok(f.withinBounds);
  assert.ok(f.side > 400, `a cutout was cropped to ${f.side}px of 436 and would lose the head`);
  assert.ok(f.centredX);
});

test('a square photo keeps almost all of itself', () => {
  const f = frame(300, 300);
  assert.ok(f.withinBounds);
  assert.ok(f.side >= 270);
});

test('the window never leaves the image, whatever the shape', () => {
  for (const [w, h] of [[100, 1000], [1000, 100], [50, 60], [3000, 2000], [1, 1]]) {
    const f = frame(w, h);
    assert.ok(f.withinBounds, `window escaped the image at ${w}x${h}`);
    assert.ok(f.side > 0, `window had no size at ${w}x${h}`);
  }
});
