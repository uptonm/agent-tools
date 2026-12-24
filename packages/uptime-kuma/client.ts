import {
  askDevice,
  type Device,
  deviceSocket,
  hasManifest,
  jsonIn,
  makeSure,
  ToolError,
} from "@agent-tools/internal";
import { io, type Socket } from "socket.io-client";
import { z } from "zod";

const LABEL = "Uptime Kuma";
const TIMEOUT_MS = 10_000;
/** How long to wait for everything Kuma sends after a sign-in. */
const COLLECT_MS = 5_000;
/** The last monitor's certificate comes just after the rest. */
const TRAILING_MS = 250;

export type KumaSettings = Omit<Device, "label"> &
  (
    | { readonly mode: "status-page"; readonly slug: string }
    | {
        readonly mode: "signed-in";
        readonly username: string;
        readonly password: string;
        readonly allowUntestedVersion: boolean;
      }
  );

export type SignedInSettings = Extract<KumaSettings, { mode: "signed-in" }>;

export type StatusPageSettings = Extract<KumaSettings, { mode: "status-page" }>;

export interface EventCollector {
  receive(event: string, args: unknown[]): void;
  isComplete(): boolean;
}

export const isKuma = hasManifest("/manifest.json", LABEL);

/** Reads a public JSON route. Gives undefined when Kuma answers 404. */
export async function getPublic<Schema extends z.ZodType>(
  settings: KumaSettings,
  path: string,
  schema: Schema,
): Promise<z.output<Schema> | undefined> {
  const answer = await askDevice(
    { ...settings, label: LABEL },
    { path: `/api/status-page/${path}`, effect: "read" },
  );
  const { status } = answer;
  if (status === 404) return undefined;
  if (status !== 200) {
    throw new ToolError("upstream", `Uptime Kuma returned ${status}.`);
  }
  return parseKuma(schema, jsonIn(answer));
}

/**
 * Signs in over a socket and hands over what Kuma sends on its own. There is
 * nothing to ask for: it sends every monitor's state right after a sign-in.
 * The socket is always closed again.
 */
export async function collectSignedIn(
  settings: SignedInSettings,
  collector: EventCollector,
): Promise<void> {
  const device = { ...settings, label: LABEL };
  await makeSure(device, isKuma);
  const { url, rejectUnauthorized } = deviceSocket(device);
  const socket = io(url, {
    transports: ["websocket"],
    // Its own connection, instead of one kept and shared per address.
    forceNew: true,
    reconnection: false,
    timeout: TIMEOUT_MS,
    rejectUnauthorized,
  });
  try {
    socket.onAny((event: string, ...args: unknown[]) =>
      collector.receive(event, args),
    );
    await connected(socket, url);
    await signIn(socket, settings);
    const deadline = Date.now() + COLLECT_MS;
    while (!collector.isComplete() && Date.now() < deadline) await sleep(25);
    await sleep(TRAILING_MS);
  } finally {
    socket.disconnect();
  }
}

function connected(socket: Socket, url: string): Promise<void> {
  return new Promise((resolve, reject) => {
    socket.once("connect", resolve);
    socket.once("connect_error", (cause) => reject(unreachable(url, cause)));
  });
}

const signInReplySchema = z.object({
  ok: z.boolean().optional(),
  tokenRequired: z.boolean().optional(),
  msg: z.string().optional(),
});

async function signIn(
  socket: Socket,
  { username, password }: SignedInSettings,
): Promise<void> {
  const reply: unknown = await socket
    .timeout(TIMEOUT_MS)
    .emitWithAck("login", { username, password, token: null })
    .catch((cause) => {
      throw new ToolError(
        "upstream",
        "Uptime Kuma did not answer the sign-in.",
        {
          cause,
        },
      );
    });
  const { ok, tokenRequired, msg = "" } = parseKuma(signInReplySchema, reply);
  if (tokenRequired) {
    throw new ToolError(
      "unauthorized",
      "This Uptime Kuma user has two-factor sign-in, which doesn't work here. Use one without it, or the public status page.",
    );
  }
  if (ok) return;
  // Kuma words this like a wrong password, but the password may be fine.
  if (/too frequently|try again later/i.test(msg)) {
    throw new ToolError(
      "rate_limited",
      "Uptime Kuma is limiting sign-ins. Try again in a minute.",
    );
  }
  throw new ToolError(
    "unauthorized",
    "Uptime Kuma rejected the username and password.",
  );
}

export function parseKuma<Schema extends z.ZodType>(
  schema: Schema,
  value: unknown,
): z.output<Schema> {
  const parsed = schema.safeParse(value);
  if (parsed.success) return parsed.data;
  throw new ToolError(
    "upstream",
    "Uptime Kuma sent an unexpected response. This was written for version 1.23.",
    { cause: parsed.error },
  );
}

/** The socket doesn't say whether it was the certificate. */
function unreachable(url: string, cause: unknown): ToolError {
  const hint = url.startsWith("https:")
    ? " If its certificate is self-signed, accept that on the Connectors page."
    : "";
  return new ToolError(
    "upstream",
    `Uptime Kuma did not answer the machine at home.${hint}`,
    { cause },
  );
}

const sleep = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));
