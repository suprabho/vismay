import type { PreviewPalette } from './types';

/**
 * A preview's palette, in the roles of the season-book spreads: a club-colour
 * ground for the first block, a near-black tint of it for the second, the
 * series gold for the story stat, headers and wins, an accent for losses and
 * a cool grey for draws.
 *
 * `entities.primary_color` is sampled from a crest, so it can be anything from
 * Dortmund's near-black to Tottenham's pale grey. The ground is that colour
 * pulled into a band where white text and gold marks both read on it.
 */

const GOLD = '#E7B94C';
const INK = '#15161A';
const CRIMSON = '#D7263D';
const DRAW = '#C9D1DC';
const WHITE = '#FFFFFF';
/** The series navy: the stand-in when a subject has no colour. */
const NAVY = '#164F91';

/** Grounds from the reference spreads and the competitions' own colours. */
const COMPETITION_GROUND: Record<string, string> = {
  'premier-league': '#3B1C6B',
  'champions-league': '#0E1E5B',
  'primera-division': '#8A1A14',
  bundesliga: '#9A0E18',
  'serie-a': '#0B4A8F',
  'ligue-1': '#10254F',
  eredivisie: '#9A4A0E',
  'primeira-liga': '#0B5A38',
  championship: '#23262E',
  'campeonato-brasileiro-serie-a': '#0B6A30',
  'europa-league': '#9A4208',
  'world-cup': '#6A2420',
  'european-championship': '#0B1F66',
};

type Rgb = [number, number, number];

function parse(hex: string): Rgb | null {
  const m = /^#?([0-9a-f]{6})$/i.exec(hex.trim());
  if (!m) return null;
  const n = parseInt(m[1]!, 16);
  return [(n >> 16) & 255, (n >> 8) & 255, n & 255];
}

function toHex([r, g, b]: Rgb): string {
  return `#${[r, g, b].map((v) => Math.round(Math.max(0, Math.min(255, v))).toString(16).padStart(2, '0')).join('')}`.toUpperCase();
}

function toHsl([r, g, b]: Rgb): [number, number, number] {
  const rn = r / 255, gn = g / 255, bn = b / 255;
  const max = Math.max(rn, gn, bn), min = Math.min(rn, gn, bn);
  const l = (max + min) / 2;
  const d = max - min;
  if (d === 0) return [0, 0, l];
  const s = d / (1 - Math.abs(2 * l - 1));
  let h = max === rn ? ((gn - bn) / d) % 6 : max === gn ? (bn - rn) / d + 2 : (rn - gn) / d + 4;
  h *= 60;
  if (h < 0) h += 360;
  return [h, s, l];
}

function fromHsl(h: number, s: number, l: number): Rgb {
  const c = (1 - Math.abs(2 * l - 1)) * s;
  const x = c * (1 - Math.abs(((h / 60) % 2) - 1));
  const m = l - c / 2;
  const [r, g, b] = h < 60 ? [c, x, 0] : h < 120 ? [x, c, 0] : h < 180 ? [0, c, x] : h < 240 ? [0, x, c] : h < 300 ? [x, 0, c] : [c, 0, x];
  return [(r + m) * 255, (g + m) * 255, (b + m) * 255];
}

function luminance([r, g, b]: Rgb): number {
  const f = (v: number) => {
    const c = v / 255;
    return c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4;
  };
  return 0.2126 * f(r) + 0.7152 * f(g) + 0.0722 * f(b);
}

/** WCAG contrast ratio between two hex colours. */
export function contrast(a: string, b: string): number {
  const la = luminance(parse(a) ?? [0, 0, 0]);
  const lb = luminance(parse(b) ?? [0, 0, 0]);
  return (Math.max(la, lb) + 0.05) / (Math.min(la, lb) + 0.05);
}

