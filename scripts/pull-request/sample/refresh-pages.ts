import assert from "node:assert/strict";
import type { Browser, Page } from "playwright-core";
import { PAGES } from "../pictures/pages";
import type { Sample } from "./start";
import { STATES } from "./states";

const SCROLLER = ".ls-shell > .frame > .scroll";
const RELEASE = "Release to refresh.";
const POLL = "**/freshness*";
const LIMIT = 5000;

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

async function startPoint(page: Page) {
  return page.evaluate((scroller) => {
    const area =
      document.querySelector(scroller) ??
      document.querySelector("[data-standalone-page]");
    if (!area) throw new Error("Missing page scroller");
    (area.matches(scroller) ? area : document.scrollingElement)?.scrollTo(0, 0);
    const { left, top, width } = area.getBoundingClientRect();
    function isInnerScroller(target: Element, page: Element) {
      for (
        let node: Element | null = target;
        node && node !== page;
        node = node.parentElement
      ) {
        const { overflowX, overflowY } = getComputedStyle(node);
        if (
          /auto|scroll/.test(overflowX) &&
          node.scrollWidth > node.clientWidth
        )
          return true;
        if (
          /auto|scroll/.test(overflowY) &&
          node.scrollHeight > node.clientHeight
        )
          return true;
      }
      return false;
    }
    for (const dy of [12, 28, 48, 72, 112, 160, 200]) {
      for (const dx of [width / 2, width / 3, 24, width - 24, 8, width - 8]) {
        const x = left + dx;
        const y = top + dy;
        const target = document.elementFromPoint(x, y);
        if (
          target &&
          area.contains(target) &&
          !target.closest(
            'a,button,input,select,textarea,label,code,pre,[contenteditable],[role="dialog"],.ls-code,.ls-code-input',
          ) &&
          !isInnerScroller(target, area)
        )
          return { x, y };
      }
    }
    throw new Error("No starting point for the page gesture");
  }, SCROLLER);
}

async function pull(page: Page) {
  const { x, y } = await startPoint(page);
  const finger = await touch(page);
  try {
    await finger.at("touchStart", x, y);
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
    await page.goto(sample.app + path);
    await page
      .getByRole("button", { name: "Refresh", exact: true })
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
      await page.route(POLL, (route) => route.abort());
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
    page.on("request", (request) => {
      if (request.resourceType() === "document") reloaded = true;
    });
    const started = performance.now();
    await Promise.all([
      refreshResponse(page, isNotFound ? 404 : 200),
      width === 390
        ? pull(page)
        : page
            .getByRole("button", { name: "Refresh", exact: true })
            .first()
            .press("Enter"),
    ]);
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
  const page = await session(browser, sample, 390, "/approvals");
  const writer = await session(browser, sample, 1440, "/approvals");
  try {
    const menu = page.getByRole("button", { name: /Menu/ });
    const before = await menu.innerText();
    const title = await page
      .locator('a[href^="/approvals/"] .t')
      .first()
      .innerText();
    const item = page.getByText(title, { exact: true }).first();
    await page.route(POLL, (route) => route.abort());
    await page.getByText(/Reconnecting/).waitFor();
    await writer
      .getByRole("button", { name: "Deny", exact: true })
      .first()
      .click();
    // Wait for the writer's action to finish before pulling in the other tab.
    await writer
      .getByText(title, { exact: true })
      .first()
      .waitFor({ state: "hidden" });
    await item.waitFor();
    const started = performance.now();
    await pull(page);
    await item.waitFor({ state: "hidden" });
    await page.waitForFunction(
      (text) =>
        Array.from(document.querySelectorAll("button")).some(
          (button) =>
            button.textContent?.includes("Menu") &&
            button.textContent.trim() !== text.trim() &&
            button.getAttribute("aria-haspopup") === "dialog",
        ),
      before,
    );
    assert.notEqual(await menu.innerText(), before);
    console.log(
      "Approval and badge with polling blocked",
      Math.round(performance.now() - started),
      "ms",
    );
  } finally {
    await Promise.all([page.close(), writer.close()]);
  }
}

async function checkScroll(browser: Browser, sample: Sample) {
  const page = await session(browser, sample, 1440, "/approvals");
  try {
    await page.route(POLL, (route) => route.abort());
    await page.getByText(/Reconnecting/).waitFor();
    const scroller = page.locator(SCROLLER);
    const before = await scroller.evaluate((area) => {
      area.scrollTop = 96;
      return area.scrollTop;
    });
    assert(before > 0, "The fixture must be long enough to scroll");
    await Promise.all([
      refreshResponse(page),
      page
        .getByRole("button", { name: "Refresh", exact: true })
        .first()
        .press("Enter"),
    ]);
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
    await page.route(POLL, (route) => route.abort());
    await page.getByText(/Reconnecting/).waitFor();
    const finger = await touch(page);
    let refreshes = 0;
    page.on("request", (request) => {
      if (request.headers().rsc === "1") refreshes++;
    });
    const { x, y } = await startPoint(page);
    try {
      await finger.at("touchStart", x, y);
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
        [390, 1440].map((width) =>
          checkPage(browser, sample, width, path, plan.isNotFound),
        ),
      );
      for (const [i, result] of results.entries()) {
        if (result.status === "rejected") {
          console.error(plan.name, [390, 1440][i], result.reason);
          failures.push(result.reason);
        }
      }
    }
    if (state === "in use") {
      await checkExclusions(browser, sample);
      await checkScroll(browser, sample);
      await checkRecovery(browser, sample);
    }
  }
  assert.equal(failures.length, 0, "Page refresh failures");
}
