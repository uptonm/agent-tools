import { createHash, randomBytes, timingSafeEqual } from "node:crypto";
import { ToolError } from "@agent-tools/internal";
import { cookies, headers } from "next/headers";
import { z } from "zod";
import { open, seal } from "../sealed";

/** What this browser is in the middle of connecting, in a cookie that only this app can read. */

const pendingSchema = z.object({
  /** Must come back unchanged, or the answer isn't to our question. */
  state: z.string(),
  /** PKCE: proves that whoever asked is the one who gets the answer. */
  verifier: z.string(),
  redirectUri: z.url(),
  /** What the sign-in is tied to, as it was when it started: some settings, or the plan it is for. */
  tied: z.record(z.string(), z.string()).optional(),
});
type Pending = z.output<typeof pendingSchema>;

/** Something a browser goes to a service for, and comes back from. */
export interface Flow {
  /** Names its cookie, which only works for this. */
  readonly name: string;
  /** Reaches both the page it starts on and the callback below it. */
  readonly path: string;
  readonly callback: string;
}

const PATH = "/connectors";
const connecting = (service: string): Flow => ({
  name: service,
  path: PATH,
  callback: `${PATH}/${service}/callback`,
});
/** A service's name stands for connecting it. */
const flowOf = (flow: string | Flow) =>
  typeof flow === "string" ? connecting(flow) : flow;
const cookieOf = ({ name }: Flow) => `sign-in-${name}`;

/** Where this app lives, as the browser sees it. */
export async function appAddress(): Promise<string> {
  const incoming = await headers();
  const protocol = incoming.get("x-forwarded-proto") ?? "https";
  return `${protocol}://${incoming.get("host")}`;
}

/** Not kept yet: call `keepPending` once the service's page is known. */
export async function createPending(flow: string | Flow): Promise<Pending> {
  return {
    state: randomBytes(32).toString("base64url"),
    verifier: randomBytes(32).toString("base64url"),
    // The service only accepts an address that was registered with it.
    redirectUri: (await appAddress()) + flowOf(flow).callback,
  };
}

/** What a service gets of the verifier up front, for PKCE. */
export const challengeOf = (verifier: string) =>
  createHash("sha256").update(verifier).digest("base64url");

export async function keepPending(
  userId: string,
  flow: string | Flow,
  pending: Pending,
  minutes: number,
): Promise<void> {
  const { path } = flowOf(flow);
  const name = cookieOf(flowOf(flow));
  (await cookies()).set(name, seal(userId, name, JSON.stringify(pending)), {
    httpOnly: true,
    secure: pending.redirectUri.startsWith("https:"),
    // Not strict: the browser comes back from another site.
    sameSite: "lax",
    path,
    maxAge: minutes * 60,
  });
}

/** What this browser started, or undefined. */
export async function readPending(
  userId: string,
  flow: string | Flow,
): Promise<Pending | undefined> {
  const name = cookieOf(flowOf(flow));
  const text = open(userId, name, (await cookies()).get(name)?.value ?? "");
  return text === undefined ? undefined : pendingSchema.parse(JSON.parse(text));
}

export async function forgetPending(flow: string | Flow): Promise<void> {
  const { path } = flowOf(flow);
  (await cookies()).delete({ name: cookieOf(flowOf(flow)), path });
}

/** Takes what this browser started out of it, so it only works once. */
export async function takePending(
  userId: string,
  flow: string | Flow,
  state: string,
): Promise<Pending> {
  const pending = await readPending(userId, flow);
  await forgetPending(flow);
  if (
    pending?.state.length === state.length &&
    timingSafeEqual(Buffer.from(pending.state), Buffer.from(state))
  ) {
    return pending;
  }
  throw new ToolError(
    "unauthorized",
    "This sign-in was not started here, or it took too long. Press Connect again.",
  );
}

/** The one-time code that the service sent. There is none when the user said no. */
export function takeCode(sent: URLSearchParams, label: string): string {
  const code = sent.get("code");
  if (code) return code;
  throw new ToolError(
    "unauthorized",
    `${label} was not connected, because access was not allowed.`,
  );
}

export const issuerIn = (sent: URLSearchParams) => sent.get("iss") ?? undefined;