/** Mix `a` towards `b` by `t` (0 → a, 1 → b). */
export function mix(a: string, b: string, t: number): string {
  const ra = parse(a) ?? [0, 0, 0];
  const rb = parse(b) ?? [0, 0, 0];
  return toHex([ra[0] + (rb[0] - ra[0]) * t, ra[1] + (rb[1] - ra[1]) * t, ra[2] + (rb[2] - ra[2]) * t]);
}

/** The colour as a ground: its hue kept, its lightness held where white (and gold) text reads. */
export function groundOf(colour: string | null | undefined): string {
  const rgb = colour ? parse(colour) : null;
  if (!rgb) return NAVY;
  let [h, s, l] = toHsl(rgb);
  // A grey crest (Juventus, Tottenham) makes a slate ground, not a muddy one.
  if (s < 0.12) return toHex(fromHsl(220, 0.14, 0.2));
  // A near-black one (Newcastle, a crest sampled off its outline) has a hue only in name: lifting it to the
  // usual lightness at full saturation would paint the club a colour it doesn't wear. Keep it charcoal.
  if (l < 0.1) return toHex(fromHsl(h, Math.min(s, 0.25), 0.15));
  s = Math.min(s, 0.82);
  l = Math.min(Math.max(l, 0.2), 0.34);
  let out = toHex(fromHsl(h, s, l));
  // Yellows and greens stay bright at that lightness; darken until white clears AA for large text.
  while (contrast(out, WHITE) < 4.5 && l > 0.12) {
    l -= 0.02;
    out = toHex(fromHsl(h, s, l));
  }
  return out;
}

export function previewPalette(colour: string | null | undefined, competitionSlug?: string | null): PreviewPalette {
  const ground = (competitionSlug && COMPETITION_GROUND[competitionSlug]) || groundOf(colour);
  const [h] = toHsl(parse(ground) ?? [0, 0, 0]);
  const reddish = h < 28 || h > 330;
  // Crimson losses vanish on a red ground; the reference red spreads use ink there.
  const accent = reddish ? INK : CRIMSON;
  // Gold on an amber ground has nothing to stand against; white takes the highlight role.
  const highlight = contrast(ground, GOLD) >= 3 ? GOLD : WHITE;
  return { ground, ground2: mix(ground, '#07080C', 0.72), highlight, accent, draw: DRAW, text: WHITE };
}

/**
 * A club's line colour in a league race, drawn on the league's ground: its own
 * colour, lightened until it stands off the ground.
 */
export function lineColour(colour: string | null | undefined, ground: string, taken: string[] = []): string {
  const rgb = colour ? parse(colour) : null;
  let [h, s, l] = rgb ? toHsl(rgb) : [210, 0.1, 0.8];
  if (s < 0.12) { s = 0; l = Math.max(l, 0.82); } else { s = Math.max(s, 0.55); l = Math.max(l, 0.56); }
  let out = toHex(fromHsl(h, s, l));
  while (contrast(out, ground) < 3 && l < 0.9) {
    l += 0.04;
    out = toHex(fromHsl(h, s, l));
  }
  // Two clubs in the same red would be one line; shift the later one's lightness.
  let guard = 0;
  while (taken.some((t) => Math.abs(toHsl(parse(t)!)[0] - h) < 14 && Math.abs(toHsl(parse(t)!)[2] - l) < 0.1) && guard++ < 3) {
    l = l > 0.72 ? l - 0.16 : l + 0.14;
    out = toHex(fromHsl(h, s, Math.min(0.92, l)));
  }
  return out;
}

/**
 * Win, draw and loss marks on one of the two grounds. The accent is ink on a
 * red club's ground, which would vanish on the near-black second ground, so
 * losses fall back to crimson wherever the accent doesn't stand off.
 */
export function resultColours(palette: PreviewPalette, on: 'ground' | 'ground2' = 'ground'): Record<'W' | 'D' | 'L', string> {
  const bg = palette[on];
  return { W: palette.highlight, D: palette.draw, L: contrast(palette.accent, bg) >= 1.8 ? palette.accent : CRIMSON };
}
