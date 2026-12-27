import { mkdir } from "node:fs/promises";
import { join } from "node:path";
import type { Browser, BrowserContext, Page } from "playwright-core";
import { useClock } from "../../../tests/fake-clock";
import { CHANCE } from "../chance";
import { inParallel } from "../in-parallel";
import type { Sample } from "../sample/start";
import { STATES } from "../sample/states";
import { PAGES, type PagePlan } from "./pages";
import {
  NO_PAGE,
  type Piece,
  SCALE,
  type Shot,
  SIZES,
  type Size,
} from "./shot";

/** Photographs every page of one version that runs, on a desktop and on a phone. */

/** In CSS pixels. No page is longer, or something is wrong with it. */
const MOST_HEIGHT = 8_000;
const AT_ONCE = 4;

/** Runs in the page. */
function findPieces(): Piece[] {
  const pieces: Piece[] = [];
  const add = (kind: Piece["kind"], text: string, box: DOMRect) => {
    // Something this small is only there for a screen reader.
    if (box.width < 4 || box.height < 4) return;
    pieces.push({
      ...{ kind, text: text.trim().replaceAll(/\s+/g, " ") },
      ...{ x: box.x, y: box.y, width: box.width, height: box.height },
    });
  };
  /** A short name for what a picture shows, so that two unlike ones aren't taken for the same. */
  const nameOf = (content: string) =>
    [...content]
      .reduce((sum, letter) => (sum * 31 + letter.charCodeAt(0)) >>> 0, 0)
      .toString(36);
  for (const element of document.body.querySelectorAll("*")) {
    if (element.closest("svg") && element.tagName !== "svg") continue;
    if (!element.checkVisibility({ visibilityProperty: true })) continue;
    if (element.matches("svg, img, canvas, video, hr")) {
      add(
        "picture",
        nameOf(element.getAttribute("src") ?? element.innerHTML),
        element.getBoundingClientRect(),
      );
      continue;
    }
    if (element.matches("button, input, select, textarea, .ls-btn")) {
      const { value = "" } = element as HTMLInputElement;
      add(
        "control",
        value || (element.textContent ?? ""),
        element.getBoundingClientRect(),
      );
    }
    for (const node of element.childNodes) {
      if (node.nodeType !== Node.TEXT_NODE || !node.textContent?.trim())
        continue;
      const range = document.createRange();
      range.selectNodeContents(node);
      add("text", node.textContent, range.getBoundingClientRect());
    }
  }
  return pieces;
}

/** Runs in the page. Writes the same instead of what's another one each time. */
function hideChance(chance: readonly (readonly [string, string])[]) {
  const hide = (text: string) =>
    chance.reduce(
      (all, [pattern, same]) => all.replaceAll(new RegExp(pattern, "g"), same),
      text,
    );
  const texts = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT);
  for (let node = texts.nextNode(); node; node = texts.nextNode()) {
    const text = node.nodeValue ?? "";
    if (hide(text) !== text) node.nodeValue = hide(text);
  }
  for (const input of document.querySelectorAll("input, textarea")) {
    const field = input as HTMLInputElement;
    if (hide(field.value) !== field.value) field.value = hide(field.value);
  }
}

/** Runs in the page. A browser without a window refuses notifications by itself. Others wait until the page asks. */
function forgetRefusal() {
  Object.defineProperty(Notification, "permission", { value: "default" });
}

/** The frame scrolls inside itself. This is how high a window has to be to show all of it. */
const fullHeight = () =>
  Math.max(
    document.documentElement.scrollHeight,
    ...Array.from(document.querySelectorAll("*"), (element) => {
      const hidden = element.scrollHeight - element.clientHeight;
      const scrolls = /auto|scroll/.test(getComputedStyle(element).overflowY);
      return scrolls && hidden > 1 ? innerHeight + hidden : 0;
    }),
  );

