import assert from "node:assert/strict";
import type { Browser, Page, Request } from "playwright-core";
import { OWNER } from "../../../tests/fake-clerk";
import { pull } from "./refresh-pages";
import type { Sample } from "./start";

const FRESHNESS = "**/freshness?page=*";
const STALE = "This page may be out of date.";
const RECONNECTING = "Updates paused. Reconnecting…";
const REFRESHING = "Refreshing page.";

async function session(
  browser: Browser,
  sample: Sample,
  width: number,
  colorScheme: "light" | "dark",
) {
  const page = await browser.newPage({
    viewport: { width, height: 900 },
    colorScheme,
    hasTouch: width === 390,
    ignoreHTTPSErrors: true,
  });
  page.setDefaultTimeout(10_000);
  await page.context().addCookies(
    sample.cookies.map((pair) => {
      const i = pair.indexOf("=");
      return {
        name: pair.slice(0, i),
        value: pair.slice(i + 1),
        url: sample.app,
      };
    }),
  );
  return page;
}

const isRender = (request: Request, path: string) =>
  (request.headers().rsc === "1" || !!request.headers()["next-action"]) &&
  new URL(request.url()).pathname === path;

function watchRenders(page: Page, path: string) {
  let renders = 0;
  page.on("request", (request) => {
    if (isRender(request, path)) renders++;
  });
  return () => renders;
}

const nextPoll = (page: Page, name: string) =>
  page.waitForResponse((response) =>
    response.url().endsWith(`/freshness?page=${name}`),
  );

const idle = (page: Page) =>
  page.getByText(REFRESHING, { exact: true }).waitFor({ state: "hidden" });

async function watchNotices(page: Page) {
  await page.addInitScript(
    (labels) => {
      const notices: string[] = [];
      Reflect.set(window, "freshnessNotices", notices);
      new MutationObserver(() => {
        for (const status of document.querySelectorAll('[role="status"]')) {
          const label = labels.find((label) =>
            status.textContent?.includes(label),
          );
          if (label && notices.at(-1) !== label) {
            notices.push(label);
          }
        }
      }).observe(document, {
        childList: true,
        subtree: true,
        characterData: true,
      });
    },
    [REFRESHING, RECONNECTING, STALE],
  );
  return () => page.evaluate(() => Reflect.get(window, "freshnessNotices"));
}

async function pauseClock(page: Page) {
  const now = await page.evaluate(() => Date.now());
  await page.clock.pauseAt(new Date(now + 300));
}

async function approvals(
  browser: Browser,
  sample: Sample,
  width: number,
  colorScheme: "light" | "dark",
) {
  const page = await session(browser, sample, width, colorScheme);
  try {
    const renders = watchRenders(page, "/approvals");
    const status = await watchNotices(page);
    await page.goto(`${sample.app}/approvals?view=requests`);
    const waiting = page.getByRole("region", { name: /Waiting for you/ });
    await waiting.waitFor();

    const versions = new Set<string>();
    for (let i = 0; i < 7; i++) {
      const response = await nextPoll(page, "approvals");
      assert(response.ok());
      versions.add((await response.json()).version);
    }
    const notices = await status();
    console.log(
      `${width}px ${colorScheme} Approvals idle: ${renders()} renders, ${versions.size} versions in 7 polls`,
      notices,
    );
    assert.equal(renders(), 0, "Cleared approvals must not refresh the inbox");
    assert.equal(versions.size, 1, "The same rows must yield the same version");
    assert.deepEqual(notices, [], "Unchanged data must not change the status");
    await idle(page);

    const item = waiting
      .locator('a[href^="/approvals/"]:not([href="/approvals/bulk"])')
      .first();
    const url = await item.getAttribute("href");
    assert(url);
    const id = url.split("?")[0]?.split("/").at(-1);
    const update = await sample.database.query(
      "update approvals set status = 'denied', changed_at = now() where id = $1 and status = 'waiting'",
      [id],
    );
    assert.equal(update.rowCount, 1);
    await waiting.locator(`a[href="${url}"]`).waitFor({ state: "hidden" });
    await idle(page);
    await nextPoll(page, "approvals");
    assert.equal(
      renders(),
      1,
      "A real change should cause one automatic render",
    );

    await Promise.all([
      page.waitForResponse(
        (response) =>
          isRender(response.request(), "/approvals") && response.ok(),
      ),
      width === 390
        ? pull(page)
        : page
            .getByRole("button", { name: "Refresh", exact: true })
            .press("Enter"),
    ]);
    await idle(page);
    for (let i = 0; i < 3; i++) await nextPoll(page, "approvals");
    assert.deepEqual(await status(), [REFRESHING]);
    assert.equal(renders(), 2, "The owner can still refresh once on demand");
  } finally {
    await page.close();
  }
}

