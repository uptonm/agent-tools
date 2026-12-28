/** bun scripts/pull-request/sample/freshness.ts builds HEAD in the same offline sandbox as the PR pictures. */
import assert from "node:assert/strict";
import { join } from "node:path";
import type { Page } from "playwright-core";
import { OWNER } from "../../../tests/fake-clerk";
import { findBrowser, launchBrowser } from "../pictures/browser";
import { git } from "../repo";
import { findQueue, runHeavy } from "../runs";
import { checkOut, newWork, skipTypes } from "../versions";

const [, , repo, executable, suite] = process.argv;
if (
  !repo ||
  repo === "settling" ||
  repo === "refresh" ||
  repo === "refresh-interactions" ||
  repo === "pull-wrapper" ||
  repo === "safe-area" ||
  repo === "home-connection-width"
) {
  const work = await newWork();
  const folder = join(work, "version");
  await checkOut(await git("rev-parse", "HEAD"), folder);
  await skipTypes(folder);
  const log = join(work, "log");
  if (repo === "pull-wrapper") console.log(`Screenshots: ${work}`);
  const code = await runHeavy(
    ["bun", import.meta.path, folder, findBrowser(), ...(repo ? [repo] : [])],
    { work, queue: findQueue(work), log },
  );
  console.log(await Bun.file(log).text());
  process.exit(code);
}

const { startSample } = await import("./start");
const { checkPages } = await import("./freshness-pages");
const sample = await startSample(repo, {
  realTime: true,
  olderHomeCli: suite === "home-connection-width",
});
const browser = await launchBrowser(executable);
if (
  suite === "settling" ||
  suite === "home-connection-width" ||
  suite === "pull-wrapper"
) {
  try {
    await sample.states["home only"]();
    await sample.states["in use"]();
    if (suite === "pull-wrapper") {
      const { capturePullRefresh, checkRefreshInteractions } = await import(
        "./refresh-pages"
      );
      await capturePullRefresh(sample, browser, process.cwd());
      await checkRefreshInteractions(sample, browser);
      const { checkSettling } = await import("./freshness-settling");
      await checkSettling(sample, browser);
      const { checkSafeAreas } = await import("./safe-area");
      await checkSafeAreas(sample, browser);
    } else if (suite === "settling") {
      const { checkSettling } = await import("./freshness-settling");
      await checkSettling(sample, browser);
    } else {
      const { checkHomeConnectionWidth } = await import(
        "./home-connection-width"
      );
      await checkHomeConnectionWidth(sample, browser);
    }
  } finally {
    await browser.close();
    await sample.stop();
  }
  process.exit(0);
}
if (suite === "safe-area") {
  try {
    const { checkSafeAreas } = await import("./safe-area");
    await checkSafeAreas(sample, browser);
  } finally {
    await browser.close();
    await sample.stop();
  }
  process.exit(0);
}
if (
  suite === "refresh" ||
  suite === "gestures" ||
  suite === "refresh-interactions"
) {
  try {
    const { checkRefresh, checkRefreshInteractions } = await import(
      "./refresh-pages"
    );
    if (suite === "refresh-interactions") {
      await sample.states["home only"]();
      await sample.states["in use"]();
      await checkRefreshInteractions(sample, browser);
    } else {
      await checkRefresh(sample, browser);
    }
  } finally {
    await browser.close();
    await sample.stop();
  }
  process.exit(0);
}
try {
  await sample.states.new();
  await sample.states["home only"]();
  await sample.states["in use"]();
  const machine = await sample.signInMachine();
  async function session(width: number, path: string) {
    const page = await browser.newPage({
      viewport: { width, height: 844 },
      hasTouch: width === 390,
      ignoreHTTPSErrors: true,
    });
    page.setDefaultTimeout(6000);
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
    const ready = page.waitForResponse(
      (r) => r.url().includes("/freshness?page=") && r.ok(),
    );
    await page.goto(sample.app + path);
    await ready;
    return page;
  }
  if (suite !== "foundation") await checkPages(sample, session, suite);
  if (suite !== "pages" && suite !== "github") {
    const phone = await session(390, "/approvals");
    const tasks = await session(1440, "/tasks?view=now");
    const editing = await session(1440, "/tasks");
    const draft = editing.getByRole("combobox", {
      name: "Find a task or add a filter",
    });
    await draft.fill("unsaved");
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
      page.waitForResponse(
        (r) => r.url().includes("/freshness?page=") && r.ok(),
      );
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
        writer
          .getByRole("button", { name: "Deny", exact: true })
          .first()
          .click(),
      async () => {
        await selected.waitFor({ state: "hidden" });
        assert.notEqual(await menu.innerText(), before);
      },
    );
    await tasks
      .locator("[data-project-header]")
      .filter({ hasText: "Launch" })
      .click();
    await tasks
      .getByText("Get the release ready", { exact: true })
      .first()
      .waitFor();
    const external = performance.now();
    const created = await machine.run(
      "linear",
      "create-issue",
      "--team=ENG",
      "--title=Check freshness from Linear",
      "--project=Launch",
      "--state=Todo",
      "--confirm",
    );
    assert(
      created.stdout.includes("Check freshness from Linear"),
      created.stderr,
    );
    await tasks
      .getByText("Check freshness from Linear", { exact: true })
      .first()
      .waitFor({ timeout: 25000 });
    const elapsed = Math.round(performance.now() - external);
    console.log("Linear", elapsed, "ms");
    assert(elapsed <= 25000);
    await measure(
      tasks,
      "Queue",
      async () => {
        await sample.database.query(
          "insert into pauses (user_id) values ($1)",
          [OWNER],
        );
      },
      async () => {
        await tasks
          .getByText(/Queue paused/)
          .first()
          .waitFor();
      },
    );
    await editing.getByText(/Changes available/).waitFor();
    assert.equal(await draft.inputValue(), "unsaved");
    await editing.close();
    const visibility = (hidden: boolean) =>
      phone.evaluate((value) => {
        Object.defineProperty(document, "hidden", {
          configurable: true,
          value,
        });
        document.dispatchEvent(new Event("visibilitychange"));
      }, hidden);
    await next(phone);
    await visibility(true);
    let polls = 0;
    phone.on("request", (r) => {
      if (r.url().includes("/freshness")) polls++;
    });
    await phone.waitForTimeout(2200);
    assert.equal(polls, 0);
    const back = next(phone);
    const returned = performance.now();
    await visibility(false);
    await back;
    assert(performance.now() - returned < 1000);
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
    await Promise.all([phone.close(), tasks.close(), writer.close()]);
  }
} finally {
  await browser.close();
  await sample.stop();
}
