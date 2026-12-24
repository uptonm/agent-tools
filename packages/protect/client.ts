import {
  askDevice,
  type Device,
  type DeviceAnswer,
  type DeviceRequest,
  hideSecrets,
  isConsoleApp,
  makeSure,
  pathPart,
  ToolError,
} from "@agent-tools/internal";
import { z } from "zod";
import { forgetSession, getSession, type Session } from "./session";

const API = "/proxy/protect/api";
const MAYBE_CHANGED =
  " The change may have been made, so check before trying again.";

const itemSchema = z.looseObject({
  id: z.string(),
  name: z.string().nullish(),
});
export type ProtectItem = z.output<typeof itemSchema>;

/** Older versions don't know every kind. */
const items = z
  .array(itemSchema)
  .nullish()
  .transform((all) => all ?? []);

/** Everything Protect knows, in one answer. Its own app starts from this too. */
const everythingSchema = z.object({
  nvr: z.looseObject({ name: z.string().nullish() }),
  cameras: items,
  lights: items,
  sensors: items,
  doorlocks: items,
  chimes: items,
  viewers: items,
  bridges: items,
  liveviews: items,
  ringtones: items,
  users: items,
  groups: items,
});
export type CollectionKey = Exclude<
  keyof z.output<typeof everythingSchema>,
  "nvr"
>;

const eventSchema = z.looseObject({
  id: z.string(),
  type: z.string().nullish(),
  start: z.number().nullish(),
  camera: z.string().nullish(),
  smartDetectTypes: z.array(z.string()).nullish(),
});
export type ProtectEvent = z.output<typeof eventSchema>;

interface ProtectSettings {
  address: string;
  username: string;
  password: string;
  acceptSelfSigned: string | undefined;
}

export type ProtectClient = ReturnType<typeof createProtectClient>;

const isProtect = isConsoleApp(API);
/** For a search, which must not take just any device for a console. */
export const isSurelyProtect = isConsoleApp(API, { mustSayConsole: true });

/**
 * The only file that talks to UniFi Protect, through the API its own app uses.
 * The official one takes an API key, but has no events, locks or groups.
 * Secrets are hidden before anything leaves here.
 */
export function createProtectClient({
  address,
  username,
  password,
  acceptSelfSigned,
}: ProtectSettings) {
  const login = { address, username, password };
  const device: Device = {
    label: "UniFi Protect",
    address,
    acceptSelfSigned,
  };
  let checked: Promise<void> | undefined;

  async function ask(request: DeviceRequest): Promise<DeviceAnswer> {
    checked ??= makeSure(device, isProtect);
    await checked;
    const session = getSession(login, () =>
      signIn(device, { username, password }),
    );
    const { cookie, csrfToken } = await session;
    const answer = await askDevice(device, {
      ...request,
      path: `${API}/${request.path}`,
      headers: {
        cookie,
        accept: "application/json",
        ...(csrfToken && { "x-csrf-token": csrfToken }),
      },
    });
    if (answer.status !== 401 && answer.status !== 403) return answer;
    forgetSession(login, session);
    return answer;
  }

  /** Signs in again once when the session has expired. Nothing was done, so a change is safe to repeat. */
  async function askSignedIn(request: DeviceRequest): Promise<DeviceAnswer> {
    let answer = await ask(request);
    if (answer.status === 401 || answer.status === 403) {
      answer = await ask(request);
    }
    refuse(answer.status, request.effect);
    return answer;
  }

  async function read<Schema extends z.ZodType>(
    path: string,
    schema: Schema,
  ): Promise<z.output<Schema>> {
    const { bytes } = await askSignedIn({ path, effect: "read" });
    const parsed = schema.safeParse(hideSecrets(readJson(bytes)));
    if (parsed.success) return parsed.data;
    throw new ToolError(
      "upstream",
      "UniFi Protect sent an unexpected answer.",
      {
        cause: parsed.error,
      },
    );
  }

  const change = (
    method: "POST" | "PATCH",
    path: string,
    body?: Record<string, unknown>,
  ) => askSignedIn({ path, method, body, effect: "write" });

  const cameraPath = (id: string) => `cameras/${pathPart(id)}`;

  return {
    everything: () => read("bootstrap", everythingSchema),

    /** Times are milliseconds since 1970. */
    events: (start: number, end: number) =>
      read(`events?start=${start}&end=${end}`, z.array(eventSchema)),

    event: (id: string) => read(`events/${pathPart(id)}`, eventSchema),

    /** A JPEG. */
    async snapshot(cameraId: string, width?: number): Promise<Uint8Array> {
      const size = width === undefined ? "" : `&w=${width}`;
      const { bytes } = await askSignedIn({
        path: `${cameraPath(cameraId)}/snapshot?ts=${Date.now()}&force=true${size}`,
        effect: "read",
      });
      if (bytes[0] === 0xff && bytes[1] === 0xd8) return bytes;
      throw new ToolError("upstream", "UniFi Protect didn't send a picture.");
    },

    /** Changes only the fields it's given. */
    async update(
      kind: "cameras" | "lights",
      id: string,
      changes: Record<string, unknown>,
    ): Promise<void> {
      await change("PATCH", `${kind}/${pathPart(id)}`, changes);
    },

    /** Turns a camera from where it points now, in the steps of its motor. */
    async move(
      cameraId: string,
      { pan, tilt, speed }: { pan: number; tilt: number; speed: number },
    ): Promise<void> {
      await change("POST", `${cameraPath(cameraId)}/move`, {
        type: "relative",
        payload: {
          panPos: pan,
          tiltPos: tilt,
          panSpeed: speed,
          tiltSpeed: speed,
          scale: 0,
        },
      });
    },

    /** The console keeps the home position as preset -1. */
    async goToHomePosition(cameraId: string): Promise<void> {
      await change("POST", `${cameraPath(cameraId)}/ptz/goto/-1`);
    },

    /** Where to send sound for a camera's speaker. The console writes its own name for itself in it, so this puts back the address we know. */
    async talkbackUrl(cameraId: string): Promise<string> {
      const answer = await read(
        `ws/talkback?${new URLSearchParams({ camera: cameraId })}`,
        z.object({ url: z.url() }),
      );
      const talkback = new URL(answer.url);
      talkback.hostname = new URL(address).hostname;
      return talkback.href;
    },
  };
}

