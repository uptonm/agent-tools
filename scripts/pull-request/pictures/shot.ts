/** What a picture of a page is. Without anything that takes one, so that comparing them needs no app. */

export const SIZES = {
  desktop: { width: 1280, height: 800 },
  phone: { width: 390, height: 844 },
} as const;
export type Size = keyof typeof SIZES;
/** Twice as sharp, as on most screens. */
export const SCALE = 2;

/** A place on a page. In CSS pixels. */
export interface Box {
  x: number;
  y: number;
  width: number;
  height: number;
}

/** One thing on a page that somebody can see: a text, a picture or something to press. */
export interface Piece extends Box {
  kind: "text" | "picture" | "control";
  text: string;
}

/** For a page that this version doesn't have. */
export const NO_PAGE = "there's no such page";

export interface Shot {
  name: string;
  size: Size;
  picture?: { file: string; pieces: Piece[] };
  /** Why there's no picture: NO_PAGE, or what came instead. */
  missing?: string;
}
