/**
 * Colour swatches. A variant's `hex` is either one colour ("#1d1d1f") or two joined by a comma
 * ("#1d1d1f,#7a4a2a") for a two-tone piece, drawn as a circle split diagonally in half.
 */
const HEX = /^#[0-9a-f]{6}$/i;

export function swatchColors(hex?: string | null): [string, string | null] {
  const [a, b] = String(hex || '').split(',').map(s => s.trim());
  return [HEX.test(a ?? '') ? a : '#333333', b && HEX.test(b) ? b : null];
}

/** CSS `background` value for a swatch: a flat colour, or a hard diagonal split for two tones. */
export function swatch(hex?: string | null) {
  const [a, b] = swatchColors(hex);
  return b ? `linear-gradient(135deg, ${a} 0 50%, ${b} 50% 100%)` : a;
}

/** Normalise what the admin saves: "#aaaaaa" or "#aaaaaa,#bbbbbb" (second ignored when equal or invalid). */
export function cleanSwatchHex(value: unknown, fallback = '#333333') {
  const [a, b] = String(value ?? '').split(',').map(s => s.trim().toLowerCase());
  const first = a && HEX.test(a) ? a : fallback;
  return b && HEX.test(b) && b !== first ? `${first},${b}` : first;
}
