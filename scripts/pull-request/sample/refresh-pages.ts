import assert from "node:assert/strict";
import { join } from "node:path";
import type { Browser, Page, Request } from "playwright-core";
import { PAGES } from "../pictures/pages";
import { ASSISTANT } from "./data";
import type { Sample } from "./start";
import { STATES } from "./states";

const SCROLLER = ".ls-shell > .frame > .scroll";
const RELEASE = "Release to refresh";
const PULLING = "Pull down to refresh";
const WRAPPER = "[data-pull-refresh]";
const CONTENT = "[data-pullable-content]";
const isRefresh = (request: Request) => !!request.headers()["next-action"];
const POLL = "**/freshness*";
const LIMIT = 10000;

async function touch(page: Page) {
  const cdp = await page.context().newCDPSession(page);
  return {
    at: (type: "touchStart" | "touchMove", x: number, y: number) =>
      cdp.send("Input.dispatchTouchEvent", { type, touchPoints: [{ x, y }] }),
    end: (type: "touchEnd" | "touchCancel" = "touchEnd") =>
      cdp.send("Input.dispatchTouchEvent", { type, touchPoints: [] }),
    close: () => cdp.detach(),
  };
}

async function gestureStart(
  page: Page,
  finger: Awaited<ReturnType<typeof touch>>,
  { resetTop = true } = {},
) {
  const points = await page.evaluate(
    ({ scroller, resetTop }) => {
      const area =
        document.querySelector(scroller) ??
        document.querySelector("[data-standalone-page]");
      if (!area) throw new Error("Missing page scroller");
      if (resetTop)
        (area.matches(scroller) ? area : document.scrollingElement)?.scrollTo(
          0,
          0,
        );
      const { left, top, width } = area.getBoundingClientRect();
      const points: Array<{ x: number; y: number }> = [];
      for (const dy of [12, 28, 48, 72, 112, 160, 200, 240, 280]) {
        for (const dx of [
          width / 2,
          width / 3,
          24,
          width - 24,
          14,
          width - 14,
        ]) {
          const x = left + dx;
          const y = top + dy;
          const target = document.elementFromPoint(x, y);
          if (
            target &&
            area.contains(target) &&
            !target.closest("a,button,input,select,textarea,label")
          )
            points.push({ x, y });
        }
      }
      return points;
    },
    { scroller: SCROLLER, resetTop },
  );
  for (const { x, y } of points) {
    await page.evaluate((scroller) => {
      delete document.documentElement.dataset.testPullSurface;
      document.addEventListener(
        "touchstart",
        (event) => {
          // Chromium can retarget a finger press to a link near the coordinates.
          const target = event.target;
          if (
            !(target instanceof Element) ||
            target.closest(
              'a,button,input,select,textarea,label,code,pre,[contenteditable],dialog,[role="dialog"],.ls-code,.ls-code-input',
            )
          )
            return;
          const area =
            target.closest(scroller) ??
            target.closest("[data-standalone-page]");
          if (!area) return;
          for (
            let node: Element | null = target;
            node && node !== area;
            node = node.parentElement
          ) {
            const { overflowX, overflowY } = getComputedStyle(node);
            if (
              /auto|scroll/.test(overflowX) &&
              node.scrollWidth > node.clientWidth
            )
              return;
            if (
              /auto|scroll/.test(overflowY) &&
              node.scrollHeight > node.clientHeight
            )
              return;
          }
          document.documentElement.dataset.testPullSurface = "yes";
        },
        { capture: true, once: true },
      );
    }, SCROLLER);
    await finger.at("touchStart", x, y);
    if (
      await page.evaluate(
        () => document.documentElement.dataset.testPullSurface === "yes",
      )
    )
      return { x, y };
    await finger.end("touchCancel");
  }
  throw new Error("No starting point for the page gesture");
}

export async function pull(page: Page) {
  const finger = await touch(page);
  try {
    const { x, y } = await gestureStart(page, finger);
    await finger.at("touchMove", x, y + 30);
    await page.locator(`${WRAPPER}[data-pull-refresh="pulling"]`).waitFor();
    await finger.at("touchMove", x, y + 130);
    await page.locator(`${WRAPPER}[data-pull-refresh="ready"]`).waitFor();
    await finger.end();
  } finally {
    await finger.close();
  }
}

