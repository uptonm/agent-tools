/** What a picture of a page is. Without anything that takes one, so that comparing them needs no app. */

export const SIZES = {
  desktop: { width: 1280, height: 800 },
  phone: { width: 390, height: 844 },
} as const;
export type Size = keyof typeof SIZES;
/** Twice as sharp, as on most screens. */
export const SCALE = 2;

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
