import {
  HOME_BOX_PATH,
  type HomeBoxAsk,
  type HomeBoxReply,
  homeBoxRefusalSchema,
  sealRequest,
} from "@agent-tools/internal";
import type { HomeBox } from "../db/home-box";
import type { Problem } from "./problems";

/** The longest a call may take. Longer than any timeout inside a tool. */
const TIMEOUT_MS = 40_000;
/** How long the box may be silent before we ask whether it's there at all. */
const PATIENCE_MS = 4_000;

export type Sent = { reply: HomeBoxReply } | { problem: Problem };

/** Sends one request through the tunnel. The only file that talks to the home box. */
async function send(
  box: HomeBox,
  ask: HomeBoxAsk,
  signal: AbortSignal,
): Promise<Sent> {
  const { body, openReply } = sealRequest(box.token, ask);
  let response: Response;
  let text: string;
  try {
    response = await fetch(new URL(HOME_BOX_PATH, box.address), {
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
 * Asks the home box something. A slow device gets its time, but a box that
 * doesn't even answer a hello is given up on.
 */
export async function ask(box: HomeBox, ask: HomeBoxAsk): Promise<Sent> {
  if (ask.kind === "hello") return hello(box);
  const giveUp = new AbortController();
  const sent = send(
    box,
    ask,
    AbortSignal.any([giveUp.signal, AbortSignal.timeout(TIMEOUT_MS)]),
  );
  const first = await Promise.race([
    sent,
    new Promise<undefined>((resolve) => setTimeout(resolve, PATIENCE_MS)),
  ]);
  if (first) return first;
  const pulse = hello(box);
  // The call may still settle first, and then its own answer counts.
  const isSettled = await Promise.race([
    sent.then(() => true),
    pulse.then(() => false),
  ]);
  if (isSettled || "reply" in (await pulse)) return sent;
  giveUp.abort();
  return { problem: "no-answer" };
}

/**
 * Whether Cloudflare Access really guards the address: without its token, a
 * request must not get through to `serve`.
 */
export async function isGuarded(address: string): Promise<boolean> {
  const response = await fetch(new URL(HOME_BOX_PATH, address), {
    method: "POST",
    redirect: "manual",
    signal: AbortSignal.timeout(PATIENCE_MS),
  }).catch(() => undefined);
  if (!response) return true;
  const { status } = response;
  return (status >= 300 && status < 400) || status === 401 || status === 403
    ? !homeBoxRefusalSchema.safeParse(parseJson(await response.text())).success
    : false;
}
