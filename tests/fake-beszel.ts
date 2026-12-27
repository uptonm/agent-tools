import { HIDE_ME } from "./hide-me";

/**
 * Stands in for a Beszel 0.18 hub, on a real port. Records and errors follow
 * the hub's source at v0.18.7, and PocketBase's for sign-in.
 */
export const BESZEL_EMAIL = "agent@example.com";
export const BESZEL_PASSWORD = "fake-beszel-password";
/** What the hub mails to somebody with two-factor sign-in. */
export const BESZEL_CODE = "482913";
/** The end of every token. */
export const BESZEL_TOKEN = "fake-beszel-token";
const USER_ID = "user1";
/** These take any change and stay as they are, for the test that makes each change twice. */
export const STEADY = {
  system: "sys4",
  alert: "alert2",
  quietHours: "quiet1",
  newSystem: "spare",
};
export const BESZEL_LOG = "a customer signed in";

type Row = Record<string, unknown> & { id: string };

const MINUTE = 60_000;
const pocketBaseDate = (time: number) =>
  new Date(time).toISOString().replace("T", " ");

const system = (id: string, name: string, status: string, info: unknown) => ({
  id,
  name,
  status,
  host: "192.0.2.10",
  port: "45876",
  info,
  updated: "2026-07-17 09:59:30.123Z",
});

const container = (id: string, name: string, health: number) => ({
  id,
  name,
  system: "sys1",
  status: "running (2 days)",
  health,
  cpu: 0.3,
  memory: 45.2,
  net: 1234,
  image: `${name}:2`,
  ports: "80/tcp",
  updated: 1784282370123,
});

function createRecords(): Record<string, Row[]> {
  const now = Date.now();
  const sample = (minutesAgo: number, stats: unknown) => ({
    id: `sample${minutesAgo}`,
    system: "sys1",
    type: "1m",
    created: pocketBaseDate(now - minutesAgo * MINUTE),
    stats,
  });
  const load = (cpu: number) => ({
    cpu,
    m: 15.6,
    mu: 6.1,
    mp: 38.2,
    d: 458.4,
    du: 283.1,
    dp: 61.7,
    b: [123400, 567800],
    la: [0.5, 0.7, 0.9],
    t: { k10temp: 52 },
    efs: { sdb1: { d: 931.5, du: 500.2 } },
  });
  return {
    systems: [
      system("sys1", "boris", "up", {
        cpu: 12.4,
        mp: 38.2,
        dp: 61.7,
        v: "0.18.7",
        u: 123456,
        la: [0.5, 0.7, 0.9],
      }),
      system("sys2", "atlas", "down", { cpu: 0.5, mp: 10.1, dp: 20.2 }),
      // Its agent has never reported.
      system("sys3", "new-box", "pending", null),
      system("sys4", "twin", "paused", {}),
      system("sys5", "Twin", "paused", {}),
    ],
    system_stats: [
      sample(1, load(12)),
      sample(2, load(11)),
      sample(3, load(10)),
      sample(300, load(99)),
    ],
    container_stats: [
      sample(1, [
        { n: "caddy", c: 0.3, m: 45.2, b: [1200, 3400] },
        // What agents sent before 0.18.3.
        { n: "legacy", c: 1.1, m: 120.5, ns: 0.5, nr: 0.25 },
      ]),
      sample(2, [{ n: "legacy", c: 0.9, m: 118, b: [800, 1600] }]),
    ],
    containers: [container("c1", "caddy", 2), container("c2", "legacy", 0)],
    smart_devices: [
      {
        id: "disk1",
        system: "sys1",
        name: "sda",
        model: "WD Red",
        state: "PASSED",
        capacity: 4000787030016,
        temp: 34,
        hours: 41000,
        cycles: 120,
        attributes: [
          { id: 5, n: "Reallocated_Sector_Ct", v: 200, w: 200, t: 140, rv: 0 },
          { id: 6 },
        ],
        updated: "2026-07-17 09:30:00.000Z",
      },
    ],
    alerts: [
      {
        id: "alert1",
        name: "CPU",
        system: "sys1",
        value: 80,
        min: 10,
        triggered: true,
        updated: "2026-07-17 08:00:00.000Z",
      },
      {
        id: "alert2",
        name: "Status",
        system: "sys2",
        value: 0,
        min: 0,
        triggered: false,
        updated: "2026-07-10 08:00:00.000Z",
      },
    ],
    alerts_history: [
      {
        id: "past1",
        name: "CPU",
        system: "sys1",
        value: 91.5,
        created: "2026-07-17 08:00:00.000Z",
        resolved: "",
      },
      {
        id: "past2",
        name: "Status",
        system: "sys2",
        value: 0,
        created: "2026-07-10 08:00:00.000Z",
        resolved: "2026-07-10 08:05:00.000Z",
      },
    ],
    quiet_hours: [
      {
        id: "quiet1",
        user: USER_ID,
        system: "",
        type: "daily",
        start: "2026-01-01 03:00:00.000Z",
        end: "2026-01-01 11:00:00.000Z",
      },
    ],
  };
}

