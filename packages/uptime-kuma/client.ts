import {
  askDevice,
  type Device,
  deviceSocket,
  hasManifest,
  jsonIn,
  makeSure,
  readClaims,
  type Tokens,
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

/** What signs in: the token of a sign-in before, or a password that was saved before only the token was. */
export type KumaLogin =
  | { readonly token: string }
  | { readonly username: string; readonly password: string };

export type KumaSettings = Omit<Device, "label"> &
  (
    | { readonly mode: "status-page"; readonly slug: string }
    | {
        readonly mode: "signed-in";
        readonly login: KumaLogin;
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

/** Who a login is for. A token says so itself. */
export const userOf = (login: KumaLogin): string | undefined =>
  "token" in login
    ? readClaims(login.token, z.object({ username: z.string() }))?.username
    : login.username;

/** Runs something on a socket of its own, which is always closed again. */
async function withSocket<Result>(
  settings: Omit<Device, "label">,
  run: (socket: Socket) => Promise<Result>,
  prepare?: (socket: Socket) => void,
): Promise<Result> {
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
    prepare?.(socket);
    await connected(socket, url);
    return await run(socket);
  } finally {
    socket.disconnect();
  }
}

/** Asks for something by the name of Kuma's event. Gives the whole answer, and throws when Kuma refuses. */
export type Ask = (event: string, ...args: unknown[]) => Promise<unknown>;

/**
 * Signs in and hands over what Kuma sends on its own. Then `run` can ask for
 * more, on the same socket.
 */
export const runSignedIn = <Result>(
  settings: SignedInSettings,
  collector: EventCollector,
  run: (ask: Ask) => Promise<Result>,
): Promise<Result> =>
  withSocket(
    settings,
    async (socket) => {
      await signIn(socket, settings.login);
      const deadline = Date.now() + COLLECT_MS;
      while (!collector.isComplete() && Date.now() < deadline) await sleep(25);
      return run((event, ...args) => ask(socket, event, args));
    },
    (socket) =>
      socket.onAny((event: string, ...args: unknown[]) =>
        collector.receive(event, args),
      ),
  );

/** For reading there is nothing to ask for: Kuma sends every monitor's state right after a sign-in. */
export const collectSignedIn = (
  settings: SignedInSettings,
  collector: EventCollector,
): Promise<void> => runSignedIn(settings, collector, () => sleep(TRAILING_MS));

const answerSchema = z.looseObject({
  ok: z.boolean(),
  msg: z.string().optional(),
});

/** Kuma's own words, unless they're from its database: those repeat what was sent, with passwords. */
const reasonIn = (msg = "") =>
  msg.length < 200 && !/[`\\]|SQL|insert |update |select /i.test(msg)
    ? msg
    : "";

async function ask(
  socket: Socket,
  event: string,
  args: unknown[],
): Promise<unknown> {
  const reply: unknown = await socket
    .timeout(TIMEOUT_MS)
    .emitWithAck(event, ...args)
    .catch(() => {
      throw new ToolError(
        "upstream",
        "Uptime Kuma did not answer. The change may have been made, so check before trying again.",
      );
    });
  const answer = parseKuma(answerSchema, reply);
  if (answer.ok) return answer;
  throw new ToolError(
    "upstream",
    `Uptime Kuma refused it. ${reasonIn(answer.msg)}`.trim(),
  );
}

/** Gets a token for a password, and with two-factor sign-in for the code of the moment too. */
export const logIn = (
  settings: Omit<Device, "label">,
  login: { username: string; password: string; code: string },
): Promise<Tokens> =>
  withSocket(settings, async (socket) => {
    const token = await sendPassword(socket, login);
    if (token) return { accessToken: token };
    throw new ToolError("upstream", "Uptime Kuma sent no token.");
  });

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
  token: z.string().min(1).optional(),
});

const signIn = (socket: Socket, login: KumaLogin) =>
  "token" in login
    ? sendToken(socket, login.token)
    : sendPassword(socket, login);

async function send(socket: Socket, event: string, value: unknown) {
  const reply: unknown = await socket
    .timeout(TIMEOUT_MS)
    .emitWithAck(event, value)
    .catch((cause) => {
      throw new ToolError(
        "upstream",
        "Uptime Kuma did not answer the sign-in.",
        {
          cause,
        },
      );
    });
  return parseKuma(signInReplySchema, reply);
}

async function sendToken(socket: Socket, token: string): Promise<void> {
  const { ok } = await send(socket, "loginByToken", token);
  if (ok) return;
  throw new ToolError(
    "unauthorized",
    "The sign-in at Uptime Kuma has ended. Sign in again on the Connectors page. It ends when the password changes.",
  );
}

/** Returns the token that Kuma gives for it. */
async function sendPassword(
  socket: Socket,
  {
    username,
    password,
    code = "",
  }: { username: string; password: string; code?: string },
): Promise<string | undefined> {
  const { ok, tokenRequired, msg, token } = await send(socket, "login", {
    username,
    password,
    token: code || null,
  });
  if (ok) return token;
  if (tokenRequired) {
    throw new ToolError(
      "unauthorized",
      "This Uptime Kuma user has two-factor sign-in. Enter the code from their authenticator app as well.",
    );
  }
  // Kuma words this like a wrong password, but the password may be fine.
  if (/too frequently|try again later/i.test(msg ?? "")) {
    throw new ToolError(
      "rate_limited",
      "Uptime Kuma is limiting sign-ins. Try again in a minute.",
    );
  }
  // 1.23 and 2.x word it differently.
  if (/invalid ?token/i.test(msg ?? "")) {
    throw new ToolError(
      "unauthorized",
      "Uptime Kuma didn't take that code. Each one works once and only for a moment, so use the next one.",
    );
  }
  throw new ToolError(
    "unauthorized",
    "Uptime Kuma rejected the username and password. Check both, and sign in again.",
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
    "Uptime Kuma sent an unexpected response. This was written for versions 1.23 and 2.x.",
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

const sleep = (ms: number) =>
  new Promise<void>((resolve) => setTimeout(resolve, ms));
