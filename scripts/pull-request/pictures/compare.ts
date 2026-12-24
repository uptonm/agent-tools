import { join } from "node:path";
import type { Browser, Page } from "playwright-core";
import { inParallel } from "../in-parallel";
import { sameOrder } from "../same-order";
import { type Piece, SCALE, type Shot, type Size } from "./take";

/** Finds what differs between two pictures of a page, marks it, and cuts out where it is. */

interface Box {
  x: number;
  y: number;
  width: number;
  height: number;
}

export interface Difference {
  name: string;
  size: Size;
  /** `moved` is when everything is still there, only somewhere else. */
  kind: "new" | "gone" | "changed" | "moved";
  /** How much of what's on the page differs, from 0 to 1. */
  share: number;
  /** File names. One is missing when that version has no such page. */
  before?: string;
  after?: string;
}

export interface Comparison {
  /** How many pages, each counted once for all of its sizes. */
  pages: number;
  differences: Difference[];
}

/** Marks that are this close become one. In CSS pixels, like everything here. */
const CLOSE = 14;
/** What's shown around a change, so that somebody finds the place on the page. */
const AROUND = 90;
/** When more than this differs, marks say nothing any more. */
const MOST_MARKED = 0.6;
/** A shift that nobody sees. */
const SHIFT = 2;

const keyOf = ({ kind, text, width, height }: Piece) =>
  [kind, text, Math.round(width), Math.round(height)].join("|");

/** The pieces that both pages have, in the same order. */
const pair = (before: Piece[], after: Piece[]) =>
  sameOrder(before.map(keyOf), after.map(keyOf)).flatMap(
    ([i, j]): [Piece, Piece][] => {
      const [one, other] = [before[i], after[j]];
      return one && other ? [[one, other]] : [];
    },
  );

const isClose = (one: Box, other: Box) =>
  one.x - CLOSE < other.x + other.width &&
  other.x - CLOSE < one.x + one.width &&
  one.y - CLOSE < other.y + other.height &&
  other.y - CLOSE < one.y + one.height;

function around(boxes: Box[]): Box {
  const x = Math.min(...boxes.map((box) => box.x));
  const y = Math.min(...boxes.map((box) => box.y));
  const right = Math.max(...boxes.map((box) => box.x + box.width));
  const bottom = Math.max(...boxes.map((box) => box.y + box.height));
  return { x, y, width: right - x, height: bottom - y };
}

/** One mark for changes next to each other. */
export function joinClose(boxes: readonly Box[]): Box[] {
  const joined: Box[] = [];
  for (const box of boxes) {
    let mark = box;
    // The larger one may now touch others.
    for (;;) {
      const at = joined.findIndex((each) => isClose(each, mark));
      if (at < 0) break;
      mark = around([mark, ...joined.splice(at, 1)]);
    }
    joined.push(mark);
  }
  return joined;
}

/**
 * Runs in a page of its own. Returns which pairs look different, and where the
 * pictures differ although every piece looks the same.
 */
async function lookAt({
  files,
  pairs,
  scale,
}: {
  files: [string, string];
  pairs: [Box, Box][];
  scale: number;
}) {
  const [before, after] = await Promise.all(
    files.map(async (file) => {
      const picture = await createImageBitmap(await (await fetch(file)).blob());
      const canvas = new OffscreenCanvas(picture.width, picture.height);
      const context = canvas.getContext("2d", { willReadFrequently: true });
      if (!context) throw new Error("No canvas.");
      context.drawImage(picture, 0, 0);
      return context.getImageData(0, 0, picture.width, picture.height);
    }),
  );
  if (!before || !after) throw new Error("No pictures.");
  /** A color has to differ by this much, of 255. Less is how the edge of a letter comes out. */
  const VISIBLE = 40;
  const isUnlike = (one: ImageData, at: number, two: ImageData, to: number) => {
    for (let color = 0; color < 3; color++) {
      const unlike = (one.data[at + color] ?? 0) - (two.data[to + color] ?? 0);
      if (Math.abs(unlike) > VISIBLE) return true;
    }
    return false;
  };
  /** Not even next to it. Something that moved can end up between two pixels. */
  const isMissing = (
    one: ImageData,
    at: number,
    two: ImageData,
    to: number,
  ) => {
    for (const down of [0, -1, 1]) {
      for (const right of [0, -1, 1]) {
        const near = to + (down * two.width + right) * 4;
        if (!isUnlike(one, at, two, near)) return false;
      }
    }
    return true;
  };
  const differs = (at: number, there: number) =>
    isUnlike(before, at, after, there) &&
    (isMissing(before, at, after, there) ||
      isMissing(after, there, before, at));
  const looksDifferent = ([one, other]: [Box, Box]) => {
    const [width, height] = [one.width, one.height].map((each) =>
      Math.floor(each * scale),
    ) as [number, number];
    const [x, y, toX, toY] = [one.x, one.y, other.x, other.y].map((each) =>
      Math.round(each * scale),
    ) as [number, number, number, number];
    let unlike = 0;
    for (let row = 0; row < height; row++) {
      for (let column = 0; column < width; column++) {
        const at = ((y + row) * before.width + x + column) * 4;
        const there = ((toY + row) * after.width + toX + column) * 4;
        if (differs(at, there)) unlike++;
      }
    }
    return unlike > Math.max(20, width * height * 0.01);
  };
  const changed = pairs.flatMap((each, index) =>
    looksDifferent(each) ? [index] : [],
  );
  // What no piece covers: lines, backgrounds, the space between.
  const rest: Box[] = [];
  if (before.width === after.width && before.height === after.height) {
    const CELL = 16;
    for (let y = 0; y < before.height; y += CELL) {
      for (let x = 0; x < before.width; x += CELL) {
        let unlike = 0;
        for (let row = y; row < Math.min(y + CELL, before.height); row++) {
          for (
            let column = x;
            column < Math.min(x + CELL, before.width);
            column++
          ) {
            const at = (row * before.width + column) * 4;
            if (differs(at, at)) unlike++;
          }
        }
        if (unlike > 8) {
          const side = CELL / scale;
          rest.push({ x: x / scale, y: y / scale, width: side, height: side });
        }
      }
    }
  }
  return { changed, rest, width: before.width / scale };
}

