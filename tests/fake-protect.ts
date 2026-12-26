import { HIDE_ME } from "./hide-me";

/** Stands in for a UniFi console that runs Protect. */
export const PROTECT_LOGIN = {
  username: "agent",
  password: "fake-protect-password",
};

/** For the official API, which takes no user. */
export const PROTECT_KEY = "fake-protect-key";

/** The start and end of a JPEG, with nothing in between. */
export const PICTURE = new Uint8Array([0xff, 0xd8, 0xff, 0xd9]);

type Data = Record<string, unknown>;

const everything = () => ({
  accessKey: HIDE_ME,
  nvr: {
    id: "nvr1",
    name: "House",
    version: "7.1.0",
    wifiSettings: { ssid: "Home", password: HIDE_ME },
    streamSharing: { token: HIDE_ME, shareLink: HIDE_ME },
  },
  cameras: [
    {
      id: "cam1",
      name: "Front Door",
      marketName: "G4 PTZ",
      state: "CONNECTED",
      featureFlags: { isPtz: true },
      ispSettings: { irLedMode: "auto", brightness: 50 },
      ledSettings: { isEnabled: true, floodLed: false },
      channels: [{ id: 0, rtspAlias: HIDE_ME }],
    },
    {
      id: "cam2",
      name: "Back Door",
      state: "DISCONNECTED",
      featureFlags: { isPtz: false },
      ledSettings: { isEnabled: true, blinkRate: 0 },
    },
  ],
  lights: [{ id: "light1", name: "Porch", isLightOn: false }],
  sensors: [{ id: "sensor1", name: "Window", isOpened: true }],
  doorlocks: [
    {
      id: "lock1",
      name: "Garage",
      lockStatus: "CLOSED",
      credentials: HIDE_ME,
      privateToken: HIDE_ME,
    },
  ],
  chimes: [{ id: "chime1", name: "Kitchen", volume: 80 }],
  viewers: [{ id: "viewer1", name: "Office", liveview: "view1" }],
  bridges: [{ id: "bridge1", name: "Attic", platform: "mt7621" }],
  liveviews: [{ id: "view1", name: "Everything", layout: 4, slots: [] }],
  ringtones: [{ id: "ring1", name: "Traditional", isDefault: true }],
  users: [{ id: "user1", name: "Ada", localUsername: "ada", isOwner: true }],
  groups: [{ id: "group1", name: "Viewers", type: "preset" }],
});

const device = (id: string, name: string) => ({
  id,
  name,
  state: "CONNECTED",
  mac: "AABBCCDDEEFF",
});

const ring = (cameraId: string, volume: number) => ({
  cameraId,
  repeatTimes: 1,
  ringtoneId: "ring1",
  volume,
});

/** What the official API has: the same things, with other fields. */
const official = (): Record<string, Data[]> => ({
  cameras: [
    {
      ...device("cam1", "Front Door"),
      lcdMessage: { type: "CUSTOM_MESSAGE", text: "Back at five" },
      ledSettings: { isEnabled: true, welcomeLed: false, floodLed: false },
      featureFlags: { supportFullHdSnapshot: true, hasSpeaker: true },
    },
    {
      ...device("cam2", "Back Door"),
      lcdMessage: {},
      ledSettings: { isEnabled: true, welcomeLed: false, floodLed: false },
      featureFlags: { supportFullHdSnapshot: false, hasSpeaker: false },
    },
  ],
  lights: [{ ...device("light1", "Porch"), isLightOn: false }],
  sensors: [{ ...device("sensor1", "Window"), isOpened: true }],
  chimes: [
    {
      ...device("chime1", "Kitchen"),
      cameraIds: ["cam1", "cam2"],
      ringSettings: [ring("cam1", 80), ring("cam2", 50)],
    },
    { ...device("chime2", "Attic"), cameraIds: [], ringSettings: [] },
  ],
  viewers: [{ ...device("viewer1", "Office"), liveview: "view1" }],
  bridges: [{ ...device("bridge1", "Attic"), platform: "mt7621" }],
  liveviews: [{ id: "view1", name: "Everything", layout: 4, slots: [] }],
  users: [{ id: "user1", name: "Ada", email: null }],
  "arm-profiles": [
    { id: "arm1", name: "Away", activationDelay: 60_000 },
    { id: "arm2", name: "Night", activationDelay: 0 },
  ],
});

