import { setTimeout as sleep } from "node:timers/promises";
import {
  type HomeBoxAsk,
  type HomeBoxReply,
  homeBoxPathOf,
  homeBoxRefusalSchema,
  sealRequest,
} from "@agent-tools/internal";
import { permits } from "../db/daemons";
import type { HomeBox } from "../db/home-box";
import type { Problem } from "./problems";

/** The longest a call may take. Longer than any timeout inside a tool. */
const TIMEOUT_MS = 40_000;
/** Shorter for a step of a sign-in, which holds up everyone who needs the same one. Longer than the box takes. */
const SHORTER_TIMEOUTS_MS: Partial<Record<HomeBoxAsk["kind"], number>> = {
  "sign-in": 20_000,
  "log-in": 20_000,
  find: 15_000,
  look: 12_000,
};
/** How long the box may be silent before we ask whether it's there at all. */
const PATIENCE_MS = 4_000;
/** Long enough for a tunnel that just lost its connection to have another. */
const BETWEEN_HELLOS_MS = 1_000;

export type Sent = { reply: HomeBoxReply } | { problem: Problem };

/** Sends one request through the tunnel. The only file that talks to the home box. */
async function send(
  box: HomeBox,
  ask: HomeBoxAsk,
  signal: AbortSignal,
): Promise<Sent> {
  const allowed = () =>
    box.identity
      ? permits(box.identity.userId, box.identity.id, ask)
      : ask.kind !== "relay";
  if (!(await allowed())) return { problem: "revoked" };
  const { body, openReply } = sealRequest(box.token, ask);
  let response: Response;
  let text: string;
  try {
    response = await fetch(new URL(homeBoxPathOf(ask), box.address), {
      method: "POST",
      headers: {
        "content-type": "text/plain",
        "CF-Access-Client-Id": box.accessId,
        "CF-Access-Client-Secret": box.accessSecret,
      },
      body,
      // Cloudflare Access refuses by sending visitors to a login page.
      redirect: "manual",
      signal,
    });
    text = await response.text();
  } catch {
    return { problem: "no-answer" };
  }

  const { status } = response;
  if (status === 200) {
    if (!(await allowed())) return { problem: "revoked" };
    const reply = openReply(text);
    return reply ? { reply } : { problem: "stranger" };
  }
  const refusal = homeBoxRefusalSchema.safeParse(parseJson(text));
  if (refusal.success) return { problem: refusal.data.refused };
  if ((status >= 300 && status < 400) || status === 401 || status === 403) {
    return { problem: "access" };
  }
  // Cloudflare has no tunnel to send it to: its error 1033.
  if (status === 530) return { problem: "tunnel" };
  // The tunnel is up, but nothing listens behind it.
  if (status >= 502 && status <= 504) return { problem: "serve" };
  return { problem: "stranger" };
}

function parseJson(text: string): unknown {
  try {
    return JSON.parse(text);
  } catch {
    return undefined;
  }
}

const hello = (box: HomeBox) =>
  send(box, { kind: "hello" }, AbortSignal.timeout(PATIENCE_MS));

/**
 * Whether the box answers one of two hellos. They overlap, so that a box that's
 * gone is noticed nearly as fast as with one.
 */
async function isThere(box: HomeBox): Promise<boolean> {
  let hasAnswered = false;
  const sayHello = async () => {
    hasAnswered ||= "reply" in (await hello(box));
    return hasAnswered;
  };
  const second = sleep(BETWEEN_HELLOS_MS).then(sayHello);
  return (await sayHello()) || second;
}

/** Without a confirmation, the box only says what would change. */
const isChange = (ask: HomeBoxAsk) =>
  (ask.kind === "call" &&
    ask.effect !== "read" &&
    (Object(ask.input) as { confirm?: unknown }).confirm === true) ||
  (ask.kind === "api" && ask.effect !== "read");

/**
 * Asks the home box something. A slow device gets its time, but a box that
 * doesn't even answer a hello is given up on. Not with a change: it may be
 * running, and then its own answer is worth the wait.
 */
export async function ask(box: HomeBox, ask: HomeBoxAsk): Promise<Sent> {
  if (ask.kind === "hello") return hello(box);
  const giveUp = new AbortController();
  const timeout = SHORTER_TIMEOUTS_MS[ask.kind] ?? TIMEOUT_MS;
  const sent = send(
    box,
    ask,
    AbortSignal.any([giveUp.signal, AbortSignal.timeout(timeout)]),
  );
  if (isChange(ask)) return sent;
  const first = await Promise.race([sent, sleep(PATIENCE_MS, undefined)]);
  if (first) return first;
  // The call may still settle first, and then its own answer counts.
  const goesOn = await Promise.race([sent.then(() => true), isThere(box)]);
  if (goesOn) return sent;
  giveUp.abort();
  return { problem: "no-answer" };
}

/** Cloudflare Access sends visitors to its login page, or says who refuses them. */
function isFromAccess(response: Response, text: string): boolean {
  const { status, headers } = response;
  if (status >= 300 && status < 400) {
    const login = URL.parse(headers.get("location") ?? "");
    return (
      login?.protocol === "https:" &&
      login.hostname.endsWith(".cloudflareaccess.com")
    );
  }
  if (status !== 401 && status !== 403) return false;
  const authenticate = headers.get("www-authenticate") ?? "";
  return /cloudflare.access/i.test(`${authenticate} ${text}`);
}

/**
 * Whether Cloudflare Access really guards the address. Asks without its token,
 * and only a refusal by Access itself will do: the token goes to this address
 * next, and a mistyped one may belong to somebody else.
 */
export async function findGuard(
  address: string,
): Promise<"access" | "none" | "unknown" | "no-answer"> {
  try {
    const response = await fetch(
      new URL(homeBoxPathOf({ kind: "hello" }), address),
      {
        method: "POST",
        redirect: "manual",
        signal: AbortSignal.timeout(PATIENCE_MS),
      },
    );
    const text = await response.text();
    if (isFromAccess(response, text)) return "access";
    const { status } = response;
    const isRefusal =
      (status >= 300 && status < 400) || status === 401 || status === 403;
    // `serve` itself refuses with a 401, so the request got through to it.
    const isServe = homeBoxRefusalSchema.safeParse(parseJson(text)).success;
    return isRefusal && !isServe ? "unknown" : "none";
  } catch {
    return "no-answer";
  }
}
