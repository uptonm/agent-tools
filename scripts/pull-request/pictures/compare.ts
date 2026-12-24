import { basename, join } from "node:path";
import type { Browser, Page } from "playwright-core";
import { inParallel } from "../in-parallel";
import { sameOrder } from "../same-order";
import { draw, openForFiles, urlOf } from "./files";
import {
  type Box,
  NO_PAGE,
  type Piece,
  SCALE,
  type Shot,
  type Size,
} from "./shot";

/** Finds what differs between two pictures of a page, marks it, and cuts out where it is. */

export interface Difference {
  name: string;
  size: Size;
  /** `moved` is when everything is still there, only somewhere else. */
  kind: "new" | "changed" | "moved";
  /** How much of what's on the page differs, from 0 to 1. */
  share: number;
  /** File names. One is missing when that version has no such page. */
  before?: string;
  after?: string;
  /** The page is longer than its picture here. */
  goesOn: boolean;
}

export interface Comparison {
  /** How many pages, each counted once for all of its sizes. */
  pages: number;
  differences: Difference[];
  /** What the old version showed instead of a page. */
  notCompared: { name: string; why: string }[];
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
  const VISIBLE = 12;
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
  const differs = (one: ImageData, at: number, two: ImageData, to: number) =>
    isUnlike(one, at, two, to) &&
    (isMissing(one, at, two, to) || isMissing(two, to, one, at));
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
        if (differs(before, at, after, there)) unlike++;
      }
    }
    return unlike > Math.max(20, width * height * 0.01);
  };
  const changed = pairs.flatMap((each, index) =>
    looksDifferent(each) ? [index] : [],
  );
  if (changed.length > 0) return { changed, rest: { before: [], after: [] } };
  // What no piece covers: lines, backgrounds, the space between. It moved as
  // far as one of the pieces did, or not at all.
  const moves = new Map([["0 0", [0, 0]]]);
  for (const [one, other] of pairs) {
    const right = Math.round(other.x * scale) - Math.round(one.x * scale);
    const down = Math.round(other.y * scale) - Math.round(one.y * scale);
    moves.set(`${right} ${down}`, [right, down]);
  }
  /** The places of one picture that the other one has nowhere. */
  const findRest = (one: ImageData, two: ImageData, sign: 1 | -1) => {
    const CELL = 16;
    const all = [...moves.values()] as [number, number][];
    /** Its neighbour moved as far, most of the time. */
    let last = all[0] ?? [0, 0];
    const isNowhere = (x: number, y: number) => {
      const at = (y * one.width + x) * 4;
      // Below the end of a shorter picture there's nothing to compare with.
      let isOutside = true;
      const isThere = (move: [number, number]) => {
        const [toX, toY] = [x + sign * move[0], y + sign * move[1]];
        const isInside =
          toX >= 0 && toX < two.width && toY >= 0 && toY < two.height;
        if (!isInside) return false;
        isOutside = false;
        return !differs(one, at, two, (toY * two.width + toX) * 4);
      };
      if (isThere(last)) return false;
      const move = all.find(isThere);
      if (move) last = move;
      return !move && !isOutside;
    };
    const [rights, downs] = [0, 1].map((side) => {
      const moved = all.map((move) => sign * (move[side] ?? 0));
      return [Math.min(...moved), Math.max(...moved)];
    }) as [[number, number], [number, number]];
    /** Two things that moved apart have more of the same between them. That was there before, just less of it. */
    const isSpace = (places: [number, number][]) => {
      const [[x, y] = [0, 0]] = places;
      const at = (y * one.width + x) * 4;
      const isPlain = places.every(
        ([column, row]) =>
          !isUnlike(one, at, one, (row * one.width + column) * 4),
      );
      if (!isPlain) return false;
      const isThere = (toX: number, toY: number) =>
        toX >= 0 &&
        toX < two.width &&
        toY >= 0 &&
        toY < two.height &&
        !isUnlike(one, at, two, (toY * two.width + toX) * 4);
      for (let down = downs[0]; down <= downs[1]; down++) {
        if (isThere(x, y + down)) return true;
      }
      for (let right = rights[0]; right <= rights[1]; right++) {
        if (isThere(x + right, y)) return true;
      }
      return false;
    };
    const rest: Box[] = [];
    for (let y = 0; y < one.height; y += CELL) {
      for (let x = 0; x < one.width; x += CELL) {
        const unlike: [number, number][] = [];
        for (let row = y; row < y + CELL && row < one.height; row++) {
          for (let column = x; column < x + CELL; column++) {
            if (unlike.length > 8 || column >= one.width) break;
            if (isNowhere(column, row)) unlike.push([column, row]);
          }
        }
        if (unlike.length > 8 && !isSpace(unlike)) {
          const side = CELL / scale;
          rest.push({ x: x / scale, y: y / scale, width: side, height: side });
        }
      }
    }
    return rest;
  };
  return {
    changed,
    rest: {
      before: findRest(before, after, 1),
      after: findRest(after, before, -1),
    },
  };
}

