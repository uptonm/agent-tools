import { mkdir } from "node:fs/promises";
import { join } from "node:path";
import type { Pool } from "pg";
import type { Browser, BrowserContext, Page } from "playwright-core";
import { shiftClock } from "../../../tests/fake-clock";
import { type Sample, STATES } from "../sample/start";
import { PAGES, type PagePlan } from "./pages";

/** Photographs every page of one version that runs, on a desktop and on a phone. */

export const SIZES = {
  desktop: { width: 1280, height: 800 },
  phone: { width: 390, height: 844 },
} as const;
export type Size = keyof typeof SIZES;
/** Twice as sharp, as on most screens. */
export const SCALE = 2;
/** In CSS pixels. No page is longer, or something is wrong with it. */
const MOST_HEIGHT = 8_000;

/** One thing on a page that somebody can see: a text, a picture or something to press. In CSS pixels. */
export interface Piece {
  kind: "text" | "picture" | "control";
  text: string;
  x: number;
  y: number;
  width: number;
  height: number;
}

export interface Shot {
  name: string;
  size: Size;
  /** Undefined when this version has no such page. */
  picture?: { file: string; pieces: Piece[]; isNotFound: boolean };
}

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
  for (const element of document.body.querySelectorAll("*")) {
    if (element.closest("svg") && element.tagName !== "svg") continue;
    if (!element.checkVisibility({ visibilityProperty: true })) continue;
    if (element.matches("svg, img, canvas, video, hr")) {
      add(
        "picture",
        element.getAttribute("alt") ?? "",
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

async function open(page: Page, address: string, size: Size) {
  await page.setViewportSize(SIZES[size]);
  const response = await page.goto(address, { waitUntil: "networkidle" });
  await page.evaluate(() => document.fonts.ready);
  const height = Math.min(await page.evaluate(fullHeight), MOST_HEIGHT);
  if (height > SIZES[size].height) {
    await page.setViewportSize({ width: SIZES[size].width, height });
  }
  return response?.status() === 404;
}

async function pathOf({ path }: PagePlan, database: Pool) {
  if (typeof path === "string") return path;
  // A version from before a table has no page about what's in it.
  return path(database).catch(() => undefined);
}

function newContext(browser: Browser, { app, cookies, clockShift }: Sample) {
  return browser
    .newContext({
      deviceScaleFactor: SCALE,
      ignoreHTTPSErrors: true,
      reducedMotion: "reduce",
      locale: "en-US",
      timezoneId: "America/New_York",
    })
    .then(async (context: BrowserContext) => {
      await context.addInitScript(shiftClock, clockShift);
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
  const page = await context.newPage();
  const shots: Shot[] = [];
  for (const state of STATES) {
    await sample.states[state]();
    for (const plan of PAGES.filter((each) => each.state === state)) {
      const { name } = plan;
      for (const size of ["desktop", "phone"] as const) {
        const path = await pathOf(plan, sample.database);
        if (!path) {
          shots.push({ name, size });
          continue;
        }
        const isNotFound = await open(page, sample.app + path, size);
        const file = join(folder, `${fileNameOf(name)}-${size}.png`);
        const pieces = await page.evaluate(findPieces);
        await page.screenshot({ path: file, animations: "disabled" });
        shots.push({ name, size, picture: { file, pieces, isNotFound } });
      }
    }
  }
  await context.close();
  return shots;
}
