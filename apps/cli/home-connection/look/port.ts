import { readFile } from "node:fs/promises";
import type { Finding } from "../events";
import { PORT } from "../names";

const LISTENS = "0A";

/** Who listens on a port, from what Linux says in /proc/net/tcp. Undefined when nobody does. */
export function listenerIn(table: string, port: number): number | undefined {
  const hex = port.toString(16).toUpperCase().padStart(4, "0");
  for (const line of table.split("\n")) {
    const [, address, , state, , , , uid] = line.trim().split(/\s+/);
    if (state === LISTENS && address?.endsWith(`:${hex}`)) return Number(uid);
  }
  return undefined;
}

/** The ID of the user whose program listens on our port. */
export async function findListener(): Promise<number | undefined> {
  const tables = ["/proc/net/tcp", "/proc/net/tcp6"].map((path) =>
    readFile(path, "utf8").catch(() => ""),
  );
  return listenerIn((await Promise.all(tables)).join("\n"), PORT);
}

/** `ownUid` is the user that `serve` runs as, if there is one. */
export async function findPort(ownUid: number | undefined): Promise<Finding> {
  const listener = await findListener();
  const found = { event: "found", about: "port" } as const;
  if (listener === undefined) {
    return { ...found, state: "ok", text: `Port ${PORT} is free` };
  }
  if (listener === ownUid) {
    return {
      ...found,
      state: "ok",
      text: `Home Connection listens on port ${PORT}`,
    };
  }
  return {
    ...found,
    state: "problem",
    text: `Another program uses port ${PORT}, which Home Connection needs`,
    fix: `See which one, and stop it: sudo ss -ltnp 'sport = :${PORT}'`,
  };
}
