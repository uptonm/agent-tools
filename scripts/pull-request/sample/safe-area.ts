import assert from "node:assert/strict";
import type { Browser, Page } from "playwright-core";
import { PAGES } from "../pictures/pages";
import type { Sample } from "./start";
import { STATES } from "./states";

const phones = [
  { width: 320, height: 568, top: 20, right: 0, bottom: 0, left: 0 },
  { width: 390, height: 844, top: 59, right: 0, bottom: 34, left: 0 },
  { width: 852, height: 393, top: 0, right: 36, bottom: 21, left: 59 },
] as const;

type Phone = (typeof phones)[number];

async function imitate(
  page: Page,
  phone: Phone,
  colorScheme: "light" | "dark",
) {
  const { width, height, ...insets } = phone;
  await page.setViewportSize({ width, height });
  await page.emulateMedia({ colorScheme, reducedMotion: "reduce" });
  await page.evaluate((values) => {
    for (const [edge, value] of Object.entries(values)) {
      document.documentElement.style.setProperty(
        `--safe-area-${edge}`,
        `${value}px`,
      );
    }
  }, insets);
}

const STATUS_BAR = 'meta[name="apple-mobile-web-app-status-bar-style"]';

async function metadataValues(page: Page, selector: string) {
  const tags = page.locator(selector);
  await tags.first().waitFor({ state: "attached" });
  return tags.evaluateAll((nodes) =>
    nodes.map((node) => node.getAttribute("content") ?? ""),
  );
}

async function metadata(page: Page) {
  // A streamed page can have two copies of the same metadata.
  // Every copy has to agree so the browser can use either one.
  for (const value of await metadataValues(page, 'meta[name="viewport"]'))
    assert.match(value, /viewport-fit=cover/);
  for (const value of await metadataValues(page, STATUS_BAR))
    assert.equal(value, "black-translucent");
  for (const [scheme, color] of [
    ["light", "#f9f9fa"],
    ["dark", "#121213"],
  ]) {
    for (const value of await metadataValues(
      page,
      `meta[name="theme-color"][media="(prefers-color-scheme: ${scheme})"]`,
    ))
      assert.equal(value, color);
  }
}

