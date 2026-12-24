export const PROBLEMS = {
  incomplete: "Enter all 8 letters.",
  unknown: "We don't know this code. Check it on your machine.",
  expired: "This code expired. Run the command again.",
  /** It may have been answered, but that's too long ago to know. */
  gone: "This code is too old. Look at your machine.",
  too_many: "That's too many tries. Wait ten minutes.",
};

export type Problem = keyof typeof PROBLEMS;

/** A code that led nowhere, to correct it. */
export interface Tried {
  code?: string;
  problem?: Problem;
}