async function session(
  browser: Browser,
  sample: Sample,
  width: number,
  path: string,
  {
    colorScheme = "light",
    blockPolling = true,
    touchScreen = width === 390,
    signedIn = true,
  }: {
    colorScheme?: "light" | "dark";
    blockPolling?: boolean;
    touchScreen?: boolean;
    signedIn?: boolean;
  } = {},
) {
  const page = await browser.newPage({
    viewport: { width, height: 844 },
    colorScheme,
    hasTouch: touchScreen,
    ignoreHTTPSErrors: true,
  });
  try {
    page.setDefaultTimeout(LIMIT);
    if (signedIn)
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
    if (blockPolling) await page.route(POLL, (route) => route.abort());
    await page.goto(sample.app + path, {
      waitUntil: "domcontentloaded",
      timeout: 15000,
    });
    await page.locator("[data-page-loading]").waitFor({ state: "hidden" });
    await page.getByText("Loading…", { exact: true }).waitFor({
      state: "hidden",
      timeout: 25000,
    });
    if (path === "/home-connection") {
      await page
        .locator(".ls-pagehead")
        .getByText("Checking…", { exact: true })
        .waitFor({ state: "hidden", timeout: 25000 });
    }
    await page
      .getByRole("button", { name: "Refresh", exact: true })
      .and(page.locator("button:not([aria-disabled=true])"))
      .first()
      .waitFor();
    return page;
  } catch (error) {
    await page.close();
    throw error;
  }
}

function refreshResponse(
  page: Page,
  expectedStatus = 200,
  matches: (request: Request) => boolean = isRefresh,
) {
  return page.waitForResponse(
    (response) =>
      matches(response.request()) &&
      (response.ok() || response.status() === expectedStatus),
    { timeout: 25000 },
  );
}

async function checkPage(
  browser: Browser,
  sample: Sample,
  width: number,
  path: string,
  { isNotFound = false, signedIn = true } = {},
) {
  const page = await session(browser, sample, width, path, { signedIn });
  try {
    const scroller = page.locator(SCROLLER);
    const framed = (await scroller.count()) > 0;
    if (framed) {
      await page.getByText(/Reconnecting/).waitFor();
    }
    assert(
      await page.evaluate((selector) => {
        const scroll = document.querySelector(selector);
        return (
          document.documentElement.scrollWidth === innerWidth &&
          (!scroll || scroll.scrollWidth <= scroll.clientWidth)
        );
      }, SCROLLER),
      "Page scrolls horizontally",
    );
    let reloaded = false;
    const responses: number[] = [];
    const matches = framed
      ? isRefresh
      : (request: Request) =>
          request.headers().rsc === "1" &&
          !request.headers()["next-router-prefetch"] &&
          new URL(request.url()).pathname ===
            new URL(path, sample.app).pathname;
    page.on("request", (request) => {
      if (request.resourceType() === "document") reloaded = true;
    });
    page.on("response", (response) => {
      if (matches(response.request())) responses.push(response.status());
    });
    const started = performance.now();
    try {
      await Promise.all([
        refreshResponse(page, isNotFound ? 404 : 200, matches),
        width === 390
          ? pull(page)
          : page
              .getByRole("button", { name: "Refresh", exact: true })
              .first()
              .press("Enter"),
      ]);
    } catch (error) {
      console.error(
        "Refresh response statuses",
        responses,
        await page.getByRole("status").allTextContents(),
      );
      throw error;
    }
    await page
      .getByText("Refreshing…", { exact: true })
      .waitFor({ state: "hidden" });
    if (isNotFound) {
      // Next can reopen the document when the address has no matching route.
      await page
        .getByRole("heading", { name: "There's no page here" })
        .waitFor();
      assert.equal(
        new URL(page.url()).pathname,
        new URL(path, sample.app).pathname,
      );
    } else {
      assert(!reloaded, "Refresh reloaded the document");
    }
    console.log(width, path, Math.round(performance.now() - started), "ms");
  } finally {
    await page.close();
  }
}