async function persistentMismatch(browser: Browser, sample: Sample) {
  const page = await session(browser, sample, 1440, "dark");
  try {
    const renders = watchRenders(page, "/agents");
    const status = await watchNotices(page);
    await page.clock.install();
    const ready = nextPoll(page, "agents");
    await page.goto(`${sample.app}/agents`);
    const initial = await ready;
    assert(initial.ok());
    const data = await initial.json();
    await pauseClock(page);

    let checks = 0;
    let mode: "behind" | "offline" | "current" = "behind";
    await page.route(FRESHNESS, (route) => {
      checks++;
      return route.fulfill({
        status: mode === "offline" ? 503 : 200,
        json: {
          ...data,
          version: mode === "behind" ? "unrendered-version" : data.version,
        },
      });
    });
    async function advance(ms: number) {
      const done = nextPoll(page, "agents");
      await page.clock.runFor(ms);
      await (await done).finished();
      await page.evaluate(
        () => new Promise<void>((done) => queueMicrotask(done)),
      );
    }

    const firstRender = page.waitForResponse((response) =>
      isRender(response.request(), "/agents"),
    );
    await advance(1000);
    assert((await firstRender).ok());
    await idle(page);
    for (let i = 0; i < 8; i++) await advance(1000);
    assert.equal(
      renders(),
      1,
      "An identical mismatch must not keep refreshing",
    );
    assert.equal(checks, 9, "Re-renders must keep just one poll cadence");
    assert(await page.getByText(STALE, { exact: true }).isVisible());
    assert(!(await page.getByText(RECONNECTING, { exact: true }).isVisible()));
    assert.deepEqual(await status(), [STALE]);

    await page.evaluate(() => {
      Object.defineProperty(document, "hidden", {
        configurable: true,
        value: true,
      });
      document.dispatchEvent(new Event("visibilitychange"));
      window.dispatchEvent(new Event("blur"));
    });
    await page.clock.runFor(30_000);
    assert.equal(checks, 9, "Hidden pages must suspend background polling");
    mode = "offline";
    const resumed = nextPoll(page, "agents");
    await page.evaluate(() => {
      Reflect.deleteProperty(document, "hidden");
      document.dispatchEvent(new Event("visibilitychange"));
      window.dispatchEvent(new Event("focus"));
    });
    assert.equal((await resumed).status(), 503);
    await page.getByText(RECONNECTING, { exact: true }).waitFor();
    await advance(2000);
    assert.equal(renders(), 1, "An offline poll must not start a render");

    mode = "current";
    const recovered = nextPoll(page, "agents");
    await page.evaluate(() => window.dispatchEvent(new Event("online")));
    assert((await recovered).ok());
    await page
      .getByText(RECONNECTING, { exact: true })
      .waitFor({ state: "hidden" });
    await page.getByText(STALE, { exact: true }).waitFor({ state: "hidden" });
    await advance(1000);
    assert.equal(renders(), 1, "Unchanged data after recovery must stay idle");
    assert.deepEqual(await status(), [STALE, RECONNECTING]);

    // Skip a quiet minute, then test real timer firings, not just the delay calculation.
    const quiet = nextPoll(page, "agents");
    await page.clock.fastForward(61_000);
    await (await quiet).finished();
    await page.evaluate(() => Promise.resolve());
    const before = checks;
    const quietChecks = 3;
    for (let i = 0; i < quietChecks; i++) {
      await page.clock.runFor(9000);
      assert.equal(checks, before + i, "A quiet tab must wait ten seconds");
      await advance(1000);
      assert.equal(checks, before + i + 1);
    }
    const active = nextPoll(page, "agents");
    await page.evaluate(() => {
      document.dispatchEvent(new Event("pointermove"));
      document.dispatchEvent(new Event("keydown"));
    });
    await (await active).finished();
    await advance(1000);
    assert.equal(
      checks,
      before + quietChecks + 2,
      "One immediate catch-up, then one active timer",
    );
    console.log(
      "Agents: one render for a persistent mismatch, one poll cadence, hidden suspension and offline recovery",
    );
  } finally {
    await page.close();
  }
}

async function quietSource(browser: Browser, sample: Sample) {
  const page = await session(browser, sample, 1440, "light");
  page.setDefaultTimeout(30_000);
  try {
    const status = await watchNotices(page);
    await page.clock.install();
    const ready = nextPoll(page, "connectors");
    await page.goto(`${sample.app}/connectors`, {
      waitUntil: "domcontentloaded",
    });
    await page
      .getByRole("heading", { name: "Connectors", exact: true })
      .waitFor();
    assert((await ready).ok());
    // Allow setup-related database changes to settle before testing a source-only recheck.
    const settled = await nextPoll(page, "connectors");
    assert(settled.ok());
    const data = await settled.json();
    await idle(page);
    await pauseClock(page);
    const previousNotices = (await status()).length;
    await page.route(FRESHNESS, (route) => route.fulfill({ json: data }));
    const render = page.waitForResponse((response) =>
      isRender(response.request(), "/connectors"),
    );
    await page.clock.fastForward(22_000);
    assert(
      (await render).ok(),
      "The provider status should still be rechecked",
    );
    await idle(page);
    assert.deepEqual(
      (await status()).slice(previousNotices),
      [],
      "Routine provider checks should stay quiet",
    );
    console.log("Connectors: routine provider recheck stayed quiet");
  } finally {
    await page.close();
  }
}

export async function checkSettling(sample: Sample, browser: Browser) {
  await sample.database.query(
    `insert into approvals (id, user_id, agent_id, service, tool, digest, connection, status, created_at, changed_at)
       select gen_random_uuid(), user_id, id, 'linear', 'linear_comment_on_issue', 'old-cleared', 'sample',
         'unknown', now() - interval '25 hours', now() - interval '25 hours'
       from agents where user_id = $1 limit 1`,
    [OWNER],
  );
  for (const width of [390, 1440]) {
    for (const scheme of ["light", "dark"] as const) {
      await approvals(browser, sample, width, scheme);
    }
  }
  await persistentMismatch(browser, sample);
  await quietSource(browser, sample);
}
