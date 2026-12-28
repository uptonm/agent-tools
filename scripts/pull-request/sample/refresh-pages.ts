import assert from "node:assert/strict";
import type { Browser, Page } from "playwright-core";
import { PAGES } from "../pictures/pages";
import { ASSISTANT } from "./data";
import type { Sample } from "./start";
import { STATES } from "./states";

const SCROLLER = ".ls-shell > .frame > .scroll";
const RELEASE = "Release to refresh.";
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
) {
  const points = await page.evaluate((scroller) => {
    const area =
      document.querySelector(scroller) ??
      document.querySelector("[data-standalone-page]");
    if (!area) throw new Error("Missing page scroller");
    (area.matches(scroller) ? area : document.scrollingElement)?.scrollTo(0, 0);
    const { left, top, width } = area.getBoundingClientRect();
    const points: Array<{ x: number; y: number }> = [];
    for (const dy of [12, 28, 48, 72, 112, 160, 200, 240, 280]) {
      for (const dx of [width / 2, width / 3, 24, width - 24, 14, width - 14]) {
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
  }, SCROLLER);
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
    await page.getByText("Pull down to refresh.", { exact: true }).waitFor();
    await finger.at("touchMove", x, y + 130);
    await page.getByText(RELEASE, { exact: true }).waitFor();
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
) {
  const page = await browser.newPage({
    viewport: { width, height: 844 },
    hasTouch: width === 390,
    ignoreHTTPSErrors: true,
  });
  try {
    page.setDefaultTimeout(LIMIT);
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
    await page.route(POLL, (route) => route.abort());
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
      .getByRole("button", { name: /^(Refresh|Refreshing)$/ })
      .first()
      .waitFor();
    return page;
  } catch (error) {
    await page.close();
    throw error;
  }
}

function refreshResponse(page: Page, expectedStatus = 200) {
  return page.waitForResponse(
    (response) =>
      response.request().headers().rsc === "1" &&
      (response.ok() || response.status() === expectedStatus),
    { timeout: 25000 },
  );
}

async function checkPage(
  browser: Browser,
  sample: Sample,
  width: number,
  path: string,
  isNotFound = false,
) {
  const page = await session(browser, sample, width, path);
  try {
    const scroller = page.locator(SCROLLER);
    if (await scroller.count()) {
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
    page.on("request", (request) => {
      if (request.resourceType() === "document") reloaded = true;
    });
    page.on("response", (response) => {
      if (response.request().headers().rsc === "1")
        responses.push(response.status());
    });
    const started = performance.now();
    try {
      await Promise.all([
        refreshResponse(page, isNotFound ? 404 : 200),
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
    assert(isNotFound || !reloaded, "Refresh reloaded the document");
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
      .getByText("Refreshing…", { exact: true })
      .waitFor({ state: "hidden" });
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
      if (request.headers().rsc === "1") refreshes++;
    });
    try {
      const { x, y } = await gestureStart(page, finger);
      await finger.at("touchMove", x, y + 40);
      await finger.end();
      assert.equal(await page.getByText(RELEASE).count(), 0);
      await finger.at("touchStart", x, y);
      await finger.at("touchMove", x, y + 130);
      await page.getByText(RELEASE).waitFor();
      await finger.end("touchCancel");
      await page.getByText(RELEASE).waitFor({ state: "hidden" });

      for (const surface of ["pre", "scroller", "dialog", "sheet"]) {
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
            if (surface === "dialog" || surface === "sheet") {
              fixture.setAttribute("role", "dialog");
              fixture.setAttribute("aria-modal", String(surface === "sheet"));
            }
            area.append(fixture);
          },
          { scroller: SCROLLER, surface },
        );
        await finger.at("touchStart", 150, 150);
        await finger.at("touchMove", 150, 280);
        assert.equal(await page.getByText(RELEASE).count(), 0, surface);
        await finger.end();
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

export async function checkRefreshInteractions(
  sample: Sample,
  browser: Browser,
) {
  const results = await Promise.allSettled([
    checkExclusions(browser, sample),
    checkScroll(browser, sample),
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
            await checkPage(browser, sample, width, path, plan.isNotFound);
          } catch (error) {
            // A streamed page can replace the hit target during a native touch.
            if (!(error instanceof Error) || error.name !== "TimeoutError")
              throw error;
            console.log(
              "Retrying refresh after browser timeout",
              width,
              plan.name,
            );
            await checkPage(browser, sample, width, path, plan.isNotFound);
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