async function checkRecovery(browser: Browser, sample: Sample) {
  const page = await session(browser, sample, 390, "/approvals?view=requests");
  try {
    const menu = page.getByRole("button", { name: /Menu/ });
    const waiting = page.getByRole("region", { name: /Waiting for you/ });
    const ids = await waiting.getByRole("link").evaluateAll((links) =>
      links.flatMap((link) => {
        const match = new URL((link as HTMLAnchorElement).href).pathname.match(
          /^\/approvals\/([0-9a-f-]{36})$/,
        );
        return match?.[1] ? [match[1]] : [];
      }),
    );
    await page.getByText(/Reconnecting/).waitFor();
    const before = Number((await menu.innerText()).match(/\d+/)?.[0]);
    assert(before > 1, "Expected the initial waiting badge");
    const { rows } = await sample.database.query<{ id: string }>(
      `update approvals set status = 'denied', changed_at = now()
       where id = (
         select id from approvals where id = any($1::uuid[]) and status = 'waiting' limit 1
       )
       returning id`,
      [ids],
    );
    const denied = rows[0]?.id;
    assert(denied, "Expected a visible synthetic waiting approval");
    const item = waiting.locator(`a[href="/approvals/${denied}"]`);
    await item.waitFor();
    const started = performance.now();
    await pull(page);
    await item.waitFor({ state: "hidden" });
    await page.waitForFunction((count) => {
      const buttons = document.querySelectorAll(
        'button[aria-haspopup="dialog"]',
      );
      return Array.from(buttons).some(
        (button) =>
          button.textContent?.trim().match(/^Menu\s*(\d+)$/)?.[1] ===
          String(count),
      );
    }, before - 1);
    console.log(
      "Approval and badge with polling blocked",
      Math.round(performance.now() - started),
      "ms",
    );
  } finally {
    await page.close();
  }
}

async function checkScroll(browser: Browser, sample: Sample) {
  const page = await session(
    browser,
    sample,
    1440,
    `/agents/${ASSISTANT}/api/spotify`,
  );
  try {
    await page.setViewportSize({ width: 1440, height: 600 });
    await page.getByText(/Reconnecting/).waitFor();
    const refresh = page
      .getByRole("button", { name: "Refresh", exact: true })
      .first();
    await refresh.focus();
    const scroller = page.locator(SCROLLER);
    const before = await scroller.evaluate((area) => {
      area.scrollTop = 96;
      return area.scrollTop;
    });
    assert(before > 0, "The fixture must be long enough to scroll");
    await Promise.all([refreshResponse(page), page.keyboard.press("Enter")]);
    await page
      .getByRole("status")
      .filter({ hasText: "Page refreshed." })
      .waitFor();
    assert.equal(await scroller.evaluate((area) => area.scrollTop), before);
  } finally {
    await page.close();
  }
}

