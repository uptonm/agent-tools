type Color = { rgb_color: [number, number, number] } | { color_name: string };

/** Reads `#3050ff`, `48,80,255` or a name such as `blue`. Undefined when it's none of these. */
export function parseColor(text: string): Color | undefined {
  const value = text.trim().toLowerCase();
  const hex = value.match(/^#?([0-9a-f]{2})([0-9a-f]{2})([0-9a-f]{2})$/);
  if (hex) return toRgb(hex.slice(1).map((part) => Number.parseInt(part, 16)));
  if (/^\d{1,3}(,\s*\d{1,3}){2}$/.test(value)) {
    return toRgb(value.split(",").map(Number));
  }
  return /^[a-z]+$/.test(value) ? { color_name: value } : undefined;
}

function toRgb([red, green, blue]: number[]): Color | undefined {
  if (red === undefined || green === undefined || blue === undefined) return;
  if (Math.max(red, green, blue) > 255) return;
  return { rgb_color: [red, green, blue] };
}
