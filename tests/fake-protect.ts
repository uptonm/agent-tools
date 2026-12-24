import { HIDE_ME } from "./hide-me";

/** Stands in for a UniFi console that runs Protect. */
export const PROTECT_LOGIN = {
  username: "agent",
  password: "fake-protect-password",
};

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
  };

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
      });
    },
    stop: () => server.stop(true),
  };
}