async function checkExclusions(browser: Browser, sample: Sample) {
  const page = await session(browser, sample, 390, "/tasks");
  try {
    await page.getByText(/Reconnecting/).waitFor();
    const finger = await touch(page);
    let refreshes = 0;
    page.on("request", (request) => {
      if (isRefresh(request)) refreshes++;
    });
    try {
      const { x, y } = await gestureStart(page, finger);
      await finger.at("touchMove", x, y + 40);
      await finger.end();
      assert.equal(
        await page.locator(`${WRAPPER}[data-pull-refresh="ready"]`).count(),
        0,
      );
      await finger.at("touchStart", x, y);
      await finger.at("touchMove", x, y + 130);
      await page.locator(`${WRAPPER}[data-pull-refresh="ready"]`).waitFor();
      await finger.end("touchCancel");
      await page.locator(`${WRAPPER}[data-pull-refresh="idle"]`).waitFor();

      await finger.at("touchStart", x, y);
      await finger.at("touchMove", x, y + 130);
      await page.locator(`${WRAPPER}[data-pull-refresh="ready"]`).waitFor();
      await page
        .locator(CONTENT)
        .dispatchEvent("pointercancel", { pointerType: "touch" });
      await page.locator(`${WRAPPER}[data-pull-refresh="idle"]`).waitFor();
      await finger.end();

      for (const surface of ["pre", "scroller", "dialog", "sheet", "menu"]) {
        await page.evaluate(
          ({ scroller, surface }) => {
            const area = document.querySelector(scroller);
            if (!area) throw new Error("Missing page scroller");
            const fixture = document.createElement(
              surface === "pre" ? "pre" : "div",
            );
            fixture.id = "excluded-surface";
            fixture.style.cssText =
              "position:fixed;inset:100px 30px auto;height:200px;z-index:10000;background:black";
            if (surface === "scroller") {
              fixture.style.overflow = "auto";
              const content = document.createElement("div");
              content.style.height = "500px";
              fixture.append(content);
            }
            if (surface === "menu") fixture.setAttribute("role", "menu");
            if (surface === "dialog" || surface === "sheet") {
              fixture.setAttribute("role", "dialog");
              fixture.setAttribute("aria-modal", String(surface === "sheet"));
            }
            area.append(fixture);
          },
          { scroller: CONTENT, surface },
        );
        await finger.at("touchStart", 150, 150);
        await finger.at("touchMove", 150, 280);
        assert.equal(
          await page.locator(`${WRAPPER}[data-pull-refresh="ready"]`).count(),
          0,
          surface,
        );
        await finger.end();
        if (surface === "scroller") {
          await finger.at("touchStart", 150, 250);
          await finger.at("touchMove", 150, 150);
          await finger.end();
          await page.waitForFunction(
            () =>
              (document.querySelector("#excluded-surface")?.scrollTop ?? 0) > 0,
          );
        }
        await page
          .locator("#excluded-surface")
          .evaluate((element) => element.remove());
      }
    } finally {
      await finger.close();
    }
    assert.equal(refreshes, 0, "An excluded gesture refreshed the page");

    const draft = page.getByRole("combobox", {
      name: "Find a task or add a filter",
    });
    const original = await draft.inputValue();
    await draft.fill("unsaved");
    await draft.blur();
    await pull(page);
    await page.getByText(/Finish editing/).waitFor();
    assert.equal(await draft.inputValue(), "unsaved");
    assert.equal(refreshes, 0, "Refresh replaced an unsaved draft");
    await Promise.all([
      refreshResponse(page),
      (async () => {
        await draft.fill(original);
        await draft.blur();
      })(),
    ]);
  } finally {
    await page.close();
  }
}

async function checkAwayFromTop(browser: Browser, sample: Sample) {
  const page = await session(
    browser,
    sample,
    390,
    `/agents/${ASSISTANT}/api/spotify`,
  );
  const finger = await touch(page);
  try {
    await page.setViewportSize({ width: 390, height: 580 });
    const scroller = page.locator(SCROLLER);
    const before = await scroller.evaluate((area) => {
      area.scrollTop = 96;
      return area.scrollTop;
    });
    assert(before > 0, "The fixture must be long enough to scroll");
    let requests = 0;
    page.on("request", (request) => {
      if (isRefresh(request)) requests++;
    });
    const { x, y } = await gestureStart(page, finger, { resetTop: false });
    await finger.at("touchMove", x, y + 135);
    await finger.end();
    assert.equal(
      await page.locator(WRAPPER).getAttribute("data-pull-refresh"),
      "idle",
    );
    assert.equal(requests, 0);
    await page.waitForFunction(
      ({ selector, before }) =>
        (document.querySelector(selector)?.scrollTop ?? before) < before,
      { selector: SCROLLER, before },
    );
  } finally {
    await finger.close();
    await page.close();
  }
}

