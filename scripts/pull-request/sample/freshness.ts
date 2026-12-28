/** Run against a fresh "bun run sample" with its printed local sign-in URL. */
import assert from "node:assert/strict";
import type { Page } from "playwright-core";
import { launchBrowser } from "../pictures/browser";

const sign = new URL(process.argv[2] ?? "");
assert.equal(sign.hostname, "localhost");
assert.equal(sign.protocol, "http:");
assert.equal(sign.pathname, "/sample/sign-in");
const browser = await launchBrowser();
try {
  async function session(width: number, path: string) {
    const page = await browser.newPage({ viewport: { width, height: 844 } });
    page.setDefaultTimeout(6000);
    await page.route("**/*", (route) =>
      new URL(route.request().url()).origin === sign.origin
        ? route.continue()
        : route.abort(),
    );
    const ready = page.waitForResponse(
      (r) => r.url().includes("/freshness") && r.ok(),
    );
    await page.goto(`${sign.href}?to=${encodeURIComponent(path)}`);
    await ready;
    return page;
  }
  const phone = await session(390, "/approvals");
  const tasks = await session(1440, "/tasks?view=now");
  const writer = await session(1440, "/approvals");
  const first = phone
    .locator('a[href^="/approvals/"]:not([href="/approvals/bulk"]) .t')
    .first();
  const title = await first.textContent();
  assert(title);
  const selected = phone
    .getByText(title, { exact: true })
    .filter({ visible: true })
    .first();
  await selected.waitFor();
  console.log("Selected", title);
  const next = (page: Page) =>
    page.waitForResponse((r) => r.url().includes("/freshness?page=") && r.ok());
  async function measure(
    page: Page,
    name: string,
    change: () => Promise<void>,
    visible: () => Promise<void>,
  ) {
    let reload = false;
    page.on("request", (r) => {
      if (r.resourceType() === "document") reload = true;
    });
    await next(page);
    const start = performance.now();
    await change();
    await visible();
    await page.evaluate(
      () =>
        new Promise<void>((done) =>
          requestAnimationFrame(() => requestAnimationFrame(() => done())),
        ),
    );
    const ms = Math.round(performance.now() - start);
    console.log(name, ms, "ms");
    assert(!reload);
    assert(ms <= 2000);
  }
  const menu = phone.getByRole("button", { name: /Menu/ });
  const before = await menu.innerText();
  await measure(
    phone,
    "Approval and menu",
    () =>
      writer.getByRole("button", { name: "Deny", exact: true }).first().click(),
    async () => {
      await selected.waitFor({ state: "hidden" });
      assert.notEqual(await menu.innerText(), before);
    },
  );
  await writer.goto(`${sign.origin}/agents`);
  await measure(
    tasks,
    "Queue",
    () =>
      writer
        .getByRole("button", { name: "Pause agents and queue", exact: true })
        .click(),
    async () => {
      await tasks
        .getByText(/Queue paused/)
        .first()
        .waitFor();
    },
  );
  for (const page of [phone, tasks]) {
    assert(
      await page.evaluate(
        () => document.documentElement.scrollWidth === innerWidth,
      ),
    );
    await page.route("**/freshness*", (route) => route.abort());
    const stale = page.getByText(/Reconnecting/);
    await stale.waitFor();
    await page.unroute("**/freshness*");
    await page
      .getByRole("status")
      .getByRole("button", { name: "Refresh" })
      .click();
    await stale.waitFor({ state: "hidden", timeout: 1500 });
    console.log(page.url(), "recovered");
  }
} finally {
  await browser.close();
}
