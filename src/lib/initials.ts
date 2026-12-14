/**
 * A player's initials, for when there is no photograph of him.
 *
 * Suffixes are dropped: "James Cook III" is JC, not JI, and a Jr. is not a J.
 */
export function initialsOf(name: string): string {
  const parts = name.replace(/\b(Jr|Sr|II|III|IV|V)\.?$/i, '').trim().split(/\s+/).filter(Boolean);
  if (!parts.length) return '?';
  if (parts.length === 1) return parts[0].slice(0, 2).toUpperCase();
  return (parts[0][0] + parts[parts.length - 1][0]).toUpperCase();
}
