import { lstat } from "node:fs/promises";
import { dirname } from "node:path";
import { trySystem } from "./system-program";

const GROUP_MAY_WRITE = 0o020;
const ANYONE_MAY_WRITE = 0o002;

/** The IDs of everyone in a group, whether it's their first group or not. */
async function membersOf(gid: number): Promise<number[]> {
  const group = await trySystem("/usr/bin/getent", ["group", String(gid)]);
  const named = (group.stdout.split(":")[3] ?? "").split(",").filter(Boolean);
  const users = (await trySystem("/usr/bin/getent", ["passwd"])).stdout;
  return users
    .split("\n")
    .map((line) => line.split(":"))
    .filter(
      ([name = "", , , first]) => named.includes(name) || first === String(gid),
    )
    .map(([, , uid]) => Number(uid));
}

/**
 * Root is about to run this file. Returns the file, or the folder above it, that
 * someone else than root and `uid` could change, or undefined when there's none.
 * On many systems each user has a group of their own, which may write. That's fine.
 */
export async function findOtherWriters(
  file: string,
  uid: number,
): Promise<string | undefined> {
  for (let path = file; ; path = dirname(path)) {
    const { uid: owner, gid, mode } = await lstat(path);
    const isTrusted = (id: number) => id === 0 || id === uid;
    if (!isTrusted(owner) || mode & ANYONE_MAY_WRITE) return path;
    if (mode & GROUP_MAY_WRITE && !(await membersOf(gid)).every(isTrusted)) {
      return path;
    }
    if (path === dirname(path)) return undefined;
  }
}