/** What the app shows instead of a page that broke: see its two error.tsx. */
const BROKEN = "Something went wrong";

/** Opens a page at its full height. Returns what's there instead of it, if something is. */
async function open(
  page: Page,
  address: string,
  size: Size,
  isNotFound = false,
): Promise<string | undefined> {
  await page.setViewportSize(SIZES[size]);
  const response = await page.goto(address, { waitUntil: "networkidle" });
  const status = response?.status() ?? 0;
  if (status === 404 && !isNotFound) return NO_PAGE;
  if (status >= 400 && status !== 404) return `it answers ${status}`;
  const [asked, there] = [new URL(address), new URL(page.url())];
  if (asked.origin + asked.pathname !== there.origin + there.pathname) {
    return `it leads to ${there.pathname}`;
  }
  if (await page.getByText(BROKEN).count()) return `it says "${BROKEN}"`;
  await page.evaluate(() => document.fonts.ready);
  await page.evaluate(hideChance, CHANCE);
  const height = Math.min(await page.evaluate(fullHeight), MOST_HEIGHT);
  if (height > SIZES[size].height) {
    await page.setViewportSize({ width: SIZES[size].width, height });
  }
}

async function pathOf({ path, resolve }: PagePlan, sample: Sample) {
  if (resolve) return resolve(sample);
  if (typeof path === "string") return path;
  // A version from before a table has no page about what's in it.
  return path(sample.database).catch(() => undefined);
}

function newContext(browser: Browser, { app, cookies, clock }: Sample) {
  return browser
    .newContext({
      deviceScaleFactor: SCALE,
      ignoreHTTPSErrors: true,
      reducedMotion: "reduce",
      locale: "en-US",
      timezoneId: "America/New_York",
    })
    .then(async (context: BrowserContext) => {
      await context.addInitScript(useClock, clock);
      await context.addInitScript(forgetRefusal);
      await context.addCookies(
        cookies.map((cookie) => {
          const at = cookie.indexOf("=");
          return {
            name: cookie.slice(0, at),
            value: cookie.slice(at + 1),
            url: app,
          };
        }),
      );
      return context;
    });
}

const fileNameOf = (name: string) =>
  name
    .toLowerCase()
    .replaceAll(/[^a-z0-9]+/g, "-")
    .replace(/^-|-$/g, "");

/** Goes through every state of the site, and photographs its pages into `folder`. */
export async function takePictures(
  browser: Browser,
  sample: Sample,
  folder: string,
): Promise<Shot[]> {
  await mkdir(folder, { recursive: true });
  const context = await newContext(browser, sample);
  const windows = await Promise.all(
    Array.from({ length: AT_ONCE }, () => context.newPage()),
  );
  async function take(
    page: Page,
    { plan, size }: { plan: PagePlan; size: Size },
  ): Promise<Shot> {
    const { name, isNotFound } = plan;
    const path = await pathOf(plan, sample);
    if (!path) return { name, size, missing: NO_PAGE };
    const missing = await open(page, sample.app + path, size, isNotFound);
    if (missing) return { name, size, missing };
    const file = join(folder, `${fileNameOf(name)}-${size}.png`);
    const pieces = await page.evaluate(findPieces);
    await page.screenshot({ path: file, animations: "disabled" });
    return { name, size, picture: { file, pieces } };
  }
  const shots: Shot[] = [];
  for (const state of STATES) {
    await sample.states[state]();
    const all = PAGES.filter((plan) => plan.state === state).flatMap((plan) =>
      (["desktop", "phone"] as const).map((size) => ({ plan, size })),
    );
    // One alone, because opening a page can change what's on the others.
    const [first, ...others] = all;
    const [page] = windows;
    if (first && page) shots.push(await take(page, first));
    shots.push(
      ...(await inParallel(others, AT_ONCE, (each, worker) =>
        take(windows[worker] as Page, each),
      )),
    );
  }
  await context.close();
  return shots;
}