/** Understands the filters the connector sends: `a="x" && b=true && c>="y"`. */
function matches(row: Row, filter: string): boolean {
  return filter
    .split(" && ")
    .filter(Boolean)
    .every((clause) => {
      const [, field, operator, value] =
        clause.match(/^(\w+)(>=|=)(.+)$/) ?? [];
      if (!field || !value) throw new Error(`Unknown filter: ${clause}`);
      const wanted = JSON.parse(value);
      const actual = row[field];
      return operator === "=" ? actual === wanted : String(actual) >= wanted;
    });
}

function sorted(rows: Row[], sort: string): Row[] {
  const field = sort.replace("-", "");
  const direction = sort.startsWith("-") ? -1 : 1;
  return rows.toSorted(
    (a, b) => direction * String(a[field]).localeCompare(String(b[field])),
  );
}

const COLLECTION_RULES: Record<string, string[]> = {
  systems: ["name", "host", "port", "users"],
  quiet_hours: ["user", "type", "start", "end"],
};

export function startFakeBeszel(
  at = { hostname: "127.0.0.1", port: 0 },
  history: Readonly<
    Record<
      string,
      readonly (readonly [memory: number, cpu: number, disk: number])[]
    >
  > = {},
) {
  const records = createRecords();
  for (const [name, readings] of Object.entries(history)) {
    const id = `sample-system-${name}`;
    records.systems?.push(system(id, name, "up", null));
    for (const [index, [mp, cpu, dp]] of readings.entries()) {
      records.system_stats?.push({
        id: `${id}-${index}`,
        system: id,
        type: "1m",
        created: pocketBaseDate(
          Date.now() - (1 + (readings.length - 1 - index) * 5) * MINUTE,
        ),
        stats: { mp, cpu, dp },
      });
    }
  }
  const tokens = new Set<string>();
  const state = {
    passwordSignIn: true,
    twoFactor: false,
    signIns: 0,
    renewals: 0,
    readOnly: false,
    /** A week, as a hub has it. */
    tokenSeconds: 7 * 24 * 3600,
  };

  const grant = () => {
    const exp = Math.floor(Date.now() / 1000) + state.tokenSeconds;
    const claims = { id: USER_ID, type: "auth", exp };
    const text = Buffer.from(JSON.stringify(claims)).toString("base64url");
    const token = `e30.${text}.${crypto.randomUUID()}-${BESZEL_TOKEN}`;
    tokens.add(token);
    return Response.json({ token, record: { id: USER_ID } });
  };
  const isSignedIn = (request: Request) =>
    tokens.has(request.headers.get("authorization") ?? "");

  const refuse = (status: number, message: string) =>
    Response.json({ status, message, data: {} }, { status });

  let lastId = 0;
  const isSteady = (id: unknown) =>
    Object.values(STEADY).some((steady) => steady === id);

  /** Like `UpsertUserAlerts` and `DeleteUserAlerts` in the hub: it skips what it can't do, and says it worked. */
  async function changeAlerts(request: Request, isDeletion: boolean) {
    if (!isSignedIn(request)) return refuse(401, "Missing token.");
    const { name, value, min, systems, overwrite } = await request.json();
    if (!name || !systems?.length) return refuse(400, "Bad data.");
    const alerts = records.alerts ?? [];
    for (const system of systems) {
      if (system === STEADY.system) continue;
      const found = alerts.find(
        (alert) => alert.system === system && alert.name === name,
      );
      if (isDeletion) {
        if (found && !isSteady(found.id))
          alerts.splice(alerts.indexOf(found), 1);
      } else if (!found) {
        const id = `new${++lastId}`;
        alerts.push({ id, name, system, value, min, triggered: false });
      } else if (overwrite) {
        Object.assign(found, { value, min });
      }
    }
    return Response.json({ success: true });
  }

  /** PocketBase says 404 when a rule forbids it. */
  async function changeRecord(
    request: Request,
    { collection, id }: { collection: string; id: string },
  ) {
    const all = records[collection] ?? [];
    const row = all.find((each) => each.id === id);
    const isAllowed = isSignedIn(request) && collection in COLLECTION_RULES;
    if (!row || !isAllowed || state.readOnly) {
      return refuse(404, "The requested resource wasn't found.");
    }
    if (request.method === "DELETE") {
      if (!isSteady(id)) all.splice(all.indexOf(row), 1);
      return new Response(null, { status: 204 });
    }
    const changed = { ...row, ...(await request.json()) };
    if (!isSteady(id)) Object.assign(row, changed);
    return Response.json(changed);
  }

  async function addRecord(request: Request, collection: string) {
    const needed = COLLECTION_RULES[collection];
    const body = await request.json();
    if (!needed || !isSignedIn(request) || state.readOnly) {
      return refuse(400, "Failed to create record.");
    }
    const missing = needed.filter((field) => !body[field]?.length);
    if (missing.length > 0) {
      const data = Object.fromEntries(
        missing.map((field) => [field, { message: "Cannot be blank." }]),
      );
      const message = "Failed to create record.";
      return Response.json({ status: 400, message, data }, { status: 400 });
    }
    const row = { id: `new${++lastId}`, ...body };
    if (collection === "systems")
      Object.assign(row, { status: "pending", info: {} });
    if (!isSteady(body.name)) records[collection]?.push(row);
    return Response.json(row);
  }

  const server = Bun.serve({
    ...at,
    routes: {
      "/": () =>
        new Response("<html><head><title>Beszel</title></head></html>", {
          headers: { "content-type": "text/html" },
        }),
      "/api/collections/users/auth-with-password": {
        async POST(request) {
          state.signIns += 1;
          if (!state.passwordSignIn) {
            return refuse(
              403,
              "The collection is not configured to allow password authentication.",
            );
          }
          const { identity, password } = await request.json();
          if (identity !== BESZEL_EMAIL || password !== BESZEL_PASSWORD) {
            return refuse(400, "Failed to authenticate.");
          }
          return state.twoFactor
            ? Response.json({ mfaId: "mfa1" }, { status: 401 })
            : grant();
        },
      },
      "/api/collections/users/request-otp": {
        async POST(request) {
          const { email } = await request.json();
          return Response.json({ otpId: email === BESZEL_EMAIL ? "otp1" : "" });
        },
      },
      "/api/collections/users/auth-with-otp": {
        async POST(request) {
          const { otpId, password, mfaId } = await request.json();
          const isRight =
            otpId === "otp1" && mfaId === "mfa1" && password === BESZEL_CODE;
          return isRight ? grant() : refuse(400, "Failed to authenticate.");
        },
      },
      "/api/collections/users/auth-refresh": {
        POST(request) {
          if (!isSignedIn(request)) {
            return refuse(
              401,
              "The request requires valid record authorization token.",
            );
          }
          state.renewals += 1;
          return grant();
        },
      },
      "/api/beszel/user-alerts": {
        POST: (request) => changeAlerts(request, false),
        DELETE: (request) => changeAlerts(request, true),
      },
      "/api/beszel/info": (request) =>
        isSignedIn(request)
          ? Response.json({ v: "0.21.2", cu: false, key: HIDE_ME })
          : refuse(401, "Missing token."),
      "/api/beszel/containers/logs": (request) => {
        const { searchParams } = new URL(request.url);
        const isKnown = records.containers?.some(
          ({ id, system }) =>
            id === searchParams.get("container") &&
            system === searchParams.get("system"),
        );
        if (!isKnown || !isSignedIn(request)) return refuse(404, "");
        const logs = `first line\n\u001b[32m${BESZEL_LOG}\u001b[0m\nlast line\n`;
        return Response.json({ logs });
      },
      "/api/collections/:collection/records/:id": (request) =>
        changeRecord(request, request.params),
      "/api/collections/:collection/records": (request) => {
        if (request.method === "POST") {
          return addRecord(request, request.params.collection);
        }
        const { searchParams } = new URL(request.url);
        const all = records[request.params.collection];
        if (!all) return refuse(404, "Missing collection context.");
        // Whoever isn't signed in may ask, and sees nothing.
        const collection = isSignedIn(request) ? all : [];

        const page = Number(searchParams.get("page"));
        const perPage = Number(searchParams.get("perPage"));
        const found = sorted(
          collection.filter((row) =>
            matches(row, searchParams.get("filter") ?? ""),
          ),
          searchParams.get("sort") ?? "id",
        );
        const items = found.slice((page - 1) * perPage, page * perPage);
        const isExpanded = searchParams.get("expand") === "system";
        return Response.json({
          page,
          perPage,
          totalItems: found.length,
          totalPages: Math.ceil(found.length / perPage),
          items: items.map((row) => ({
            ...row,
            ...(isExpanded && {
              expand: {
                system: records.systems?.find(({ id }) => id === row.system),
              },
            }),
          })),
        });
      },
    },
    fetch: () => refuse(404, "Not found."),
  });

  return {
    address: server.url.origin,
    records,
    state,
    /** Signs everyone out, as a new password does. */
    forgetTokens: () => tokens.clear(),
    stop: () => server.stop(true),
  };
}
