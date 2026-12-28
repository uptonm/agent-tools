import { setTimeout as sleep } from "node:timers/promises";
import { codeOf } from "../server/trace";
import { pushAddressOf } from "./address";
import { encryptFor, type Subscription } from "./encrypt";
import { type PushKeys, signedFor } from "./keys";

const PATIENCE_MS = 10_000;
/** Before each new try. */
const WAITS_MS = [500, 3_000];
/** After it, a push service drops what it couldn't deliver. Google takes no more than four weeks. */
const MOST_SECONDS = 7 * 24 * 3600;

/** `ended` when the browser gave this address up, for good. */
export type Pushed = "sent" | "ended" | "failed" | "skipped";

/** One word is all that Apple says about it. Anything longer stays out of the log. */
async function reasonIn(response: Response): Promise<string> {
  const text = await response.text().catch(() => "");
  return text.match(/"reason"\s*:\s*"([A-Za-z]{1,40})"/)?.[1] ?? "";
}

/** One try. A number is what the push service answered, when that can change. */
async function tryOnce(
  { address, body, headers }: PushRequest,
  host: string,
): Promise<Pushed | "again"> {
  try {
    const response = await fetch(address, {
      method: "POST",
      headers,
      body,
      redirect: "error",
      signal: AbortSignal.timeout(PATIENCE_MS),
    });
    if (response.ok) {
      await response.body?.cancel();
      return "sent";
    }
    const { status } = response;
    const reason = await reasonIn(response);
    if (status === 404 || status === 410) return "ended";
    console.error(`Notification: ${host} answered ${status} ${reason}`.trim());
    return status === 429 || status >= 500 ? "again" : "failed";
  } catch (error) {
    console.error(`Notification: no answer from ${host}: ${codeOf(error)}`);
    return "again";
  }
}

interface PushRequest {
  readonly address: string;
  readonly body: Uint8Array<ArrayBuffer>;
  readonly headers: Record<string, string>;
}

/** Sends text to one browser. It's worth nothing after `endsAt`. */
export async function push(
  subscription: Subscription,
  text: string,
  keys: PushKeys,
  {
    endsAt,
    topic,
    canSend,
  }: {
    endsAt: Date;
    topic: string;
    canSend?: (() => Promise<boolean>) | undefined;
  },
): Promise<Pushed> {
  // Checked when it was saved too. This is the last place before it's used.
  const address = pushAddressOf(subscription.address);
  if (!address) return "ended";
  const request: PushRequest = {
    address,
    body: new Uint8Array(encryptFor(subscription, text)),
    headers: {
      authorization: signedFor(address, keys),
      "content-encoding": "aes128gcm",
      "content-type": "application/octet-stream",
      topic,
      urgency: "normal",
    },
  };
  const { host } = new URL(address);
  for (const wait of [...WAITS_MS, undefined]) {
    if (canSend && !(await canSend())) return "skipped";
    const seconds = Math.floor((endsAt.getTime() - Date.now()) / 1000);
    if (seconds <= 0) return "skipped";
    request.headers.ttl = String(Math.min(seconds, MOST_SECONDS));
    const pushed = await tryOnce(request, host);
    if (pushed !== "again") return pushed;
    if (wait === undefined) break;
    await sleep(wait);
  }
  return "failed";
}
