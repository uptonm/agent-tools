import type { CoverageChange, Share } from "./compare";

/** Draws how much is tested: of the changed code, and of all code before and after. */

const COLOR = {
  text: "#1f2328",
  quiet: "#59636e",
  fill: "#257de0",
  track: "#cce3fd",
  past: "#84b9f3",
  back: "#ffffff",
  line: "#d1d9e0",
};

/** Never rounded up, so that 100% means every line. */
export const percent = ({ tested, total }: Share, digits = 0) => {
  if (total === 0) return "–";
  const by = 10 ** digits;
  return `${(Math.floor((tested / total) * 100 * by) / by).toFixed(digits)}%`;
};

const WIDTH = 720;
const HEIGHT = 132;
const BAR = { x: 330, width: 300, height: 10 };

/** As wide as it's shown. */
export const CARD = { width: WIDTH + 40, height: HEIGHT + 16 };

/**
 * It has a background of its own. GitHub can't show one picture on its light
 * page and another on its dark one: those get no address that works without a
 * sign-in. So this one has to be readable on both.
 */
export function draw({ changed, before, after }: CoverageChange): string {
  const bar = (y: number, { tested, total }: Share, fill: string) => {
    const width = total === 0 ? 0 : (tested / total) * BAR.width;
    const shape = `x="${BAR.x}" y="${y}" height="${BAR.height}" rx="5"`;
    return `<rect ${shape} width="${BAR.width}" fill="${COLOR.track}"/><rect ${shape} width="${width.toFixed(1)}" fill="${fill}"/>`;
  };
  const text = (x: number, y: number, words: string, style: string) =>
    `<text x="${x}" y="${y}" ${style}>${words}</text>`;
  const strong = `fill="${COLOR.text}" font-weight="600"`;
  const quiet = `fill="${COLOR.quiet}"`;
  const row = (y: number, name: string, share: Share, fill: string) =>
    [
      text(BAR.x - 14, y + 10, name, `${quiet} text-anchor="end"`),
      bar(y, share, fill),
      text(BAR.x + BAR.width + 14, y + 10, percent(share, 1), strong),
    ].join("");
  const lines = (share: Share) =>
    `${share.tested.toLocaleString("en-US")} of ${share.total.toLocaleString("en-US")} lines`;
  return `<svg xmlns="http://www.w3.org/2000/svg" width="${CARD.width}" height="${CARD.height}" font-family="-apple-system, 'Segoe UI', 'Noto Sans', Helvetica, Arial, sans-serif" font-size="14">
<rect x="0.5" y="0.5" width="${CARD.width - 1}" height="${CARD.height - 1}" rx="8" fill="${COLOR.back}" stroke="${COLOR.line}"/>
<g transform="translate(24 10)">
${text(0, 58, percent(changed), `fill="${COLOR.text}" font-size="52" font-weight="600"`)}
${text(2, 86, "of the changed code is tested", `fill="${COLOR.text}"`)}
${text(2, 106, lines(changed), quiet)}
${text(BAR.x, 26, "All code", strong)}
${row(46, "Before", before, COLOR.past)}
${row(74, "After", after, COLOR.fill)}
${text(BAR.x, 106, lines(after), quiet)}
</g>
</svg>
`;
}
