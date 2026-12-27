import { createHash, randomBytes, timingSafeEqual } from "node:crypto";
import { ToolError } from "@agent-tools/internal";
import { cookies, headers } from "next/headers";
import { z } from "zod";
import { open, seal } from "../server/sealed";

/** What this browser is connecting. The sealed cookie survives a deployment with the same key. */

const pendingSchema = z.object({
  /** Must come back unchanged, or the answer isn't to our question. */
  state: z.string(),
  /** PKCE: proves that whoever asked is the one who gets the answer. */
  verifier: z.string(),
  redirectUri: z.url(),
  /** When it's too late, in milliseconds. A browser may keep a cookie for longer than it was told to. */
  until: z.number(),
  /** What the sign-in is tied to, as it was when it started: some settings, or the plan it is for. */
  tied: z.record(z.string(), z.string()).optional(),
  /** The scope in the authorization URL, when the service uses it. */
  requestedScope: z.string().optional(),
  /** What an incremental sign-in must keep. */
  existingScopes: z.array(z.string()).readonly().optional(),
  connectedAt: z.number().optional(),
});
type Kept = z.output<typeof pendingSchema>;
type Pending = Omit<Kept, "until">;

/** Something a browser goes to a service for, and comes back from. */
export interface Flow {
  /** Names its cookie, which only works for this. */
  readonly name: string;
  /** Where its cookie goes. It has to reach the callback. */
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
  const kept: Kept = { ...pending, until: Date.now() + minutes * 60_000 };
  (await cookies()).set(name, seal(userId, name, JSON.stringify(kept)), {
    httpOnly: true,
    secure: pending.redirectUri.startsWith("https:"),
    // Not strict: the browser comes back from another site.
    sameSite: "lax",
    path,
    maxAge: minutes * 60,
  });
}

async function readKept(
  userId: string,
  flow: string | Flow,
): Promise<Kept | undefined> {
  const name = cookieOf(flowOf(flow));
  const text = open(userId, name, (await cookies()).get(name)?.value ?? "");
  if (text === undefined) return undefined;
  // One from before the app was updated may lack something.
  return pendingSchema.safeParse(JSON.parse(text)).data;
}

/** What this browser started and can still finish. */
export async function readPending(
  userId: string,
  flow: string | Flow,
): Promise<Kept | undefined> {
  const kept = await readKept(userId, flow);
  return kept && Date.now() < kept.until ? kept : undefined;
}

export async function forgetPending(flow: string | Flow): Promise<void> {
  const { path } = flowOf(flow);
  (await cookies()).delete({ name: cookieOf(flowOf(flow)), path });
}

const notStartedHere = () =>
  new ToolError(
    "unauthorized",
    "This sign-in was not started here, or it took too long. Press Connect again.",
  );

/** Takes what this browser started out of it, so it only works once. */
export async function takePending(
  userId: string,
  flow: string | Flow,
  state: string,
  options?: { keepOnMismatch: true },
): Promise<Pending> {
  const pending = await readKept(userId, flow);
  const expected = Buffer.from(pending?.state ?? "");
  const given = Buffer.from(state);
  const matches =
    pending !== undefined &&
    expected.length === given.length &&
    timingSafeEqual(expected, given);
  if (!options?.keepOnMismatch || matches) await forgetPending(flow);
  if (!pending) throw notStartedHere();
  if (!matches) {
    if (!options?.keepOnMismatch) throw notStartedHere();
    throw new ToolError(
      "unauthorized",
      "This sign-in does not match the latest attempt. Use the latest sign-in page or press Connect again.",
    );
  }
  if (Date.now() >= pending.until) {
    if (!options?.keepOnMismatch) throw notStartedHere();
    throw new ToolError(
      "unauthorized",
      "This sign-in expired before it finished. Press Connect again.",
    );
  }
  return pending;
}

/**
 * The same for an answer that came without a state. It only says that this
 * browser started something, not that the answer belongs to it. So whoever
 * calls this has to make sure of that in another way.
 */
export async function takeWithoutState(
  userId: string,
  flow: string | Flow,
): Promise<Pending> {
  const pending = await readPending(userId, flow);
  await forgetPending(flow);
  if (pending) return pending;
  throw notStartedHere();
}

const oauthRejections = new Map([
  [
    "invalid_scope",
    "Check that the OAuth client allows the requested permissions.",
  ],
  ["invalid_request", "The service rejected the sign-in request."],
  ["unauthorized_client", "The OAuth client cannot use this sign-in method."],
  [
    "unsupported_response_type",
    "The service does not support this sign-in method.",
  ],
  ["server_error", "The service failed during sign-in. Try again."],
  [
    "temporarily_unavailable",
    "The service is temporarily unavailable. Try again.",
  ],
]);

/** The one-time code that the service sent, or a safe explanation of the refusal. */
export function takeCode(
  sent: URLSearchParams,
  label: string,
  requestedScope?: string,
): string {
  const code = sent.get("code");
  if (code) return code;
  const error = sent.get("error") ?? "";
  const explanation = oauthRejections.get(error);
  if (explanation) {
    // Free-form callback text can contain credentials. Show only scope IDs from our own request.
    const description = sent.get("error_description") ?? "";
    const mentioned = new Set(description.match(/\b[\w-]+(?:\.[\w-]+)+\b/g));
    const scopes =
      error === "invalid_scope"
        ? requestedScope?.split(" ").filter((scope) => mentioned.has(scope))
        : undefined;
    const details = scopes?.length
      ? ` Reported scopes: ${scopes.join(", ")}.`
      : "";
    throw new ToolError(
      "unauthorized",
      `${label} was not connected (${error}). ${explanation}${details}`,
    );
  }
  throw new ToolError(
    "unauthorized",
    `${label} was not connected, because access was not allowed.`,
  );
}

export const issuerIn = (sent: URLSearchParams) => sent.get("iss") ?? undefined;