async function geometry(page: Page, phone: Phone) {
  const problems = await page.evaluate(({ top, right, bottom, left }) => {
    const problems: string[] = [];
    const find = (selector: string) =>
      Array.from(document.querySelectorAll<HTMLElement>(selector)).find(
        (node) => node.getClientRects().length > 0,
      );
    const check = (value: boolean, why: string) => {
      if (!value) problems.push(why);
    };
    const spansScreen = (box: DOMRect) =>
      box.left >= -1 && box.left <= 1 && Math.abs(box.right - innerWidth) <= 1;
    const withinSides = (box: DOMRect) =>
      box.left >= left - 1 && box.right <= innerWidth - right + 1;
    const control = (node: Element, name: string) => {
      const box = node.getBoundingClientRect();
      check(
        withinSides(box) &&
          box.top >= top - 1 &&
          box.bottom <= innerHeight - bottom + 1,
        name,
      );
    };
    check(
      document.documentElement.scrollWidth <= innerWidth,
      "document scrolls horizontally",
    );

    const scroll = find(".ls-shell > .frame > .scroll");
    const auth = find(".ls-authpage > .frame");
    const header =
      find('[data-status-bar="page"]:not([aria-hidden])') ??
      find(".ls-authpage header");
    check(Boolean(header), "page has no inset header");
    if (header) {
      const box = header.getBoundingClientRect();
      const style = getComputedStyle(header);
      check(
        spansScreen(box) && Math.abs(box.top) <= 1,
        "header surface misses an edge",
      );
      check(
        parseFloat(style.paddingTop) >= top,
        "header content crosses the top inset",
      );
      check(
        parseFloat(style.paddingLeft) >= left &&
          parseFloat(style.paddingRight) >= right,
        "header content crosses a side inset",
      );
      for (const node of header.querySelectorAll("a, button, input")) {
        if (node.getClientRects().length)
          control(node, "header control crosses an inset");
      }
    }
    if (scroll) {
      if (scroll.scrollWidth > scroll.clientWidth + 1) {
        const protruding = Array.from(scroll.querySelectorAll("*"))
          .filter((node) => {
            if (node.getBoundingClientRect().right <= innerWidth + 1)
              return false;
            for (
              let parent = node.parentElement;
              parent && parent !== scroll;
              parent = parent.parentElement
            ) {
              if (
                parent.getBoundingClientRect().right <= innerWidth + 1 &&
                getComputedStyle(parent).overflowX !== "visible"
              )
                return false;
            }
            return true;
          })
          .slice(0, 5)
          .map((node) => `${node.tagName} ${node.getAttribute("class") ?? ""}`);
        problems.push(
          `page scrolls horizontally (${scroll.scrollWidth} > ${scroll.clientWidth}): ${protruding.join(", ")}`,
        );
      }
      check(
        getComputedStyle(scroll).overscrollBehavior === "none",
        "page overscroll changed",
      );
      const content = find("#content");
      if (content) {
        const style = getComputedStyle(content);
        check(
          parseFloat(style.paddingLeft) >= left &&
            parseFloat(style.paddingRight) >= right,
          "page content crosses a side inset",
        );
      }
      const menu = find("[data-mobile-menu] > button");
      const bar = menu?.parentElement;
      check(Boolean(menu && bar), "phone menu missing");
      if (menu && bar) {
        const box = bar.getBoundingClientRect();
        check(
          spansScreen(box) && Math.abs(box.bottom - innerHeight) <= 1,
          "menu surface misses an edge",
        );
        control(menu, "menu button crosses an inset");
        check(
          scroll.getBoundingClientRect().bottom <= box.top + 1,
          "menu covers the page scroller",
        );
        for (const action of document.querySelectorAll("[data-action-bar]")) {
          if (!action.getClientRects().length) continue;
          const actionBox = action.getBoundingClientRect();
          if (actionBox.top > innerHeight) continue;
          check(actionBox.bottom <= box.top + 1, "action covers the menu");
          if (action.getAttribute("data-action-bar") === "fixed") {
            check(
              scroll.getBoundingClientRect().bottom <= actionBox.top + 1,
              "fixed action covers the page scroller",
            );
          }
          for (const node of action.querySelectorAll("button, a")) {
            if (
              node.getClientRects().length &&
              node.getBoundingClientRect().top >= top
            )
              control(node, "page action crosses an inset");
          }
        }
        const toast = find('[role="status"]:has(> .ls-banner)');
        if (toast) {
          const toastBox = toast.getBoundingClientRect();
          check(
            spansScreen(toastBox) && toastBox.bottom <= box.top + 1,
            "toast crosses a screen edge or covers the menu",
          );
          check(
            scroll.getBoundingClientRect().bottom <= toastBox.top + 1,
            "toast covers the page scroller",
          );
          const banner = toast.firstElementChild;
          if (banner) {
            const style = getComputedStyle(banner);
            check(
              parseFloat(style.paddingLeft) >= left &&
                parseFloat(style.paddingRight) >= right,
              "toast crosses a side inset",
            );
          }
        }
      }
    } else if (auth) {
      check(
        spansScreen(auth.getBoundingClientRect()),
        "standalone page surface misses a side",
      );
      check(
        withinSides(
          auth.querySelector("main")?.getBoundingClientRect() ?? new DOMRect(),
        ),
        "standalone content crosses a side inset",
      );
      check(
        parseFloat(getComputedStyle(auth).paddingBottom) >= bottom,
        "standalone footer crosses the bottom inset",
      );
    } else {
      problems.push("page has no app or standalone frame");
    }
    return [...new Set(problems)];
  }, phone);
  assert.deepEqual(problems, []);
}

async function menu(page: Page, phone: Phone) {
  await page.getByRole("button", { name: /^Menu\b/ }).click();
  const sheet = page.getByRole("dialog", { name: "Navigation" });
  await sheet.waitFor();
  await sheet
    .getByRole("button", { name: "Sign out" })
    .scrollIntoViewIfNeeded();
  const actual = await sheet.evaluate((node) => {
    const box = node.getBoundingClientRect();
    const backdrop = node.parentElement?.getBoundingClientRect();
    return {
      edge:
        Math.round(box.bottom) === innerHeight &&
        Math.round(box.left) === 0 &&
        Math.round(box.right) === innerWidth,
      backdrop:
        backdrop?.top === 0 &&
        backdrop.bottom === innerHeight &&
        backdrop.width === innerWidth,
      right: parseFloat(getComputedStyle(node).paddingRight),
      left: parseFloat(getComputedStyle(node).paddingLeft),
      bottom: parseFloat(getComputedStyle(node).paddingBottom),
    };
  });
  assert.deepEqual(actual, {
    edge: true,
    backdrop: true,
    right: phone.right,
    left: phone.left,
    bottom: phone.bottom,
  });
  await page.keyboard.press("Escape");
  await sheet.waitFor({ state: "hidden" });
}