/** For a console where another app keeps the alarm. Two can be armed at once. */
const externalProfiles = [
  { id: "ext1", title: "Away", state: "armed", state_set_at: "2026-01-01" },
  { id: "ext2", title: "Garage", state: "breached" },
  { id: "ext3", title: "Night", state: "disarmed", activation_delay: 30 },
];

const minutesAgo = (minutes: number) => Date.now() - minutes * 60_000;

/** From before the tests started, so the CLI and MCP get the same ones. */
const events: Data[] = [
  { id: "e1", type: "motion", camera: "cam1", start: minutesAgo(300) },
  { id: "e2", type: "motion", camera: "cam2", start: minutesAgo(20) },
  {
    id: "e3",
    type: "smartDetectZone",
    smartDetectTypes: ["person"],
    camera: "cam1",
    start: minutesAgo(10),
  },
  { id: "e4", type: "ring", camera: "cam1", start: minutesAgo(5) },
];

interface Change {
  method: string;
  path: string;
  body: unknown;
}

export function startFakeProtect() {
  /** Every request that would have changed something, in order. */
  const changes: Change[] = [];
  const state = {
    signIns: 0,
    /** The session that counts. A new one ends the last. */
    session: "",
    needsCsrfToSignIn: false,
    /** What signing in answers instead of a session. */
    signInStatus: 200,
    isReadOnly: false,
    picture: PICTURE as Uint8Array<ArrayBuffer>,
    /** What the official API answers instead of anything else. */
    officialStatus: 200,
    apiAnswer: undefined as
      | ((method: string, path: string) => Response | undefined)
      | undefined,
    armMode: { status: "disabled", armProfileId: "arm2" } as Data,
    hasExternalAlarm: false,
    refusesToArm: false,
    /** Whether the last picture from the official API was the larger one. */
    wasLarge: false,
  };

  function answerOfficial(
    { method }: Request,
    path: string,
    query: URLSearchParams,
    text: string,
  ): Response {
    if (state.officialStatus !== 200) {
      return new Response(null, { status: state.officialStatus });
    }
    if (method !== "GET") {
      const body = text ? JSON.parse(text) : null;
      changes.push({ method, path: `integration/v1/${path}`, body });
      const overridden = state.apiAnswer?.(method, path);
      if (overridden) return overridden;
      if (path.endsWith("/talkback-session")) {
        const url = "rtp://192.0.2.20:7004";
        return Response.json({ url, codec: "opus", samplingRate: 24_000 });
      }
      if (path === "arm-profiles/enable" && state.refusesToArm) {
        return new Response(null, { status: 403 });
      }
      if (path === "arm-profiles/settings") Object.assign(state.armMode, body);
      if (path === "arm-profiles/enable") state.armMode.status = "armed";
      if (path === "arm-profiles/disable") state.armMode.status = "disabled";
      return new Response(null, { status: 204 });
    }
    const overridden = state.apiAnswer?.(method, path);
    if (overridden) return overridden;
    if (path === "meta/info") {
      return Response.json({ applicationVersion: "7.4.119" });
    }
    if (path === "nvrs") {
      const { armMode, hasExternalAlarm } = state;
      const featureFlags = { useExternalAlarmManager: hasExternalAlarm };
      return Response.json({
        id: "nvr1",
        name: "House",
        featureFlags,
        armMode,
      });
    }
    if (path === "external/arm-profiles" && state.hasExternalAlarm) {
      return Response.json(externalProfiles);
    }
    if (path === "cameras/cam1/snapshot") {
      state.wasLarge = query.get("highQuality") === "true";
      return new Response(state.picture);
    }
    const found = official()[path];
    return found
      ? Response.json(found)
      : new Response(null, { status: path.endsWith("snapshot") ? 503 : 404 });
  }

  function signIn(request: Request, text: string): Response {
    state.signIns++;
    const csrf = request.headers.get("x-csrf-token");
    if (state.signInStatus !== 200) {
      return new Response(null, { status: state.signInStatus });
    }
    if (state.needsCsrfToSignIn && csrf !== "csrf-for-anyone") {
      return new Response("Forbidden", { status: 403 });
    }
    const { username, password } = JSON.parse(text);
    if (
      username !== PROTECT_LOGIN.username ||
      password !== PROTECT_LOGIN.password
    ) {
      return Response.json({ code: "INVALID_CREDENTIALS" }, { status: 401 });
    }
    state.session = `session-${state.signIns}`;
    return Response.json(
      {},
      {
        headers: {
          "set-cookie": `TOKEN=${state.session}; path=/; secure; httponly`,
          "x-csrf-token": `csrf-for-${state.session}`,
        },
      },
    );
  }

  function answer(path: string, query: URLSearchParams): Response {
    if (path === "bootstrap") return Response.json(everything());
    if (path === "events") {
      const isWithin = ({ start }: Data) =>
        Number(start) >= Number(query.get("start")) &&
        Number(start) <= Number(query.get("end"));
      return Response.json(events.filter(isWithin));
    }
    const event = events.find(({ id }) => path === `events/${id}`);
    if (event) return Response.json(event);
    if (path === "cameras/cam1/snapshot") return new Response(state.picture);
    if (path === "ws/talkback") {
      const camera = query.get("camera");
      const url = `wss://unvr.localdomain:7443/ws/talkback?camera=${camera}`;
      return Response.json({ url });
    }
    return new Response(null, { status: 404 });
  }

  const server = Bun.serve({
    hostname: "127.0.0.1",
    port: 0,
    async fetch(request) {
      const { pathname, searchParams } = new URL(request.url);
      const text = await request.text();
      if (pathname === "/") {
        return new Response("", {
          headers: { "x-csrf-token": "csrf-for-anyone" },
        });
      }
      if (pathname === "/api/auth/login") return signIn(request, text);
      // The console tells anyone what it is, and has no other apps.
      if (pathname === "/api/system") {
        return Response.json({ hardware: { shortname: "UNVR" } });
      }
      if (!pathname.startsWith("/proxy/protect/")) {
        return new Response("Not Found", { status: 404 });
      }
      const { headers, method } = request;
      const officialPath = pathname.split("/proxy/protect/integration/v1/")[1];
      if (officialPath !== undefined) {
        return headers.get("x-api-key") === PROTECT_KEY
          ? answerOfficial(request, officialPath, searchParams, text)
          : new Response("Unauthorized", { status: 401 });
      }
      if (
        !state.session ||
        headers.get("cookie") !== `TOKEN=${state.session}`
      ) {
        return new Response("Unauthorized", { status: 401 });
      }
      const path = pathname.replace("/proxy/protect/api/", "");
      if (method === "GET") return answer(path, searchParams);
      const csrf = headers.get("x-csrf-token");
      if (state.isReadOnly || csrf !== `csrf-for-${state.session}`) {
        return new Response("Forbidden", { status: 403 });
      }
      changes.push({ method, path, body: text ? JSON.parse(text) : null });
      return Response.json({});
    },
  });

  return {
    address: server.url.origin,
    changes,
    state,
    reset() {
      changes.length = 0;
      Object.assign(state, {
        signIns: 0,
        needsCsrfToSignIn: false,
        signInStatus: 200,
        isReadOnly: false,
        picture: PICTURE,
        officialStatus: 200,
        armMode: { status: "disabled", armProfileId: "arm2" },
        hasExternalAlarm: false,
        refusesToArm: false,
      });
    },
    stop: () => server.stop(true),
  };
}