export async function capturePullRefresh(
  sample: Sample,
  browser: Browser,
  folder: string,
) {
  for (const width of [390, 1440]) {
    for (const colorScheme of ["light", "dark"] as const) {
      const page = await session(
        browser,
        sample,
        width,
        "/approvals?view=requests",
        {
          blockPolling: false,
          colorScheme,
          touchScreen: true,
        },
      );
      const finger = await touch(page);
      const response = Promise.withResolvers<void>();
      try {
        await page.getByRole("region", { name: /Waiting for you/ }).waitFor();
        await page.waitForResponse(
          (reply) =>
            reply.url().includes("/freshness?page=approvals") && reply.ok(),
        );
        if (width === 390) {
          await page.evaluate(() => {
            document.documentElement.style.setProperty(
              "--safe-area-top",
              "59px",
            );
            document.documentElement.style.setProperty(
              "--safe-area-bottom",
              "34px",
            );
          });
        }
        const content = page.locator(CONTENT);
        const wrapper = page.locator(WRAPPER);
        const menu = page.getByRole("button", { name: /^Menu/ });
        const initial = await content.boundingBox();
        assert(initial);
        const menuBefore = width === 390 ? await menu.boundingBox() : null;
        const shot = async (name: string) => {
          const text =
            name === "pulling"
              ? PULLING
              : name === "ready"
                ? RELEASE
                : "Refreshing…";
          if (["pulling", "ready", "refreshing"].includes(name)) {
            const indicator = wrapper
              .locator("[aria-hidden]")
              .getByText(text, { exact: true });
            await indicator.waitFor();
            if (width === 390 && name !== "pulling") {
              const box = await indicator.boundingBox();
              assert(box && box.y >= 59, "Status text crosses the top inset");
              const visible = await indicator.evaluate((badge) => {
                const inset = badge.getBoundingClientRect();
                badge.style.pointerEvents = "auto";
                const hit = document.elementFromPoint(
                  inset.x + inset.width / 2,
                  inset.y + inset.height / 2,
                );
                badge.style.removeProperty("pointer-events");
                return badge.contains(hit);
              });
              assert(visible, "The sticky header covers the refresh indicator");
            }
          }
          const fits = await page
            .locator(SCROLLER)
            .evaluate((area) => area.scrollWidth <= area.clientWidth + 1);
          assert(fits, "Pulling introduces horizontal overflow");
          if (menuBefore)
            assert.deepEqual(await menu.boundingBox(), menuBefore);
          await page.screenshot({
            path: join(folder, `${width}-${colorScheme}-${name}.png`),
            timeout: 15_000,
          });
        };
        const offset = async () => {
          const box = await content.boundingBox();
          assert(box);
          return box.y - initial.y;
        };
        let requests = 0;
        let documents = 0;
        let fail = false;
        page.on("request", (request) => {
          if (request.resourceType() === "document") documents++;
        });
        await page.route("**/approvals?view=requests", async (route) => {
          if (!isRefresh(route.request())) return route.continue();
          requests++;
          if (fail) return route.abort();
          await response.promise;
          return route.continue();
        });
        await shot("idle");
        const { x, y } = await gestureStart(page, finger);
        await finger.at("touchMove", x, y + 40);
        await shot("pulling");
        const pulling = await offset();
        assert(pulling > 0 && pulling < 40);
        await finger.at("touchMove", x, y + 135);
        await shot("ready");
        assert((await offset()) > pulling);
        assert.equal(requests, 0);
        await finger.end();
        await shot("refreshing");
        if (width === 390 && colorScheme === "dark") {
          await page.emulateMedia({ reducedMotion: "reduce" });
          assert.equal(
            await content.evaluate(
              (node) => getComputedStyle(node).transitionDuration,
            ),
            "0s",
          );
          assert.equal(
            await wrapper
              .locator(".ls-spinner")
              .evaluate((node) => getComputedStyle(node).animationName),
            "none",
          );
          await page.emulateMedia({ reducedMotion: "no-preference" });
        }
        const button = page.getByRole("button", {
          name: "Refreshing",
          exact: true,
        });
        assert.equal(await button.getAttribute("aria-disabled"), "true");
        await button.dispatchEvent("click");
        await finger.at("touchStart", x, y);
        await finger.at("touchMove", x, y + 135);
        await finger.end();
        assert.equal(requests, 1);
        response.resolve();
        await page
          .getByRole("status")
          .filter({ hasText: "Page refreshed." })
          .waitFor();
        await page.waitForFunction(
          ({ selector, y }) =>
            document.querySelector(selector)?.getBoundingClientRect().y === y,
          { selector: CONTENT, y: initial.y },
        );
        await shot("reset");
        if (menuBefore) assert.deepEqual(await menu.boundingBox(), menuBefore);
        assert.equal(await offset(), 0);
        assert.equal(documents, 0);
        assert.equal(requests, 1);
        assert.equal(await page.getByText(/Updates paused/).count(), 0);

        // An aborted refresh leaves the page and lets the owner retry in place.
        fail = true;
        await page
          .getByRole("button", { name: "Refresh", exact: true })
          .press("Enter");
        const retry = page.getByRole("button", {
          name: "Try again",
          exact: true,
        });
        await retry.waitFor();
        await page.waitForFunction(
          ({ selector, y }) =>
            document.querySelector(selector)?.getBoundingClientRect().y === y,
          { selector: CONTENT, y: initial.y },
        );
        assert.equal(await offset(), 0);
        await shot("error");
        fail = false;
        await retry.click();
        await retry.waitFor({ state: "hidden" });
        await page
          .getByRole("status")
          .filter({ hasText: "Page refreshed." })
          .waitFor();
        assert.equal(requests, 3);
        assert.equal(documents, 0);
        console.log(
          width,
          colorScheme,
          "pull, ready, one refresh, reset and error/retry",
        );
      } finally {
        response.resolve();
        await finger.close();
        await page.close();
      }
    }
  }
}

