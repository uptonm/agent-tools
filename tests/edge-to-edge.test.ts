import { expect, test } from "bun:test";
import { join } from "node:path";
import {
  pageViewport,
  statusBarStyle,
  themeColors,
} from "../apps/mcp/app/viewport";

// UPT-496: the installed iPhone PWA is edge-to-edge. The page extends under the
// status bar and home indicator, and interactive content keeps the safe-area
// insets. Emulation can't prove standalone iOS: Mike checks it on his phone.
const APP = join(import.meta.dir, "../apps/mcp");
const BUILT = join(import.meta.dir, "../packages/design-kit/built");

const read = (path: string) => Bun.file(path).text();

test("the page draws under the notch and home indicator", () => {
  expect(pageViewport.viewportFit).toBe("cover");
  expect(pageViewport.width).toBe("device-width");
  expect(pageViewport.colorScheme).toBe("light dark");
});

test("the status bar is translucent so the page color shows through", () => {
  expect(statusBarStyle).toBe("black-translucent");
});

test("the status bar color follows light and dark themes", () => {
  const byMedia = Object.fromEntries(
    themeColors.map(({ media, color }) => [media, color]),
  );
  expect(byMedia["(prefers-color-scheme: light)"]).toMatch(/^#[0-9a-f]{6}$/i);
  expect(byMedia["(prefers-color-scheme: dark)"]).toMatch(/^#[0-9a-f]{6}$/i);
  expect(byMedia["(prefers-color-scheme: dark)"]).not.toBe(
    byMedia["(prefers-color-scheme: light)"],
  );
});

test("the installed app's theme color matches the dark page background", async () => {
  const manifest = JSON.parse(
    await read(join(APP, "app/manifest.webmanifest")),
  ) as { display: string; background_color: string; theme_color: string };
  const dark = themeColors.find((t) => t.media.includes("dark"))?.color ?? "";
  expect(manifest.display).toBe("standalone");
  expect(manifest.theme_color).toBe(dark);
  expect(manifest.background_color).toBe(dark);
});

test("the layout hands the viewport and the Apple status bar settings to Next", async () => {
  const layout = await read(join(APP, "app/layout.tsx"));
  expect(layout).toContain("export const viewport: Viewport = pageViewport;");
  expect(layout).toContain("appleWebApp: { capable: true, statusBarStyle }");
});

test("every safe-area edge is defined once in the kit", async () => {
  const kit = await read(join(BUILT, "kit.css"));
  for (const edge of ["top", "bottom", "left", "right"]) {
    expect(kit).toContain(
      `--safe-area-${edge}: env(safe-area-inset-${edge}, 0px);`,
    );
  }
});

test("the header, bottom menu and frame keep their insets on a phone", async () => {
  const [pageHeader, tabBar, shell, base] = await Promise.all([
    read(join(APP, "design/page-header.module.css")),
    read(join(APP, "frame/tab-bar.module.css")),
    read(join(APP, "frame/shell.module.css")),
    read(join(APP, "design/base.css")),
  ]);
  // The header's background reaches the status bar; its text starts below it.
  expect(pageHeader).toContain("padding: var(--safe-area-top)");
  // The bottom menu's background reaches the home indicator.
  expect(tabBar).toMatch(/padding:[^;]*var\(--safe-area-bottom\)/);
  // Landscape: side insets keep content off the notch and the rounded corners.
  expect(shell).toMatch(
    /padding: 0 var\(--safe-area-right\) 0 var\(--safe-area-left\)/,
  );
  expect(shell).toContain("padding-bottom: var(--safe-area-bottom);");
  // Sheets on a phone meet the screen edges and keep their controls inside.
  expect(base).toMatch(
    /padding: 0 var\(--safe-area-right\) var\(--safe-area-bottom\)\s+var\(--safe-area-left\)/,
  );
});

test("no page-level element forces horizontal scrolling", async () => {
  const shell = await read(join(APP, "frame/shell.module.css"));
  expect(shell).not.toMatch(/overflow-x:\s*(scroll|auto)\s*;\s*\}/);
  expect(shell).not.toMatch(/width:\s*100vw/);
});

test("overscroll rules are unchanged: the standalone page and the frame keep none", async () => {
  const [base, shell] = await Promise.all([
    read(join(APP, "design/base.css")),
    read(join(APP, "frame/shell.module.css")),
  ]);
  expect(base).toContain("overscroll-behavior: none;");
  expect(shell).toContain("overscroll-behavior: none;");
});
