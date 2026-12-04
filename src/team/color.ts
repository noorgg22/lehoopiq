/** Team colors that read well behind white text on a dark page. */

function luminance(hex: string): number {
  const v = hex.replace('#', '');
  const [r, g, b] = [0, 2, 4].map(i => parseInt(v.slice(i, i + 2), 16) / 255)
    .map(c => (c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4));
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
}

/** The primary color, or the secondary if the primary is too light or too dark; a neutral if both are. */
export function teamAccent(primary?: string, secondary?: string): string {
  for (const c of [primary, secondary]) {
    if (c && /^#[0-9a-f]{6}$/i.test(c)) {
      const l = luminance(c);
      if (l > 0.012 && l < 0.4) return c;
    }
  }
  return '#3A3F47';
}

/** ESPN logo for a team abbreviation (NY, GS, UTAH...). */
export const logoUrl = (abbr: string) => `https://a.espncdn.com/i/teamlogos/nba/500/${abbr.toLowerCase()}.png`;
export const headshotUrl = (id: string) => `https://a.espncdn.com/i/headshots/nba/players/full/${id}.png`;
