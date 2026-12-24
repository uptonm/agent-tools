import {
  askDevice,
  type Device,
  type DeviceAnswer,
  type DeviceRequest,
  pathPart,
  ToolError,
} from "@agent-tools/internal";
import { z } from "zod";
import {
  itemsSchema,
  readAnswer,
  readPicture,
  recorderSchema,
  refuse,
} from "./answers";
import { forgetSession, getSession, type Session } from "./session";

/** Where the API of Protect's own app is. */
export const LOCAL_USER_API = "/proxy/protect/api";

/** Older versions don't know every kind. */
const items = itemsSchema.nullish().transform((all) => all ?? []);

/** Everything Protect knows, in one answer. Its own app starts from this too. */
const everythingSchema = z.object({
  nvr: recorderSchema,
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

export type LocalUserClient = ReturnType<typeof createLocalUserClient>;

/**
 * The API that Protect's own app uses, as a user of the console. It isn't
 * documented, but it knows more than the official one: events, locks, groups,
 * and what a camera can do. Secrets are hidden before anything leaves here.
 */
export function createLocalUserClient(
  device: Device,
  user: { username: string; password: string },
) {
  const login = { address: device.address, ...user };

  async function ask(request: DeviceRequest): Promise<DeviceAnswer> {
    const session = getSession(login, () => signIn(device, user));
    const { cookie, csrfToken } = await session;
    const answer = await askDevice(device, {
      ...request,
      path: `${LOCAL_USER_API}/${request.path}`,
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
    refuse(answer.status, request.effect, "user");
    return answer;
  }

  const read = async <Schema extends z.ZodType>(path: string, schema: Schema) =>
    readAnswer(await askSignedIn({ path, effect: "read" }), schema);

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
      const path = `${cameraPath(cameraId)}/snapshot?ts=${Date.now()}&force=true${size}`;
      return readPicture(await askSignedIn({ path, effect: "read" }));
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
      talkback.hostname = new URL(device.address).hostname;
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
