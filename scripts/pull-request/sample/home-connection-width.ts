import assert from "node:assert/strict";
import type { Browser, Locator, Page } from "playwright-core";
import type { Sample } from "./start";

async function checkWidths(page: Page, parts: Record<string, Locator>) {
  const widths = await page.evaluate(() => {
    const shell = document.querySelector(".ls-shell > .frame > .scroll");
    return {
      viewport: innerWidth,
      document: document.documentElement.scrollWidth,
      shell: shell?.scrollWidth,
      shellViewport: shell?.clientWidth,
    };
  });
  assert.equal(widths.viewport, 390, "phone viewport");
  assert(widths.shellViewport && widths.shell, "app scroll container exists");
  assert(widths.document <= widths.viewport, "document overflows horizontally");
  assert(widths.shell <= widths.shellViewport, "app overflows horizontally");

  for (const [label, part] of Object.entries(parts)) {
    const bounds = await part.evaluate((node) => {
      const box = node.getBoundingClientRect();
      return {
        left: box.left,
        right: box.right,
        width: node.clientWidth,
        scroll: node.scrollWidth,
      };
    });
    assert(
      bounds.left >= -1 &&
        bounds.right <= widths.viewport + 1 &&
        bounds.scroll <= bounds.width + 1,
      `${label} overflows horizontally: ${JSON.stringify(bounds)}`,
    );
  }
}

/** bun scripts/pull-request/sample/freshness.ts home-connection-width */
export async function checkHomeConnectionWidth(
  sample: Sample,
  browser: Browser,
) {
  const page = await browser.newPage({
    viewport: { width: 390, height: 844 },
    isMobile: true,
    hasTouch: true,
  });
  page.setDefaultTimeout(6000);
  try {
    await page.context().addCookies(
      sample.cookies.map((pair) => {
        const split = pair.indexOf("=");
        return {
          name: pair.slice(0, split),
          value: pair.slice(split + 1),
          url: sample.app,
        };
      }),
    );
    await page.goto(`${sample.app}/home-connection`);
    const health = page.getByRole("region", { name: "Connection health" });
    const path = health.getByRole("region", { name: "Connection path" });
    const devices = path.getByRole("region", { name: "Local devices" });
    const connectors = page.locator(".ls-card").filter({
      has: page.getByText("Local connectors", { exact: true }),
    });
    const warning = page.getByRole("note").filter({
      hasText: "The machine at home runs an older CLI than this app.",
    });
    const command = warning.getByRole("group", { name: "Command" });
    const value = command.getByText(/sudo env HOME=/);
    const parts = {
      stats: health.locator("dl"),
      path,
      devices,
      connectors,
      warning,
      "command text": value,
    };
    await value.waitFor();
    await health.getByText("Tunnel round trip").waitFor();
    assert((await devices.getByRole("link").count()) >= 2);
    assert((await connectors.getByRole("link").count()) >= 2);
    await page.evaluate(() => document.fonts.ready.then(() => undefined));

    for (const colorScheme of ["light", "dark"] as const) {
      await page.emulateMedia({ colorScheme });
      await checkWidths(page, parts);
      console.log(`Home Connection fits at 390 px in ${colorScheme} mode.`);
    }

    // A command with an intrinsic minimum wider than the phone must fail
    // even when the app shell owns the scroll rather than the document.
    const oversized = await page.addStyleTag({
      content: ".ls-alert .ls-copyfield { min-width: 480px; }",
    });
    await assert.rejects(
      () => checkWidths(page, parts),
      /overflows horizontally/,
    );
    await oversized.evaluate((style) => style.parentNode?.removeChild(style));
    await checkWidths(page, parts);
    console.log("The width check caught the deliberately oversized command.");
  } finally {
    await page.close();
  }
}