export async function checkSafeAreas(sample: Sample, browser: Browser) {
  const page = await browser.newPage({
    hasTouch: true,
    ignoreHTTPSErrors: true,
  });
  try {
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
    const results: string[] = [];
    let failed = 0;
    console.log("| State | Page | 320 × 568 | 390 × 844 | 852 × 393 |");
    console.log("| --- | --- | --- | --- | --- |");
    for (const state of STATES) {
      await sample.states[state]();
      for (const plan of PAGES.filter((item) => item.state === state)) {
        try {
          const path = plan.resolve
            ? await plan.resolve(sample)
            : typeof plan.path === "string"
              ? plan.path
              : await plan.path(sample.database);
          assert(path, "missing sample page");
          const response = await page.goto(sample.app + path, {
            waitUntil: "domcontentloaded",
          });
          assert.equal(response?.status(), plan.isNotFound ? 404 : 200);
          assert.equal(
            new URL(page.url()).pathname,
            new URL(path, sample.app).pathname,
          );
          await page
            .locator("[data-page-loading]")
            .waitFor({ state: "hidden" });
          await page
            .getByText("Loading…", { exact: true })
            .waitFor({ state: "hidden" });
          await page
            .getByText("Something went wrong", { exact: true })
            .waitFor({ state: "hidden" });
          await metadata(page);
          results.length = 0;
          for (const phone of phones) {
            let pass = true;
            for (const scheme of ["light", "dark"] as const) {
              try {
                await imitate(page, phone, scheme);
                await geometry(page, phone);
              } catch (error) {
                console.error(
                  state,
                  plan.name,
                  phone.width,
                  scheme,
                  String(error),
                );
                pass = false;
              }
            }
            if (!pass) failed++;
            results.push(pass ? "Pass (light, dark)" : "Fail");
          }
          console.log(`| ${state} | ${plan.name} | ${results.join(" | ")} |`);
        } catch (error) {
          failed++;
          console.error(state, plan.name, String(error));
          console.log(`| ${state} | ${plan.name} | Fail | Fail | Fail |`);
        }
      }
    }

    await page.goto(`${sample.app}/home-connection?change=agent-tools`);
    const dialog = page.getByRole("dialog", {
      name: "Replace the Agent Tools key?",
    });
    await dialog.waitFor();
    for (const phone of phones) {
      for (const scheme of ["light", "dark"] as const) {
        await imitate(page, phone, scheme);
        await dialog
          .getByRole("link", { name: "Cancel" })
          .click({ trial: true });
        const bounds = await dialog.evaluate((node) => {
          const box = node.getBoundingClientRect();
          const backdrop = node.parentElement?.getBoundingClientRect();
          return {
            left: box.left,
            right: innerWidth - box.right,
            backdrop:
              backdrop?.top === 0 &&
              backdrop.bottom === innerHeight &&
              backdrop.width === innerWidth,
          };
        });
        assert(
          bounds.backdrop &&
            bounds.left >= phone.left &&
            bounds.right >= phone.right,
        );
      }
    }

    await page.route("**/freshness*", (route) => route.abort());
    await page.goto(`${sample.app}/tasks`);
    await page.getByText(/Reconnecting/).waitFor();
    for (const phone of phones) {
      for (const scheme of ["light", "dark"] as const) {
        await imitate(page, phone, scheme);
        await geometry(page, phone);
        await menu(page, phone);
      }
    }

    // Exercise the same assertions with a missing inset and missing metadata.
    await imitate(page, phones[2], "dark");
    const missingInset = await page.addStyleTag({
      content: "#content { padding-inline: 0 !important; }",
    });
    await assert.rejects(
      () => geometry(page, phones[2]),
      /page content crosses a side inset/,
    );
    await missingInset.evaluate((style) =>
      style.parentNode?.removeChild(style),
    );
    await page
      .locator(STATUS_BAR)
      .first()
      .evaluate((node) => node.setAttribute("content", "default"));
    await assert.rejects(() => metadata(page), /black-translucent/);
    await page
      .locator(STATUS_BAR)
      .first()
      .evaluate((node) => node.setAttribute("content", "black-translucent"));
    await page
      .locator('meta[name="viewport"]')
      .first()
      .evaluate((node) =>
        node.setAttribute("content", "width=device-width, initial-scale=1"),
      );
    await assert.rejects(() => metadata(page), /viewport-fit/);

    assert.equal(failed, 0, "Safe-area audit failures");
    console.log("Dialog, Menu, toast and deliberate-break checks passed.");
  } finally {
    await page.close();
  }
}