/** Runs in a page of its own. Cuts out a part of a picture and draws the marks on it. */
async function draw({
  file,
  cut,
  marks,
  color,
  scale,
}: {
  file: string;
  cut: Box | null;
  marks: Box[];
  color: string;
  scale: number;
}) {
  const picture = await createImageBitmap(await (await fetch(file)).blob());
  const { x, y, width, height } = cut ?? {
    ...{ x: 0, y: 0 },
    ...{ width: picture.width / scale, height: picture.height / scale },
  };
  const canvas = new OffscreenCanvas(width * scale, height * scale);
  const context = canvas.getContext("2d");
  if (!context) throw new Error("No canvas.");
  context.scale(scale, scale);
  context.translate(-x, -y);
  context.drawImage(
    picture,
    0,
    0,
    picture.width / scale,
    picture.height / scale,
  );
  context.strokeStyle = color;
  context.lineWidth = 2;
  for (const mark of marks) {
    const space = 5;
    context.beginPath();
    context.roundRect(
      mark.x - space,
      mark.y - space,
      mark.width + 2 * space,
      mark.height + 2 * space,
      6,
    );
    context.stroke();
  }
  // A quarter of what it takes to keep every pixel, and nobody sees it.
  const blob = await canvas.convertToBlob({ type: "image/webp", quality: 0.9 });
  let text = "";
  for (const byte of new Uint8Array(await blob.arrayBuffer())) {
    text += String.fromCharCode(byte);
  }
  return btoa(text);
}

const COLORS = { before: "#e5534b", after: "#3fb950" };
/** Longer cuts end here. The link behind the picture leads to the whole page. */
const MOST_CUT = { desktop: 1000, phone: 900 };
const LEAST_WIDTH = 640;
const AT_ONCE = 4;

interface Found {
  kind: Difference["kind"];
  share: number;
  /** What to mark, and what else has to be in the cut. */
  before: { marks: Box[]; near: Box[] };
  after: { marks: Box[]; near: Box[] };
}

/** What differs between two versions of a page. Undefined when nobody would see it. */
function find(
  before: Piece[],
  after: Piece[],
  pairs: [Piece, Piece][],
  seen: { changed: number[]; rest: Box[] },
): Found | undefined {
  const changed = new Set(seen.changed.map((index) => pairs[index]));
  const same = pairs.filter((each) => !changed.has(each));
  const [old, now] = [
    new Map(same.map(([one, other]) => [one, other])),
    new Map(same.map(([one, other]) => [other, one])),
  ];
  const isMoved = same.some(
    ([one, other]) =>
      Math.abs(one.x - other.x) > SHIFT || Math.abs(one.y - other.y) > SHIFT,
  );
  /** The unlike pieces of one page, and where that would be on the other one. */
  const look = (pieces: Piece[], partners: Map<Piece, Piece>) => {
    const unlike: Piece[] = [];
    const there: Piece[] = [];
    let last: Piece | undefined;
    for (const piece of pieces) {
      const partner = partners.get(piece);
      if (partner) last = partner;
      else {
        unlike.push(piece);
        if (last) there.push(last);
      }
    }
    return { unlike, there };
  };
  const [gone, added] = [look(before, old), look(after, now)];
  const unlike = gone.unlike.length + added.unlike.length;
  const share = unlike / Math.max(1, before.length + after.length);
  if (unlike > 0) {
    const marksFor = (pieces: Piece[]) =>
      share > MOST_MARKED ? [] : joinClose(pieces);
    return {
      kind: "changed",
      share,
      before: { marks: marksFor(gone.unlike), near: added.there },
      after: { marks: marksFor(added.unlike), near: gone.there },
    };
  }
  if (isMoved) {
    const none = { marks: [], near: [] };
    return { kind: "moved", share: 0, before: none, after: none };
  }
  const marks = joinClose(seen.rest);
  if (marks.length === 0) return undefined;
  const both = { marks, near: [] };
  return { kind: "changed", share: 0, before: both, after: both };
}

