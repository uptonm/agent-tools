import { randomBytes, timingSafeEqual } from "node:crypto";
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
  /** The settings that the sign-in is tied to, as they were when it started. */
  tied: z.record(z.string(), z.string()).optional(),
});

type Pending = z.output<typeof pendingSchema>;

// Reaches both the Connectors page and the callbacks below it.
const PATH = "/connectors";
const cookieOf = (service: string) => `sign-in-${service}`;

/** Where this app lives, as the browser sees it. */
export async function appAddress(): Promise<string> {
  const incoming = await headers();
  const protocol = incoming.get("x-forwarded-proto") ?? "https";
  return `${protocol}://${incoming.get("host")}`;
}

/** Where every service sends the browser back to. */
export const callbackOf = (home: string, service: string) =>
  `${home}${PATH}/${service}/callback`;

/** Not kept yet: call `keepPending` once the service's page is known. */
export async function createPending(service: string): Promise<Pending> {
  return {
    state: randomBytes(32).toString("base64url"),
    verifier: randomBytes(32).toString("base64url"),
    // The service only accepts an address that was registered with it.
    redirectUri: callbackOf(await appAddress(), service),
  };
}

export async function keepPending(
  userId: string,
  service: string,
  pending: Pending,
  minutes: number,
): Promise<void> {
  const name = cookieOf(service);
  (await cookies()).set(name, seal(userId, name, JSON.stringify(pending)), {
    httpOnly: true,
    secure: pending.redirectUri.startsWith("https:"),
    // Not strict: the browser comes back from another site.
    sameSite: "lax",
    path: PATH,
    maxAge: minutes * 60,
  });
}

/** What this browser started, or undefined. */
export async function readPending(
  userId: string,
  service: string,
): Promise<Pending | undefined> {
  const name = cookieOf(service);
  const text = open(userId, name, (await cookies()).get(name)?.value ?? "");
  return text === undefined ? undefined : pendingSchema.parse(JSON.parse(text));
}

export async function forgetPending(service: string): Promise<void> {
  (await cookies()).delete({ name: cookieOf(service), path: PATH });
}

/** Takes what this browser started out of it, so it only works once. */
export async function takePending(
  userId: string,
  service: string,
  state: string,
): Promise<Pending> {
  const pending = await readPending(userId, service);
  await forgetPending(service);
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
