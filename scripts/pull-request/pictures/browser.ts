import { existsSync } from "node:fs";
import { homedir } from "node:os";
import { join } from "node:path";
import { chromium } from "playwright-core";

/** The browser that takes the pictures and compares them. It has no profile, so it's signed in nowhere. */

const newest = (pattern: string) =>
  [...new Bun.Glob(pattern).scanSync({ cwd: homedir(), dot: true })]
    .sort((a, b) => a.localeCompare(b, "en", { numeric: true }))
    .at(-1);

/** Playwright's own, or the one that comes with T3 Code. */
function findBrowser(): string {
  const own = chromium.executablePath();
  if (own && existsSync(own)) return own;
  const found =
    newest(
      ".cache/ms-playwright/chromium_headless_shell-*/*/chrome-headless-shell",
    ) ?? newest(".t3/tools/chrome-headless-shell/*/*/chrome-headless-shell");
  if (found) return join(homedir(), found);
  throw new Error(
    "There's no browser. Run: bun x playwright-core@1.66.1 install --only-shell chromium",
  );
}

export const launchBrowser = () =>
  chromium.launch({
    executablePath: findBrowser(),
    // Text looks the same at every place on a page, so that it can be compared.
    args: ["--font-render-hinting=none", "--disable-lcd-text"],
    chromiumSandbox: false,
  });
