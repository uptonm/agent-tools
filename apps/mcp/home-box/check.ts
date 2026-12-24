import { randomBytes } from "node:crypto";
import type { HomeBox } from "../db/home-box";
import type { Problem } from "./problems";
import { ask, findGuard, type Sent } from "./send";

export type Finding = Problem | "unguarded" | "unknown-guard";

/**
 * Checks a tunnel before its box is saved. The box has no token yet, so what
 * proves that everything up to `serve` works is that it refuses this one.
 */
export async function checkTunnel(
  tunnel: Omit<HomeBox, "token">,
): Promise<Finding | undefined> {
  const guard = await findGuard(tunnel.address);
  if (guard === "no-answer") return "no-answer";
  if (guard === "none") return "unguarded";
  if (guard === "unknown") return "unknown-guard";
  const token = randomBytes(32).toString("base64url");
  const sent = await ask({ ...tunnel, token }, { kind: "hello" });
  if ("reply" in sent) return "stranger";
  return sent.problem === "token" ? undefined : sent.problem;
}

const TRIES = 4;
const BETWEEN_TRIES_MS = 1_000;

/** Says hello until the box has fetched a token that was just made for it. */
export async function awaitNewToken(box: HomeBox): Promise<Sent> {
  for (let left = TRIES; ; left--) {
    const sent = await ask(box, { kind: "hello" });
    if ("reply" in sent || sent.problem !== "token" || left === 1) return sent;
    await new Promise((resolve) => setTimeout(resolve, BETWEEN_TRIES_MS));
  }
}
