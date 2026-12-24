import type { CoverageChange, Share } from "./compare";

/** Draws how much is tested: of the changed code, and of all code before and after. */

/** For GitHub's own light and dark page. */
const COLORS = {
  light: {
    text: "#1f2328",
    quiet: "#59636e",
    fill: "#257de0",
    track: "#cce3fd",
    past: "#84b9f3",
  },
  dark: {
    text: "#f0f6fc",
    quiet: "#9198a1",
    fill: "#338ced",
    track: "#0f2f5c",
    past: "#1b64be",
  },
};
export type Look = keyof typeof COLORS;
export const LOOKS = Object.keys(COLORS) as Look[];

/** Never rounded up, so that 100% means every line. */
export const percent = ({ tested, total }: Share, digits = 0) => {
  if (total === 0) return "–";
  const by = 10 ** digits;
  return `${(Math.floor((tested / total) * 100 * by) / by).toFixed(digits)}%`;
};

const WIDTH = 720;
const BAR = { x: 330, width: 300, height: 10 };

export function draw(
  { changed, before, after }: CoverageChange,
  look: Look,
): string {
  const color = COLORS[look];
  const bar = (y: number, { tested, total }: Share, fill: string) => {
    const width = total === 0 ? 0 : (tested / total) * BAR.width;
    const shape = `x="${BAR.x}" y="${y}" height="${BAR.height}" rx="5"`;
    return `<rect ${shape} width="${BAR.width}" fill="${color.track}"/><rect ${shape} width="${width.toFixed(1)}" fill="${fill}"/>`;
  };
  const text = (x: number, y: number, words: string, style: string) =>
    `<text x="${x}" y="${y}" ${style}>${words}</text>`;
  const strong = `fill="${color.text}" font-weight="600"`;
  const quiet = `fill="${color.quiet}"`;
  const row = (y: number, name: string, share: Share, fill: string) =>
    [
      text(BAR.x - 14, y + 10, name, `${quiet} text-anchor="end"`),
      bar(y, share, fill),
      text(BAR.x + BAR.width + 14, y + 10, percent(share, 1), strong),
    ].join("");
  const lines = (share: Share) =>
    `${share.tested.toLocaleString("en-US")} of ${share.total.toLocaleString("en-US")} lines`;
  return `<svg xmlns="http://www.w3.org/2000/svg" width="${WIDTH}" height="132" viewBox="0 0 ${WIDTH} 132" role="img" font-family="-apple-system, 'Segoe UI', 'Noto Sans', Helvetica, Arial, sans-serif" font-size="14">
<title>${percent(changed)} of the changed code is tested. Of all code, it was ${percent(before, 1)} and is ${percent(after, 1)}.</title>
${text(0, 58, percent(changed), `fill="${color.text}" font-size="52" font-weight="600"`)}
${text(2, 86, "of the changed code is tested", `fill="${color.text}"`)}
${text(2, 106, lines(changed), quiet)}
${text(BAR.x, 26, "All code", strong)}
${row(46, "Before", before, color.past)}
${row(74, "After", after, color.fill)}
${text(BAR.x, 106, lines(after), quiet)}
</svg>
`;
}
