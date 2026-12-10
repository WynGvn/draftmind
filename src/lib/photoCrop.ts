/**
 * A player's photo, framed on his head.
 *
 * Soccer is why this is not just `resizeMode="cover"`. These photos come from wherever
 * one exists — a league studio portrait, a Wikipedia infobox, a touchline shot — so they
 * arrive in every proportion and at every distance. `cover` fits the whole width into
 * the frame, which on a standing player means a thumbnail of his shirt with his head
 * clipped off the top.
 *
 * There is no face detection here, only the one thing true of nearly every photograph of
 * a footballer: he is upright, centred, and his head is at the top. So a square window is
 * cut from the upper middle of the image, sized as a fraction of its width rather than
 * its height — width tracks how wide the player is, and the head is a fairly steady
 * fraction of that, whether the photo stops at his chest or his boots.
 *
 * Images that are already square or wider are usually tight cutouts, and zooming those
 * the same amount would crop the head rather than frame it, so they get a gentler window.
 */
export function headWindow(w: number, h: number): { side: number; x: number; y: number } {
  const upright = h / w >= 1.1;
  // Of the width of an upright photo, head and shoulders occupy a bit over half.
  const side = upright ? Math.min(w * 0.58, h) : Math.min(w, h) * 0.92;
  return {
    side,
    x: (w - side) / 2,
    // A little air above the head, and never past the bottom of the image.
    y: Math.max(0, Math.min(h * 0.03, h - side)),
  };
}