const COLORS = { before: "#e5534b", after: "#3fb950" };
/** Longer cuts end here, and the text says so. */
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
  seen: { changed: number[]; rest: Record<"before" | "after", Box[]> },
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
  const [lost, won] = [joinClose(seen.rest.before), joinClose(seen.rest.after)];
  if (lost.length + won.length > 0) {
    return {
      ...{ kind: "changed", share: 0 },
      before: { marks: lost, near: won },
      after: { marks: won, near: lost },
    };
  }
  if (!isMoved) return undefined;
  const none = { marks: [], near: [] };
  return { kind: "moved", share: 0, before: none, after: none };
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
  const { pages: workers, close } = await openForFiles(browser, AT_ONCE);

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
    const then = shots.before.find(
      (each) => each.name === name && each.size === size,
    );
    const nameFor = (file: string, side: string) =>
      `${basename(file, ".png")}-${side}.webp`;
    if (!after) return undefined;
    const before = then?.picture;
    if (!before) {
      if (then && then.missing !== NO_PAGE) return undefined;
      const cut = cutFor({ marks: [], near: [] }, await sizeOf(after), size);
      const file = nameFor(after.file, "after");
      return {
        ...{ name, size, share: 1, kind: "new", goesOn: cut !== null },
        after: await save(page, after, "after", file, [], cut),
      };
    }
    const pairs = pair(before.pieces, after.pieces);
    const seen = await page.evaluate(lookAt, {
      files: [urlOf(before.file), urlOf(after.file)] as [string, string],
      pairs,
      scale: SCALE,
    });
    const found = find(before.pieces, after.pieces, pairs, seen);
    if (!found) return undefined;
    const { kind, share } = found;
    const [oldSize, nowSize] = [await sizeOf(before), await sizeOf(after)];
    const [old, now] = [
      cutFor(found.before, oldSize, size),
      cutFor(found.after, nowSize, size),
    ];
    // Side by side, both show the same width of the page.
    const [oldCut, nowCut] = [old, now].map((cut) =>
      cut && old && now ? { ...cut, ...widest(old, now) } : cut,
    );
    const goesOn =
      isLonger(found.before.marks, oldCut) ||
      isLonger(found.after.marks, nowCut);
    return {
      ...{ name, size, kind, share, goesOn },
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
  await close();
  const notCompared = new Map(
    shots.before.flatMap(({ name, missing }): [string, string][] =>
      missing && missing !== NO_PAGE ? [[name, missing]] : [],
    ),
  );
  return {
    pages: new Set(shots.after.map(({ name }) => name)).size,
    differences: differences.filter((each) => each !== undefined),
    notCompared: Array.from(notCompared, ([name, why]) => ({ name, why })),
  };
}

/** Is there more to see below what's cut out? Without marks, all of the page counts. */
const isLonger = (marks: Box[], cut: Box | null | undefined) =>
  cut != null &&
  (marks.length === 0 ||
    marks.some(({ y, height }) => y + height > cut.y + cut.height));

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
