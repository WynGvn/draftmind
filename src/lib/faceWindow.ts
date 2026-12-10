/**
 * Where the face is in a photograph, found from the pixels.
 *
 * `headWindow` in ./photoCrop guesses the head's position from the shape of the image,
 * because that is all it has at render time. The guess holds for studio portraits and
 * breaks on everything else: a photographer who shoots a player from twenty yards away
 * puts his head in the top eighth of the frame, and no function of width and height can
 * know that. Measured over a full league, about a third of the badges came out as a
 * forehead, a shirt, or a figure too small to recognise.
 *
 * So the hourly build looks at the pixels instead and records where the face actually
 * is. This module is that look. It is deliberately dependency-free arithmetic over an
 * RGB buffer: the build decodes the photo with ImageMagick, which is already on the
 * runner, and hands the bytes here.
 *
 * It finds skin, not faces. Skin is a tight cluster in chromaticity once brightness is
 * divided out, which is what makes the test work across skin tones: what varies between
 * people is mostly how much light comes back, not the proportions of red to green. The
 * largest such region, preferring high ones, is the player's face often enough to be
 * worth doing — and when it is wrong, it is wrong on one player rather than on a league.
 */

export type Box = { x0: number; y0: number; x1: number; y1: number };

/** Is this pixel plausibly skin? Chromaticity first, then a YCbCr sanity check. */
function isSkin(r: number, g: number, b: number): boolean {
  const sum = r + g + b;
  // Near-black and near-white carry no reliable colour: a shadowed face and a white
  // shirt both land there, so neither is allowed to vote.
  if (sum < 90 || sum > 720) return false;
  const rn = r / sum;
  const gn = g / sum;
  if (rn <= 0.33 || rn >= 0.5) return false;
  if (gn <= 0.26 || gn >= 0.365) return false;
  if (r <= g || g < b - 8) return false;
  const y = 0.299 * r + 0.587 * g + 0.114 * b;
  const cb = 128 - 0.168736 * r - 0.331264 * g + 0.5 * b;
  const cr = 128 + 0.5 * r - 0.418688 * g - 0.081312 * b;
  return cb > 72 && cb < 132 && cr > 132 && cr < 180 && y > 35;
}

/**
 * The player's face in `rgb`, a tightly packed 8-bit RGB buffer `w` by `h`.
 *
 * Returns null when nothing in the frame looks like a face, which is the honest answer
 * for a goalkeeper photographed from the far touchline. The caller falls back to the
 * shape-based guess rather than inventing a position.
 */
export function findFace(rgb: Uint8Array | Uint8ClampedArray, w: number, h: number): Box | null {
  if (w <= 0 || h <= 0 || rgb.length < w * h * 3) return null;
  const n = w * h;
  const skin = new Uint8Array(n);
  for (let i = 0, p = 0; i < n; i++, p += 3) {
    if (isSkin(rgb[p], rgb[p + 1], rgb[p + 2])) skin[i] = 1;
  }

  // Connected regions of skin, flood-filled iteratively (a recursive fill overflows the
  // stack on a photo that is mostly skin).
  const seen = new Uint8Array(n);
  const stack = new Int32Array(n);
  type Comp = { area: number; cy: number; x0: number; y0: number; x1: number; y1: number };
  const comps: Comp[] = [];
  for (let start = 0; start < n; start++) {
    if (!skin[start] || seen[start]) continue;
    let sp = 0;
    stack[sp++] = start;
    seen[start] = 1;
    let area = 0, sumY = 0, x0 = w, x1 = -1, y0 = h, y1 = -1;
    while (sp > 0) {
      const q = stack[--sp];
      const qx = q % w;
      const qy = (q - qx) / w;
      area++; sumY += qy;
      if (qx < x0) x0 = qx;
      if (qx > x1) x1 = qx;
      if (qy < y0) y0 = qy;
      if (qy > y1) y1 = qy;
      if (qx > 0 && skin[q - 1] && !seen[q - 1]) { seen[q - 1] = 1; stack[sp++] = q - 1; }
      if (qx < w - 1 && skin[q + 1] && !seen[q + 1]) { seen[q + 1] = 1; stack[sp++] = q + 1; }
      if (qy > 0 && skin[q - w] && !seen[q - w]) { seen[q - w] = 1; stack[sp++] = q - w; }
      if (qy < h - 1 && skin[q + w] && !seen[q + w]) { seen[q + w] = 1; stack[sp++] = q + w; }
    }
    comps.push({ area, cy: sumY / area, x0, y0, x1, y1 });
  }
  if (comps.length === 0) return null;

  // A face is a compact blob of a certain squareness. A bare arm is long and thin; a
  // sunlit patch of pitch is wide and flat.
  const minArea = n * 0.0025;
  let cand = comps.filter((c) => {
    if (c.area < minArea) return false;
    const cw = c.x1 - c.x0 + 1;
    const ch = c.y1 - c.y0 + 1;
    return cw / ch < 2.6 && ch / cw < 3.2;
  });
  if (cand.length === 0) return null;

  // Spectators have faces too, and they are small. Anything far smaller than the biggest
  // candidate is background, whatever else recommends it.
  let biggest = 0;
  for (const c of cand) if (c.area > biggest) biggest = c.area;
  cand = cand.filter((c) => c.area >= biggest * 0.3);

  // Among what is left, the largest region wins, with height as the tie-break: hands and
  // forearms are real skin in the lower frame, and the head sits above them.
  let best = cand[0];
  let bestScore = -1;
  for (const c of cand) {
    const score = c.area / (1 + 2.2 * (c.cy / h));
    if (score > bestScore) { bestScore = score; best = c; }
  }
  return { x0: best.x0, y0: best.y0, x1: best.x1 + 1, y1: best.y1 + 1 };
}

/**
 * The square to cut, given a face found in an image `w` by `h` (same coordinates).
 *
 * The face region is the lit part — brow to chin, give or take. A head is taller than
 * that, mostly upward into hair, and a badge wants a little air around the head rather
 * than a face pressed against the edge.
 */
export function windowFromFace(w: number, h: number, face: Box): { side: number; x: number; y: number } {
  const faceH = face.y1 - face.y0;
  const headH = faceH * 1.75;
  const centreX = (face.x0 + face.x1) / 2;
  const centreY = face.y0 - faceH * 0.3 + headH / 2;
  // Never tighter than a fifth of the frame: below that the source pixels run out and a
  // close crop buys a blurred face rather than a visible one.
  const side = Math.min(Math.max(headH * 1.75, Math.min(w, h) * 0.22), Math.min(w, h));
  // Slightly above centre, so the shoulders fall away rather than the hair.
  const x = Math.max(0, Math.min(centreX - side / 2, w - side));
  const y = Math.max(0, Math.min(centreY - side * 0.52, h - side));
  return { side, x, y };
}
