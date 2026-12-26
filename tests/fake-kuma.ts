import { createServer as createHttpServer } from "node:http";
import { createServer as createHttpsServer } from "node:https";
import type { AddressInfo } from "node:net";
import { Server, type Socket } from "socket.io";

/**
 * Stands in for Uptime Kuma 1.23, on a real port: its public status page, and
 * its socket through the real Socket.IO server. Shapes and order follow the
 * server's source at 1.23.17, and at 2.5.13 once a test sets that version.
 */
export const KUMA_USERNAME = "agent";
export const KUMA_PASSWORD = "fake-kuma-password";
export const KUMA_SLUG = "home";
/** What the authenticator app shows for a user with two-factor sign-in. */
export const KUMA_CODE = "730164";
/** The end of every token. */
export const KUMA_TOKEN = "fake-kuma-token";

const beat = (status: number, time: string, ping: number | null, msg = "") => ({
  status,
  time: `2026-07-17 ${time}`,
  ping,
  msg,
});

const BEATS: Record<string, ReturnType<typeof beat>[]> = {
  1: [
    beat(1, "09:20:00.000", 12, "200 - OK"),
    beat(1, "09:21:00.000", 18, "200 - OK"),
    beat(1, "09:22:00.123", 15, "200 - OK"),
  ],
  2: [
    beat(1, "09:20:30.000", 40, "200 - OK"),
    beat(0, "09:21:30.000", null, "connect ECONNREFUSED"),
  ],
  3: [beat(3, "09:15:00.000", 22)],
};
const UPTIME: Record<string, number> = { 1: 0.9987, 2: 0.5, 3: 1, 4: 0 };

const MAINTENANCES = [
  {
    id: 4,
    title: "Router firmware",
    description: "Upgrade window",
    strategy: "single",
    timeslotList: [
      { startDate: "2026-07-20 02:00:00", endDate: "2026-07-20 04:00:00" },
    ],
    durationMinutes: null,
    timezone: "America/New_York",
    timezoneOffset: "-04:00",
    status: "under-maintenance",
  },
  {
    id: 5,
    title: "Nightly backup",
    description: null,
    strategy: "cron",
    timeslotList: [
      {
        startDate: "2026-07-17T09:00:00.000Z",
        endDate: "2026-07-17T10:00:00.000Z",
      },
    ],
    durationMinutes: 60,
    timezone: "UTC",
    timezoneOffset: "+00:00",
    status: "scheduled",
  },
];

const PAGE = {
  config: {
    slug: KUMA_SLUG,
    title: "Homelab Status",
    description: "Services at home",
    published: true,
    showCertificateExpiry: true,
  },
  incident: {
    id: 7,
    style: "warning",
    title: "Degraded uploads",
    content: "Uploads may time out.",
    createdDate: "2026-07-16 20:00:00",
    lastUpdatedDate: "2026-07-17 08:30:00",
  },
  publicGroupList: [
    {
      id: 1,
      name: "Core",
      monitorList: [
        {
          id: 1,
          name: "caddy",
          type: "http",
          certExpiryDaysRemaining: 12,
          validCert: true,
        },
        {
          id: 2,
          name: "atlas",
          type: "http",
          url: "https://atlas.example.com",
          certExpiryDaysRemaining: "",
          validCert: false,
        },
      ],
    },
    // The same monitor can be in two groups.
    {
      id: 2,
      name: "Media",
      monitorList: [
        { id: 3, name: "bridge", type: "ping" },
        { id: 1, name: "caddy", type: "http" },
      ],
    },
  ],
  maintenanceList: MAINTENANCES.slice(0, 1),
};

/** In every monitor and notification. It must never come out of a tool. */
export const KUMA_HIDDEN = "hidden-in-a-monitor";
/** These take any change and stay as they are, for the test that makes each change twice. */
export const STEADY = { monitor: 4, newMonitor: "spare", maintenance: 5 };

export interface FakeMonitor {
  id: number;
  name: string;
  type: string;
  [field: string]: unknown;
}