const csrfTokenIn = (headers: Headers) =>
  headers.get("x-updated-csrf-token") ??
  headers.get("x-csrf-token") ??
  undefined;

async function signIn(
  device: Device,
  user: { username: string; password: string },
): Promise<Session> {
  const attempt = (csrfToken?: string) =>
    askDevice(device, {
      path: "/api/auth/login",
      method: "POST",
      headers: csrfToken ? { "x-csrf-token": csrfToken } : {},
      body: { ...user, rememberMe: true, token: "" },
      effect: "read",
    });

  let answer = await attempt();
  let csrfToken: string | undefined;
  if (answer.status === 403) {
    // Some consoles want a CSRF token to sign in too, and give it to anyone.
    const root = await askDevice(device, { path: "/", effect: "read" });
    csrfToken = csrfTokenIn(root.headers);
    if (csrfToken) answer = await attempt(csrfToken);
  }

  const { status, headers } = answer;
  if (status === 429) {
    throw new ToolError(
      "rate_limited",
      "The UniFi console is limiting sign-ins. Wait a minute before trying again.",
    );
  }
  if (status === 499) {
    throw new ToolError(
      "unauthorized",
      "That UniFi user needs a second factor to sign in. Use a local user without one.",
    );
  }
  if (status >= 400 && status < 500) {
    throw new ToolError(
      "unauthorized",
      "The UniFi console rejected the username or password.",
    );
  }
  const cookie = headers
    .getSetCookie()
    .map((each) => each.split(";")[0] ?? "")
    .find((each) => /^(UOS_)?TOKEN=./.test(each));
  if (status !== 200 || !cookie) {
    throw new ToolError(
      "upstream",
      `The UniFi console didn't sign in. It answered with status ${status}.`,
    );
  }
  return { cookie, csrfToken: csrfTokenIn(headers) ?? csrfToken };
}

function readJson(bytes: Uint8Array): unknown {
  try {
    return JSON.parse(new TextDecoder().decode(bytes));
  } catch {
    return undefined;
  }
}

function refuse(status: number, effect: DeviceRequest["effect"]): void {
  if (status >= 200 && status < 300) return;
  if (status === 401 || status === 403) {
    throw new ToolError(
      "unauthorized",
      "UniFi Protect doesn't let this user do that.",
    );
  }
  if (status === 404) {
    throw new ToolError(
      "not_found",
      "UniFi Protect doesn't have that, or this version of it can't do that.",
    );
  }
  if (status === 429) {
    throw new ToolError(
      "rate_limited",
      "UniFi Protect is limiting requests. Wait before trying again.",
    );
  }
  const caution = effect === "write" && status >= 500 ? MAYBE_CHANGED : "";
  throw new ToolError(
    "upstream",
    `UniFi Protect answered with status ${status}.${caution}`,
  );
}
