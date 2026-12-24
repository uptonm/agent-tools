import { createServer as createHttpServer } from "node:http";
import { createServer as createHttpsServer } from "node:https";
import type { AddressInfo } from "node:net";
import { Server } from "socket.io";

/**
 * Stands in for Uptime Kuma 1.23, on a real port: its public status page, and
 * its socket through the real Socket.IO server. Shapes and order follow the
 * server's source at 1.23.17.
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

const MONITORS = {
  1: { id: 1, name: "caddy", type: "http", url: "https://caddy.example.com" },
  2: { id: 2, name: "atlas", type: "http", url: "https://atlas.example.com" },
  3: { id: 3, name: "bridge", type: "ping", url: null },
  // Not on the public page, and never checked.
  4: { id: 4, name: "private", type: "http", url: "https://p.example.com" },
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
    certificates: [
      [1, certificate(true, 12, { O: "Let's Encrypt", CN: "E6" })],
      [2, certificate(false, -46, { CN: "atlas.example.com" })],
      [3, "not json"],
    ] as [number, string][],
  };

  const http = tls ? createHttpsServer(tls) : createHttpServer();
  http.on("request", (request, response) => {
    const { pathname } = new URL(request.url ?? "", "http://kuma");
    const reply = (body: unknown, status = 200) => {
      response.writeHead(status, { "content-type": "application/json" });
      response.end(JSON.stringify(body));
    };
    if (pathname === "/manifest.json") return reply({ name: "Uptime Kuma" });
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
    if (slug === KUMA_SLUG) reply(PAGE);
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
      socket.emit("monitorList", MONITORS);
      socket.emit("info", { version: state.version });
      socket.emit(
        "maintenanceList",
        Object.fromEntries(MAINTENANCES.map((each) => [each.id, each])),
      );
      acknowledge();
      for (const id of Object.keys(MONITORS)) {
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
