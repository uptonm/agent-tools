import { createHash } from "node:crypto";

// Nothing here may import the list of what has tools: a tool's input reads it while that loads.

/**
 * Where something stands: calls first, then decisions by kind, then specs, and
 * the newest first in each. It never changes while a thing waits, so a page can
 * begin after a place where nothing is any more.
 */
export type Place = readonly [
  group: number,
  kind: number,
  time: number,
  id: string,
];

export const placeFor = (
  group: number,
  kind: number,
  { id, at }: { id: string; at: Date | null },
): Place => [
  ...([group, kind, at?.getTime() ?? 0] as const),
  // Only tells two of the same moment apart. A spec's ID can be very long.
  createHash("sha256").update(id).digest("hex").slice(0, 16),
];

export function inOrder(one: Place, other: Place): number {
  const [group, kind, time, id] = one;
  const [otherGroup, otherKind, otherTime, otherId] = other;
  return (
    group - otherGroup ||
    kind - otherKind ||
    otherTime - time ||
    Number(id > otherId) - Number(id < otherId)
  );
}

/** What `next` looks like: a place, in one word. */
export const PLACE = /^\d+-\d+-\d+-[\da-f]{16}$/;

export function placeIn(next: string): Place {
  const [group, kind, time, id = ""] = next.split("-");
  return [Number(group), Number(kind), Number(time), id];
}

export const nameOfPlace = (place: Place): string => place.join("-");