const monitor = (
  id: number,
  name: string,
  type: string,
  more: object,
): FakeMonitor => ({
  id,
  name,
  type,
  url: null,
  hostname: null,
  port: null,
  active: true,
  interval: 60,
  retryInterval: 60,
  maxretries: 1,
  timeout: 48,
  parent: null,
  accepted_statuscodes: ["200-299"],
  notificationIDList: { 1: true },
  basic_auth_user: "agent",
  basic_auth_pass: KUMA_HIDDEN,
  // Only for showing it. An edit ignores these.
  tags: [],
  includeSensitiveData: true,
  ...more,
});

const createMonitors = (): Record<string, FakeMonitor> => ({
  1: monitor(1, "caddy", "http", { url: "https://caddy.example.com" }),
  2: monitor(2, "atlas", "http", { url: "https://atlas.example.com" }),
  3: monitor(3, "bridge", "ping", { hostname: "192.0.2.1" }),
  // Not on the public page, and never checked, because it's paused.
  4: monitor(4, "private", "http", {
    url: "https://p.example.com",
    active: false,
  }),
});

const NOTIFICATIONS = [
  { id: 1, name: "Phone", isDefault: true, active: true },
  { id: 2, name: "Mail", isDefault: false, active: true },
].map((each) => ({
  ...each,
  config: JSON.stringify({ token: KUMA_HIDDEN }),
}));

const PAGES = {
  1: { id: 1, slug: KUMA_SLUG, title: "Homelab Status", published: true },
  2: { id: 2, slug: "guests", title: "For guests", published: true },
};

const certificate = (valid: boolean, days: number, issuer: object) =>
  JSON.stringify({
    valid,
    certInfo: {
      subject: { CN: "caddy.example.com" },
      issuer,
      validTo: "2026-07-29T12:00:00.000Z",
      daysRemaining: days,
      certType: "server",
    },
  });

type State = Awaited<ReturnType<typeof startFakeKuma>>["state"];
type Reply = (answer: object) => void;

/** What each event does once somebody is signed in. */
function answerChanges(socket: Socket, state: State, isOld: () => boolean) {
  const on = (event: string, act: (...args: never[]) => object | undefined) =>
    socket.on(event, (...args: unknown[]) => {
      const acknowledge = args.pop() as Reply;
      if (!event.startsWith("get")) state.changes.push(event);
      const { refusal } = state;
      state.refusal = undefined;
      try {
        if (refusal) throw new Error(refusal);
        if (event === state.refuses) throw new Error("Not today.");
        acknowledge({ ok: true, ...act(...(args as never[])) });
      } catch (error) {
        acknowledge({ ok: false, msg: (error as Error).message });
      }
    });
  const find = (id: number) => {
    const found = state.monitors[id];
    if (!found) throw new Error("Cannot read properties of null");
    return found;
  };
  const check = ({ accepted_statuscodes: codes, interval }: FakeMonitor) => {
    if (!(codes as unknown[]).every((code) => typeof code === "string")) {
      throw new Error("Accepted status codes are not all strings");
    }
    if (Number(interval) < 20) throw new Error("Interval cannot be less");
  };
  const newId = (ids: number[]) => Math.max(0, ...ids) + 1;

  on("getMonitor", (id: number) => ({ monitor: find(id) }));
  on("add", (monitor: FakeMonitor) => {
    check(monitor);
    // The database's own words, which repeat what was sent.
    if (state.version.startsWith("1.") && "conditions" in monitor) {
      throw new Error(
        `insert into \`monitor\` values ('${KUMA_HIDDEN}') - table monitor has no column named conditions`,
      );
    }
    const id = newId(Object.keys(state.monitors).map(Number));
    if (monitor.name !== STEADY.newMonitor) {
      state.monitors[id] = { active: true, ...monitor, id };
    }
    return { monitorID: id };
  });
  on("editMonitor", (monitor: FakeMonitor) => {
    check(monitor);
    const old = find(monitor.id);
    if (monitor.id === STEADY.monitor) return undefined;
    // It takes every field from what was sent, also the ones that are missing there.
    const { tags, includeSensitiveData, active } = old;
    const fields = Object.keys(old).map((field) => [field, monitor[field]]);
    const kept = { tags, includeSensitiveData, active };
    state.monitors[old.id] = { ...Object.fromEntries(fields), ...kept };
    return { monitorID: old.id };
  });
  const setActive = (active: boolean) => (id: number) => {
    if (id !== STEADY.monitor) find(id).active = active;
    return undefined;
  };
  on("pauseMonitor", setActive(false));
  on("resumeMonitor", setActive(true));
  on("deleteMonitor", (id: number) => {
    if (id !== STEADY.monitor) delete state.monitors[id];
    return undefined;
  });

  on("addMaintenance", (maintenance: Record<string, unknown>) => {
    const id = newId(state.maintenances.map((each) => each.id));
    const [startDate, endDate] = maintenance.dateRange as string[];
    state.maintenances.push({
      ...maintenance,
      id,
      timeslotList: [{ startDate, endDate }],
      timezone: maintenance.timezoneOption,
      timezoneOffset: "+00:00",
      status: "scheduled",
    });
    return { maintenanceID: id };
  });
  on("addMonitorMaintenance", (id: number, monitors: unknown) => {
    state.maintenanceFor[id] = { monitors };
    return undefined;
  });
  on("addMaintenanceStatusPage", (id: number, pages: unknown) => {
    state.maintenanceFor[id] = { ...Object(state.maintenanceFor[id]), pages };
    return undefined;
  });
  on("deleteMaintenance", (id: number) => {
    if (id !== STEADY.maintenance) {
      state.maintenances = state.maintenances.filter((each) => each.id !== id);
    }
    return undefined;
  });

  const incidentsOn = (slug: string) =>
    state.incidents.filter((each) => each.slug === slug);
  on("postIncident", (slug: string, incident: object) => {
    if (isOld()) for (const each of incidentsOn(slug)) each.pin = false;
    const id = newId(state.incidents.map((each) => Number(each.id)));
    const createdDate = "2026-07-17 09:00:00";
    const added = { ...incident, id, slug, createdDate };
    state.incidents.unshift({ ...added, pin: true, active: true });
    return { incident: added };
  });
  on("unpinIncident", (slug: string) => {
    for (const each of incidentsOn(slug)) each.pin = false;
    return undefined;
  });
  if (isOld()) return;
  on("getIncidentHistory", (slug: string) => ({
    incidents: incidentsOn(slug),
  }));
  on("resolveIncident", (slug: string, id: number) => {
    const found = incidentsOn(slug).find((each) => each.id === id);
    if (!found) throw new Error("Incident not found or access denied");
    Object.assign(found, { pin: false, active: false });
    return undefined;
  });
}

