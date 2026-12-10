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
  const ratio = h / w;
  if (ratio < 1.1) {
    // Square or wider: a cutout that is already framed on the player. Leave it be.
    const side = Math.min(w, h) * 0.92;
    return { side, x: (w - side) / 2, y: Math.max(0, Math.min(h * 0.02, h - side)) };
  }
  // Upright, and the question is how much of him the photographer included.
  //
  // A head is a fairly steady share of a player's *width*, so a fixed fraction of the
  // image width worked for the Premier League's chest-up portraits. It does not travel:
  // La Liga's photos are overwhelmingly 250x375 Wikipedia thumbnails, where the same
  // fraction swallows the head, the shirt and the number, and the face arrives as a
  // thumbnail inside a thumbnail.
  //
  // What distinguishes the two is the aspect ratio, because a photographer who steps
  // back to include the legs also makes the frame taller. The head's share of the width
  // falls roughly as the square of that: measured against the photos these sources
  // actually serve, 0.67 of the width at 1.27, 0.48 at 1.50, 0.33 at 1.80.
  const fraction = Math.max(0.3, Math.min(0.95, 1.08 / (ratio * ratio)));
  const side = Math.min(w * fraction, h);
  return {
    side,
    x: (w - side) / 2,
    // Barely off the top: whatever air is above his head is all there is.
    y: Math.max(0, Math.min(h * 0.02, h - side)),
  };
}
