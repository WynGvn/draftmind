import { strict as assert } from 'node:assert';
import { execFileSync } from 'node:child_process';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { test } from 'node:test';
import { findFace, windowFromFace } from '../src/lib/faceWindow.ts';
import { headWindow } from '../src/lib/photoCrop.ts';

/** A painted photograph: a skin-coloured oval head on a green pitch, plus a shirt. */
function scene(
  w: number,
  h: number,
  head: { cx: number; cy: number; rx: number; ry: number },
  extra: (x: number, y: number) => [number, number, number] | null = () => null,
): Uint8Array {
  const rgb = new Uint8Array(w * h * 3);
  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      const i = (y * w + x) * 3;
      const dx = (x - head.cx) / head.rx;
      const dy = (y - head.cy) / head.ry;
      let px: [number, number, number];
      if (dx * dx + dy * dy <= 1) px = [198, 150, 118]; // skin
      else px = extra(x, y) ?? [46, 120, 54]; // grass
      rgb[i] = px[0]; rgb[i + 1] = px[1]; rgb[i + 2] = px[2];
    }
  }
  return rgb;
}

test('finds a head against a pitch', () => {
  const face = findFace(scene(140, 210, { cx: 70, cy: 40, rx: 14, ry: 18 }), 140, 210);
  assert.ok(face, 'a head that size should be found');
  assert.ok(Math.abs((face.x0 + face.x1) / 2 - 70) <= 3, 'centred horizontally');
  assert.ok(Math.abs((face.y0 + face.y1) / 2 - 40) <= 3, 'centred vertically');
});

test('prefers the head to a hand lower in the frame', () => {
  const rgb = scene(140, 210, { cx: 70, cy: 36, rx: 13, ry: 17 }, (x, y) =>
    // a bare hand of similar area, down by the hip
    (x - 40) ** 2 / 169 + (y - 170) ** 2 / 289 <= 1 ? [198, 150, 118] : null);
  const face = findFace(rgb, 140, 210);
  assert.ok(face);
  assert.ok((face.y0 + face.y1) / 2 < 90, 'the upper region wins');
});

test('ignores a face in the crowd', () => {
  const rgb = scene(140, 210, { cx: 70, cy: 120, rx: 20, ry: 26 }, (x, y) =>
    // a small spectator's face, high in the frame
    (x - 20) ** 2 / 25 + (y - 12) ** 2 / 36 <= 1 ? [198, 150, 118] : null);
  const face = findFace(rgb, 140, 210);
  assert.ok(face);
  assert.ok((face.y0 + face.y1) / 2 > 90, 'the subject wins over a distant spectator');
});

test('reports nothing when there is no skin to find', () => {
  const rgb = new Uint8Array(140 * 210 * 3);
  for (let i = 0; i < rgb.length; i += 3) { rgb[i] = 46; rgb[i + 1] = 120; rgb[i + 2] = 54; }
  assert.equal(findFace(rgb, 140, 210), null);
});

test('the window holds the whole head, with room above it', () => {
  const face = { x0: 56, y0: 22, x1: 84, y1: 58 };
  const win = windowFromFace(140, 210, face);
  assert.ok(win.x <= face.x0 && win.x + win.side >= face.x1, 'face fits horizontally');
  assert.ok(win.y <= face.y0 && win.y + win.side >= face.y1, 'face fits vertically');
  assert.ok(win.y < face.y0 - 4, 'there is hair above the brow');
  assert.ok(win.side >= (face.y1 - face.y0) * 2, 'the head is framed, not filled');
});

test('the window stays inside the photo', () => {
  for (const face of [{ x0: 0, y0: 0, x1: 20, y1: 24 }, { x0: 120, y0: 180, x1: 140, y1: 210 }]) {
    const win = windowFromFace(140, 210, face);
    assert.ok(win.x >= 0 && win.y >= 0, 'no negative origin');
    assert.ok(win.x + win.side <= 140.001 && win.y + win.side <= 210.001, 'no overrun');
  }
});

test('a measured face overrides the shape-based guess', () => {
  const guess = headWindow(250, 375);
  const measured = headWindow(250, 375, [40, 90, 120, 250, 375]);
  assert.deepEqual(measured, { side: 120, x: 40, y: 90 });
  assert.notDeepEqual(measured, guess);
});

test('a measurement taken against different pixels is not trusted', () => {
  // The photo at this URL was re-cropped; the stored window belongs to the old one.
  const win = headWindow(250, 375, [40, 90, 120, 500, 750]);
  assert.deepEqual(win, headWindow(250, 375), 'falls back rather than framing blind');
});

test('decodes a real image file end to end', async () => {
  const dir = mkdtempSync(join(tmpdir(), 'fs-focus-test-'));
  try {
    const png = join(dir, 'face.png');
    // A head on grass, drawn by ImageMagick so the bytes are a real encoded image.
    execFileSync('convert', ['-size', '250x375', 'xc:rgb(46,120,54)', '-fill', 'rgb(198,150,118)',
      '-draw', 'ellipse 125,70 17,23 0,360', `png:${png}`]);
    const { measureBuffer } = await import('../scripts/photoFocus.mts');
    const { readFileSync } = await import('node:fs');
    const focus = await measureBuffer(readFileSync(png), dir);
    assert.ok(focus, 'a face should be found in the drawn photo');
    const [x, y, side, w, h] = focus;
    assert.equal(w, 250); assert.equal(h, 375);
    assert.ok(x < 125 && x + side > 125, 'the window covers the head horizontally');
    assert.ok(y < 70 && y + side > 70, 'the window covers the head vertically');
    assert.ok(side < 250, 'a head this size is framed, not shown whole-frame');
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});

test('ImageMagick and ffmpeg agree on where the face is', async () => {
  const dir = mkdtempSync(join(tmpdir(), 'fs-focus-both-'));
  try {
    const jpg = join(dir, 'face.jpg');
    execFileSync('convert', ['-size', '250x375', 'xc:rgb(46,120,54)', '-fill', 'rgb(198,150,118)',
      '-draw', 'ellipse 125,70 17,23 0,360', '-quality', '95', `jpg:${jpg}`]);
    const { readFileSync } = await import('node:fs');
    const buf = readFileSync(jpg);

    const magick = await import('../scripts/photoFocus.mts');
    const viaMagick = await magick.measureBuffer(buf, dir);

    process.env.FS_DECODER = 'ffmpeg';
    const ff = await import(`../scripts/photoFocus.mts?ffmpeg`);
    const viaFfmpeg = await ff.measureBuffer(buf, dir);
    delete process.env.FS_DECODER;

    assert.ok(viaMagick && viaFfmpeg, 'both decoders should find the head');
    assert.deepEqual([viaMagick[3], viaMagick[4]], [viaFfmpeg[3], viaFfmpeg[4]], 'same photo size');
    for (let i = 0; i < 3; i++) {
      assert.ok(Math.abs(viaMagick[i] - viaFfmpeg[i]) <= 6, `window agrees within a few pixels (field ${i})`);
    }
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});
