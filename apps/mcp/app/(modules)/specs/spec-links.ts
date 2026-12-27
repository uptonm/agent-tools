import { SPECS } from "../../../db/repo-texts";
import { readPlace } from "../../../repo-texts/place";
import type { Listed } from "../../../repo-texts/read";
import { reviewSnapshot } from "../../../repo-texts/review";

// File identity is repo ID + full path. Encode as one URL segment, including
// paths with dots or slashes, without changing the established file links.
const key = (place: string) => Buffer.from(place).toString("base64url");
export function decodeSpec(id: string) {
  if (id.length > 1400) return;
  const place = Buffer.from(id, "base64url").toString();
  if (key(place) === id && readPlace(place, SPECS.folder)) return place;
}
export const acceptedPath = (place: string, section = "") =>
  `/specs/${key(place)}${section ? `#${encodeURIComponent(section)}` : ""}`;
export const proposalPath = (id: string) => `/specs/diffs/${id}`;
export function changePath(spec: Listed) {
  // The existing review version binds both blobs and attribution, not the text.
  const version = reviewSnapshot({
    ...spec,
    text: undefined,
    approved: undefined,
  })?.version;
  return proposalPath(`${version}-${key(spec.place)}`);
}

// Exact minimum line insertions and deletions via a bit-parallel longest
// common subsequence. Keep line terminators, including a missing final newline.
export function lineCounts(
  before: string | undefined,
  after: string | undefined,
) {
  if (before === undefined || after === undefined) return;
  const lines = (text: string) => text.match(/[^\n]*\n|[^\n]+$/g) ?? [];
  const old = lines(before),
    next = lines(after);
  let first = 0,
    end = old.length,
    last = next.length;
  while (first < end && old[first] === next[first]) first++;
  while (end > first && last > first && old[end - 1] === next[last - 1]) {
    end--;
    last--;
  }
  const matches = new Map<string, bigint>();
  for (let i = first; i < end; i++) {
    const line = old[i] ?? "";
    matches.set(line, (matches.get(line) ?? 0n) | (1n << BigInt(i - first)));
  }
  let common = 0n;
  for (let i = first; i < last; i++) {
    const mask = matches.get(next[i] ?? "");
    if (!mask) continue;
    const merged = common | mask;
    common = merged & ~(merged - ((common << 1n) | 1n));
  }
  const same = common.toString(2).replaceAll("0", "").length;
  return { added: last - first - same, removed: end - first - same };
}