export async function startFakeKuma(
  tls?: { key: string; cert: string },
  at = { hostname: "127.0.0.1", port: 0 },
) {
  const state = {
    version: "1.23.17",
    signInReply: undefined as object | undefined,
    twoFactor: false,
    /** Changes with the password. */
    passwordHash: "first",
    signIns: 0,
    /** Leaves out one monitor's uptime, so Kuma never finishes sending. */
    isSlow: false,
    monitors: createMonitors(),
    maintenances: structuredClone(MAINTENANCES) as (Record<string, unknown> & {
      id: number;
    })[],
    /** What each maintenance is for: its monitors and pages. */
    maintenanceFor: {} as Record<string, unknown>,
    incidents: [
      { ...PAGE.incident, slug: KUMA_SLUG, pin: true, active: true },
    ] as Record<string, unknown>[],
    /** The names of the changes that were asked for. */
    changes: [] as string[],
    /** Answers the next change with this. */
    refusal: undefined as string | undefined,
    /** Always refuses this one. */
    refuses: undefined as string | undefined,
    certificates: [
      [1, certificate(true, 12, { O: "Let's Encrypt", CN: "E6" })],
      [2, certificate(false, -46, { CN: "atlas.example.com" })],
      [3, "not json"],
    ] as [number, string][],
  };

  /** Up to 2.0 there's one incident on a page, and no past ones. */
  const isOld = () => /^(1\.|2\.0\.)/.test(state.version);

  const http = tls ? createHttpsServer(tls) : createHttpServer();
  http.on("request", (request, response) => {
    const { pathname } = new URL(request.url ?? "", "http://kuma");
    const reply = (body: unknown, status = 200) => {
      response.writeHead(status, { "content-type": "application/json" });
      response.end(JSON.stringify(body));
    };
    if (pathname === "/manifest.json") return reply({ name: "Uptime Kuma" });
    if (pathname === "/api/entry-page") {
      return reply({ type: "entryPage", entryPage: `/status/${KUMA_SLUG}` });
    }
    const [slug, file] = pathname.replace("/api/status-page/", "").split("/");
    if (slug === "heartbeat") {
      const isKnown = file === KUMA_SLUG;
      const { 1: caddy = [], 2: atlas = [], 3: bridge = [] } = BEATS;
      const hideReason = (beats: typeof caddy) =>
        beats.map((each) => ({ ...each, msg: "" }));
      return reply({
        heartbeatList: isKnown
          ? {
              1: hideReason(caddy),
              2: hideReason(atlas),
              3: hideReason(bridge),
            }
          : {},
        uptimeList: isKnown ? { "1_24": 0.9987, "2_24": 0.5, "3_24": 1 } : {},
      });
    }
    if (file === "manifest.json") {
      return slug === KUMA_SLUG
        ? reply({ name: PAGE.config.title })
        : reply({ status: "fail", msg: "Not Found" }, 404);
    }
    // For any other page, the real one never answers either.
    if (slug !== KUMA_SLUG) return;
    const shown = state.incidents.filter(
      (each) => each.slug === slug && each.pin && each.active,
    );
    const { incident: _incident, ...page } = PAGE;
    reply(
      isOld()
        ? { ...page, incident: shown[0] ?? null }
        : { ...page, incidents: shown },
    );
  });

  const io = new Server(http);
  io.on("connection", (socket) => {
    socket.emit("info", { serverTimezone: "UTC" });
    const token = () => {
      const claims = { username: KUMA_USERNAME, h: state.passwordHash };
      const text = Buffer.from(JSON.stringify(claims)).toString("base64url");
      return `e30.${text}.${KUMA_TOKEN}`;
    };
    socket.on("loginByToken", (sent, acknowledge) => {
      if (sent !== token()) {
        return acknowledge({ ok: false, msg: "Invalid token." });
      }
      sendEverything(() => acknowledge({ ok: true }));
    });
    socket.on("login", ({ username, password, token: code }, acknowledge) => {
      state.signIns += 1;
      if (state.signInReply) return acknowledge(state.signInReply);
      if (username !== KUMA_USERNAME || password !== KUMA_PASSWORD) {
        return acknowledge({
          ok: false,
          msg: "Incorrect username or password.",
        });
      }
      if (state.twoFactor && !code) return acknowledge({ tokenRequired: true });
      if (state.twoFactor && code !== KUMA_CODE) {
        return acknowledge({ ok: false, msg: "Invalid Token!" });
      }
      sendEverything(() => acknowledge({ ok: true, token: token() }));
    });
    function sendEverything(acknowledge: () => void) {
      socket.emit("monitorList", state.monitors);
      socket.emit("info", { version: state.version });
      socket.emit(
        "maintenanceList",
        Object.fromEntries(state.maintenances.map((each) => [each.id, each])),
      );
      socket.emit("notificationList", NOTIFICATIONS);
      socket.emit("statusPageList", PAGES);
      answerChanges(socket, state, isOld);
      acknowledge();
      for (const id of Object.keys(state.monitors)) {
        // In two batches: the newest beats, then the older ones.
        const beats = BEATS[id] ?? [];
        socket.emit("heartbeatList", id, beats.slice(-1), true);
        if (beats.length > 1) {
          socket.emit("heartbeatList", id, beats.slice(0, -1), false);
        }
        if (!state.isSlow || id !== "4") {
          socket.emit("uptime", Number(id), 24, UPTIME[id]);
        }
        socket.emit("uptime", Number(id), 720, 0.1);
        const [, stored] =
          state.certificates.find(([monitor]) => String(monitor) === id) ?? [];
        if (stored) socket.emit("certInfo", Number(id), stored);
      }
    }
  });

  await new Promise<void>((resolve) => {
    http.listen(at.port, at.hostname, () => resolve());
  });
  const { port } = http.address() as AddressInfo;
  return {
    address: `${tls ? "https" : "http"}://${at.hostname}:${port}`,
    state,
    openSockets: () => io.engine.clientsCount,
    stop: () => io.close(),
  };
}
