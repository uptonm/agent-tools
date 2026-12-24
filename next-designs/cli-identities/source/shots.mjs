// Takes the pictures: node shots.mjs <address of the built prototype> <folder for the pictures>
// Needs playwright-core, and a Chromium at $CHROME.
import { chromium } from "playwright-core";

const [app, out] = process.argv.slice(2);
/** Name, page, and which widths. "look" is what a phone shows before scrolling. */
const SHOTS = [
  ["1-machines", "p=machines", [390, 1280]],
  ["1-machine-separate", "p=machine&s=boris", [390, 1280]],
  ["1-machine-guarded", "p=machine&s=macbook", [390, 1280]],
  ["1-machine-new", "p=machine&s=fresh", [390]],
  ["1-machine-open", "p=machine&s=open", [390]],
  ["1-machine-root", "p=machine&s=root", [390]],
  ["2-add", "p=add&s=own", [390, 1280]],
  ["2-add-first-look", "p=add&s=own", ["look"]],
  ["2-add-shares-your-user", "p=add&s=shared", ["look"]],
  ["2-add-nothing-waiting", "p=add&s=nothing", [390]],
  ["2-add-can-become-root", "p=add&s=root", ["look"]],
  ["3-terminal-claude-code", "p=terminal&s=add-claude-code", [390]],
  ["3-terminal-codex", "p=terminal&s=add-codex", [390]],
  ["3-terminal-t3-code", "p=terminal&s=add-t3-code", [390]],
  ["4-terminal-you", "p=terminal&s=you", [390]],
  ["4-terminal-agent", "p=terminal&s=agent", [390]],
  ["4-terminal-signed-out", "p=terminal&s=empty", [390]],
  ["4-terminal-check", "p=terminal&s=check", [390]],
];
const only = process.env.ONLY;

const browser = await chromium.launch({ executablePath: process.env.CHROME });
for (const [name, query, widths] of SHOTS) {
  if (only && !name.includes(only)) continue;
  for (const w of widths) {
    const width = w === "look" ? 390 : w;
    const height = width === 390 ? 844 : 800;
    const page = await browser.newPage({ viewport: { width, height }, deviceScaleFactor: 2 });
    await page.goto(`${app}/index.html?${query}`);
    await page.evaluate(() => document.fonts.ready);
    if (w !== "look") {
      // The frame scrolls inside itself. Make the window as tall as what's in it.
      const more = await page.evaluate(() => {
        let most = Math.max(0, document.documentElement.scrollHeight - innerHeight);
        for (const each of document.querySelectorAll("*")) most = Math.max(most, each.scrollHeight - each.clientHeight > 1 && getComputedStyle(each).overflowY !== "visible" ? each.scrollHeight - each.clientHeight : 0);
        return most;
      });
      if (more > 0) await page.setViewportSize({ width, height: height + more });
    }
    await page.waitForTimeout(150);
    const file = `${out}/${name}-${w === "look" ? 390 : w}.png`;
    // A terminal is as long as what it printed.
    if (name.includes("terminal")) await page.locator(".id-term").screenshot({ path: file });
    else await page.screenshot({ path: file });
    console.log(file);
    await page.close();
  }
}
await browser.close();