/** The part of a page to show. Null for all of it. */
export function cutFor(
  { marks, near }: { marks: Box[]; near: Box[] },
  page: { width: number; height: number },
  size: Size,
): Box | null {
  const boxes = [...marks, ...near];
  const most = MOST_CUT[size];
  if (marks.length === 0 || boxes.length === 0) {
    return page.height > most
      ? { x: 0, y: 0, width: page.width, height: most }
      : null;
  }
  const box = around(boxes);
  const y = Math.max(0, box.y - AROUND);
  const height = Math.min(page.height - y, box.height + 2 * AROUND, most);
  if (size === "phone") return { x: 0, y, width: page.width, height };
  const width = Math.min(
    page.width,
    Math.max(LEAST_WIDTH, box.width + 2 * AROUND),
  );
  const x = Math.min(Math.max(0, box.x - AROUND), page.width - width);
  return { x, y, width, height };
}

/** Compares every page of two versions, and saves the pictures of those that differ into `folder`. */
export async function comparePictures(
  browser: Browser,
  shots: { before: Shot[]; after: Shot[] },
  folder: string,
): Promise<Comparison> {
  const context = await browser.newContext();
  const HOST = "http://pictures.invalid";
  await context.route(`${HOST}/**`, (route) => {
    const path = decodeURIComponent(new URL(route.request().url()).pathname);
    return path === "/"
      ? route.fulfill({
          contentType: "text/html",
          body: "<title>Pictures</title>",
        })
      : route.fulfill({ path });
  });
  const workers = await Promise.all(
    Array.from({ length: AT_ONCE }, async () => {
      const page = await context.newPage();
      await page.goto(`${HOST}/`);
      return page;
    }),
  );
  const urlOf = (file: string) => HOST + encodeURI(file);

  async function save(
    page: Page,
    shot: NonNullable<Shot["picture"]>,
    side: "before" | "after",
    name: string,
    marks: Box[],
    cut: Box | null,
  ) {
    const bytes = await page.evaluate(draw, {
      ...{ file: urlOf(shot.file), cut, marks },
      ...{ color: COLORS[side], scale: SCALE },
    });
    await Bun.write(join(folder, name), Buffer.from(bytes, "base64"));
    return name;
  }

  async function compare(
    { name, size, picture: after }: Shot,
    page: Page,
  ): Promise<Difference | undefined> {
    const before = shots.before.find(
      (each) => each.name === name && each.size === size,
    )?.picture;
    const isNew =
      after && (!before || (before.isNotFound && !after.isNotFound));
    const isGone =
      before && (!after || (after.isNotFound && !before.isNotFound));
    const nameFor = (file: string, side: string) =>
      `${file.split("/").at(-1)?.replace(".png", "")}-${side}.webp`;
    const only = isNew ? after : isGone ? before : undefined;
    if (only) {
      const side = isNew ? "after" : "before";
      const { width, height } = await sizeOf(only);
      const cut = cutFor({ marks: [], near: [] }, { width, height }, size);
      return {
        ...{ name, size, share: 1, kind: isNew ? "new" : "gone" },
        [side]: await save(page, only, side, nameFor(only.file, side), [], cut),
      };
    }
    if (!before || !after) return undefined;
    const pairs = pair(before.pieces, after.pieces);
    const seen = await page.evaluate(lookAt, {
      files: [urlOf(before.file), urlOf(after.file)] as [string, string],
      pairs,
      scale: SCALE,
    });
    const found = find(before.pieces, after.pieces, pairs, seen);
    if (!found) return undefined;
    const { kind, share } = found;
    const [old, now] = [
      cutFor(found.before, await sizeOf(before), size),
      cutFor(found.after, await sizeOf(after), size),
    ];
    // Side by side, both show the same width of the page.
    const [oldCut, nowCut] = [old, now].map((cut) =>
      cut && old && now ? { ...cut, ...widest(old, now) } : cut,
    );
    return {
      ...{ name, size, kind, share },
      before: await save(
        page,
        before,
        "before",
        nameFor(before.file, "before"),
        found.before.marks,
        oldCut ?? null,
      ),
      after: await save(
        page,
        after,
        "after",
        nameFor(after.file, "after"),
        found.after.marks,
        nowCut ?? null,
      ),
    };
  }
  const differences = await inParallel(
    shots.after,
    AT_ONCE,
    async (shot, worker) => {
      const page = workers[worker];
      return page && compare(shot, page);
    },
  );
  await context.close();
  return {
    pages: new Set(shots.after.map(({ name }) => name)).size,
    differences: differences.filter((each) => each !== undefined),
  };
}

const widest = (one: Box, other: Box) => {
  const x = Math.min(one.x, other.x);
  return { x, width: Math.max(one.x + one.width, other.x + other.width) - x };
};

/** From the start of a PNG, where its size always is. */
async function sizeOf({ file }: { file: string }) {
  const start = new DataView(await Bun.file(file).slice(16, 24).arrayBuffer());
  return {
    width: start.getUint32(0) / SCALE,
    height: start.getUint32(4) / SCALE,
  };
}