async function checkDesktopPanel(browser: Browser, sample: Sample) {
  const page = await session(browser, sample, 1440, "/agents", {
    touchScreen: true,
  });
  const finger = await touch(page);
  try {
    const panel = page.getByRole("complementary", {
      name: "Queue and activity",
    });
    const scroller = await page.locator(SCROLLER).boundingBox();
    const before = await panel.boundingBox();
    assert(scroller && before && before.x >= scroller.x + scroller.width);
    const { x, y } = await gestureStart(page, finger);
    await finger.at("touchMove", x, y + 135);
    await page.locator(`${WRAPPER}[data-pull-refresh="ready"]`).waitFor();
    assert.deepEqual(await panel.boundingBox(), before);
    await finger.end("touchCancel");
  } finally {
    await finger.close();
    await page.close();
  }
}

export async function checkRefreshInteractions(
  sample: Sample,
  browser: Browser,
) {
  const results = await Promise.allSettled([
    checkExclusions(browser, sample),
    checkScroll(browser, sample),
    checkAwayFromTop(browser, sample),
    checkDesktopPanel(browser, sample),
    checkPage(browser, sample, 390, "/not-allowed", { signedIn: false }),
    checkPage(browser, sample, 1440, "/nothing/here", { isNotFound: true }),
    checkRecovery(browser, sample),
  ]);
  const failures = results.flatMap((result) =>
    result.status === "rejected" ? [result.reason] : [],
  );
  if (failures.length)
    throw new AggregateError(failures, "Refresh interactions");
}

export async function checkRefresh(sample: Sample, browser: Browser) {
  const failures: unknown[] = [];
  for (const state of STATES) {
    await sample.states[state]();
    for (const plan of PAGES.filter((plan) => plan.state === state)) {
      const path = plan.resolve
        ? await plan.resolve(sample)
        : typeof plan.path === "string"
          ? plan.path
          : await plan.path(sample.database);
      assert(path, `Missing sample page: ${plan.name}`);
      const results = await Promise.allSettled(
        [390, 1440].map(async (width) => {
          try {
            await checkPage(browser, sample, width, path, {
              isNotFound: plan.isNotFound,
            });
          } catch (error) {
            // A streamed page can replace the hit target during a native touch.
            if (!(error instanceof Error) || error.name !== "TimeoutError")
              throw error;
            console.log(
              "Retrying refresh after browser timeout",
              width,
              plan.name,
            );
            await checkPage(browser, sample, width, path, {
              isNotFound: plan.isNotFound,
            });
          }
        }),
      );
      for (const [i, result] of results.entries()) {
        if (result.status === "rejected") {
          console.error(plan.name, [390, 1440][i], result.reason);
          failures.push(result.reason);
        }
      }
    }
    if (state === "in use") {
      try {
        await checkRefreshInteractions(sample, browser);
      } catch (error) {
        console.error("Refresh interactions", error);
        failures.push(error);
      }
    }
  }
  assert.equal(failures.length, 0, "Page refresh failures");
}
