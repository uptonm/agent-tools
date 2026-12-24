import { afterAll, beforeAll, beforeEach, expect, test } from "bun:test";
import {
  build,
  createCloudflareClient,
  findPlace,
  type Keys,
  nameOf,
  newTag,
  pickHostname,
  remove,
  type Setup,
} from "@agent-tools/cloudflare/home-box";
import { rerouteCloudflare } from "./fake-cloudflare-api";
import {
  ACCOUNT,
  type FakeRecord,
  idOf,
  OTHER_ACCOUNT,
} from "./fake-cloudflare-data";
import { startFakeCloudflareApi } from "./fake-cloudflare-server";

/** What the home box's setup makes and deletes on Cloudflare. tests/home-box-setup.test.ts goes the whole way. */

const fake = startFakeCloudflareApi();
let undo: () => void;
beforeAll(() => {
  undo = rerouteCloudflare(fake.url);
});
afterAll(async () => {
  undo();
  await fake.stop();
});

const SCOPES = [
  "zone.read",
  "dns.write",
  "argotunnel.write",
  "access-app.write",
  "access-policy.write",
  "access-service-token.write",
];
const HOST = "home-connection.example.com";

let client: ReturnType<typeof createCloudflareClient>;
let before: ReturnType<typeof everything>;
/** Everything on Cloudflare that the setup could touch. */
const everything = () => {
  const { records, tunnels, applications, policies, serviceTokens } =
    fake.state;
  return structuredClone({
    ...{ records, tunnels, applications, policies, serviceTokens },
  });
};
beforeEach(() => {
  fake.reset();
  client = createCloudflareClient(fake.createToken(SCOPES));
  before = everything();
});

/** Runs the setup as the hosted app does, and returns what was noted, also when it fails. */
async function setUp({
  hostname = HOST,
  tag = newTag(),
  afterStep = () => {},
} = {}) {
  const place = await findPlace(client, hostname);
  let setup: Setup = { ...place, tag, ids: {} };
  let keys: Partial<Keys> = {};
  let error: unknown;
  await build(client, setup, async (learned) => {
    setup = { ...setup, ids: { ...setup.ids, ...learned.ids } };
    keys = { ...keys, ...learned.keys };
    afterStep();
  }).catch((reason) => {
    error = reason;
  });
  return { setup, keys, error };
}

const refusalOf = (running: Promise<unknown>): Promise<string> =>
  running.then(
    () => "It wasn't refused.",
    (error) => `${error.code}: ${error.message}`,
  );

const recordsOf = (zone = "example.com") =>
  fake.state.records[idOf(zone)] ?? [];
const addRecord = (name: string, content: string, type = "CNAME") => {
  const [first] = recordsOf();
  if (!first) throw new Error("No records.");
  const record: FakeRecord = {
    ...first,
    id: idOf(name),
    comment: null,
    ...{ name, content, type },
  };
  recordsOf().push(record);
  return record;
};

test("the lock comes before the address, and everything carries one name", async () => {
  const { setup, keys, error } = await setUp();
  expect(error).toBeUndefined();
  const name = nameOf(setup.tag);
  const account = `/client/v4/accounts/${ACCOUNT.id}`;
  const { token, application, tunnel, record } = setup.ids;
  if (!token || !application || !tunnel || !record) throw new Error("No ID.");
  expect(fake.state.changes).toEqual([
    {
      method: "POST",
      path: `${account}/access/service_tokens`,
      body: { name, duration: "8760h" },
    },
    {
      method: "POST",
      path: `${account}/access/apps`,
      body: {
        ...{ name, type: "self_hosted", domain: HOST },
        app_launcher_visible: false,
        policies: [
          {
            ...{ name, decision: "non_identity" },
            include: [{ service_token: { token_id: token } }],
          },
        ],
      },
    },
    {
      method: "POST",
      path: `${account}/cfd_tunnel`,
      body: { name, config_src: "cloudflare" },
    },
    {
      method: "PUT",
      path: `${account}/cfd_tunnel/${tunnel}/configurations`,
      body: {
        config: {
          ingress: [
            { hostname: HOST, service: "http://127.0.0.1:8765" },
            { service: "http_status:404" },
          ],
        },
      },
    },
    {
      method: "POST",
      path: `/client/v4/zones/${idOf("example.com")}/dns_records`,
      body: {
        ...{ type: "CNAME", name: HOST, comment: name },
        content: `${tunnel}.cfargotunnel.com`,
        ...{ proxied: true, ttl: 1 },
      },
    },
  ]);
  expect(fake.state.everOpen).toEqual([]);
  expect(keys.accessExpiresOn).toBe("2027-12-24");
  expect(fake.setup.secrets()).toEqual([
    keys.accessSecret ?? "",
    keys.tunnelToken ?? "",
  ]);

  await remove(client, setup);
  expect(everything()).toEqual(before);
  expect(fake.state.everOpen).toEqual([]);
  // A second time finds nothing, and that's fine.
  await remove(client, setup);
  expect(everything()).toEqual(before);
});

test("wherever it stops, what it made can be deleted, and nothing else is", async () => {
  for (const kind of ["refused", "lost"] as const) {
    for (let change = 1; change <= 5; change++) {
      fake.state.changes.length = 0;
      fake.state.fault = { change, kind };
      const { setup, error } = await setUp();
      expect({ kind, change, error: String(error) }).toEqual({
        ...{ kind, change },
        error: expect.stringContaining(
          kind === "refused" ? "Cloudflare refused this" : "returned 502",
        ),
      });
      fake.state.fault = undefined;
      // When the answer was lost, or the app died before it could note an ID, only the name is left.
      await remove(client, setup);
      expect({ kind, change, now: everything() }).toEqual({
        ...{ kind, change },
        now: before,
      });
    }
  }
  // Or it dies with none of its IDs noted.
  const { setup } = await setUp();
  await remove(client, { ...setup, ids: {} });
  expect(everything()).toEqual(before);
  expect(fake.state.everOpen).toEqual([]);
});

test("what Cloudflare finishes late is found the next time", async () => {
  // Making the route late finds no tunnel any more, so that one leaves nothing.
  for (const change of [1, 2, 3, 5]) {
    fake.state.changes.length = 0;
    fake.state.fault = { change, kind: "late" };
    const { setup, error } = await setUp();
    fake.state.fault = undefined;
    expect(error).toMatchObject({ code: "upstream" });
    await remove(client, setup);
    expect(everything()).toEqual(before);
    fake.state.finishLate();
    expect(everything()).not.toEqual(before);
    await remove(client, setup);
    expect({ change, now: everything() }).toEqual({ change, now: before });
  }
  expect(fake.state.everOpen).toEqual([]);
});

test("a tunnel that has no routes yet can be deleted, whatever Cloudflare says about them", async () => {
  for (const refusesEmptyRoutes of [false, true]) {
    fake.state.refusesEmptyRoutes = refusesEmptyRoutes;
    fake.state.changes.length = 0;
    fake.state.fault = { change: 4, kind: "refused" };
    const { setup } = await setUp();
    fake.state.fault = undefined;
    expect(setup.ids.tunnel).toBeString();
    await remove(client, setup);
    expect(everything()).toEqual(before);
  }
});

test("an address that somebody takes during the setup stays theirs, without our lock", async () => {
  let isTaken = false;
  const { setup, error } = await setUp({
    afterStep() {
      if (!isTaken) addRecord(HOST, "192.0.2.77", "A");
      isTaken = true;
    },
  });
  expect(error).toMatchObject({ code: "invalid_input" });
  const theirs = recordsOf().find(({ name }) => name === HOST);
  await remove(client, setup);
  expect(recordsOf().splice(-1)).toEqual([theirs as FakeRecord]);
  expect(everything()).toEqual(before);
});

test("what was deleted by hand is gone, and the address can be used for something else", async () => {
  const { setup } = await setUp();
  const { ids } = setup;
  const drop = (items: { id: string }[], id: string | undefined) =>
    items.splice(
      items.findIndex((each) => each.id === id),
      1,
    );
  drop(recordsOf(), ids.record);
  drop(fake.state.applications, ids.application);
  addRecord(HOST, "192.0.2.77", "A");
  const theirs = recordsOf().at(-1);
  await remove(client, setup);
  expect(recordsOf().splice(-1)).toEqual([theirs as FakeRecord]);
  expect(everything()).toEqual(before);
});

test("one time limit covers every request, and running into it changes nothing", async () => {
  const token = fake.createToken(SCOPES);
  const late = createCloudflareClient(token, {
    signal: AbortSignal.timeout(0),
  });
  await Bun.sleep(5);
  expect(await refusalOf(findPlace(late, HOST))).toStartWith(
    "upstream: api.cloudflare.com did not answer.",
  );
  const place = await findPlace(client, HOST);
  const setup = { ...place, tag: newTag(), ids: {} };
  expect(await refusalOf(build(late, setup, async () => {}))).toStartWith(
    "upstream: api.cloudflare.com did not answer.",
  );
  expect(fake.state.changes).toEqual([]);
});

test("a removal that fails halfway never leaves the address without its lock", async () => {
  for (let change = 1; change <= 5; change++) {
    const { setup } = await setUp();
    fake.state.changes.length = 0;
    fake.state.fault = { change, kind: "refused" };
    // The tunnel's own deletion is tried again, so one refusal there isn't the end.
    const isRetried = change === 3;
    expect(await refusalOf(remove(client, setup))).toStartWith(
      isRetried ? "It wasn't refused." : "invalid_input",
    );
    fake.state.fault = undefined;
    await remove(client, setup);
    expect(everything()).toEqual(before);
  }
  expect(fake.state.everOpen).toEqual([]);
}, 20_000);

test("a tunnel that's still open is closed first", async () => {
  const { setup, keys } = await setUp();
  expect(fake.setup.connect(keys.tunnelToken ?? "")).toBeDefined();
  await remove(client, setup);
  expect(everything()).toEqual(before);
});

test("nothing is deleted once somebody has built on it", async () => {
  const change = (built: Awaited<ReturnType<typeof setUp>>) => {
    const { ids } = built.setup;
    return {
      record: recordsOf().find(({ id }) => id === ids.record),
      application: fake.state.applications.find(
        ({ id }) => id === ids.application,
      ),
      routes: fake.state.routes.get(ids.tunnel ?? ""),
      target: `${ids.tunnel}.cfargotunnel.com`,
      token: ids.token,
    };
  };
  const wiki = () => {
    const found = fake.state.applications.find(({ name }) => name === "Wiki");
    if (!found) throw new Error("No wiki.");
    return found;
  };
  type Made = ReturnType<typeof change>;
  const cases: [what: (made: Made) => void, why: string][] = [
    [
      ({ token }) =>
        wiki().policies.push({
          ...{ id: "robots", name: "Robots", decision: "non_identity" },
          include: [{ service_token: { token_id: token } }],
        }),
      "the application Wiki uses its service token too.",
    ],
    [
      ({ routes }) =>
        Object.assign(routes?.[0] ?? {}, { service: "http://127.0.0.1:8123" }),
      "the setup's tunnel leads to something else too.",
    ],
    [
      ({ routes }) =>
        routes?.unshift({
          ...{ hostname: HOST, path: "/blog" },
          service: "http://127.0.0.1:8765",
        }),
      "the setup's tunnel leads to something else too.",
    ],
    [
      ({ application }) =>
        Object.assign(application ?? {}, {
          destinations: [
            { type: "public", uri: HOST },
            { type: "private", cidr: "192.0.2.0/24", port_range: "22" },
          ],
        }),
      "the setup's application locks a private address too.",
    ],
    [
      ({ target }) => addRecord("blog.example.com", target),
      "blog.example.com leads to the setup's tunnel too.",
    ],
    [
      ({ routes }) =>
        routes?.unshift({ hostname: "blog.example.com", service: "http://b" }),
      "the setup's tunnel has a route for blog.example.com.",
    ],
    [
      ({ application }) =>
        Object.assign(application ?? {}, {
          destinations: [{ type: "public", uri: "blog.example.com" }],
        }),
      "the setup's application locks blog.example.com too.",
    ],
    [
      ({ record }) =>
        Object.assign(record ?? {}, { content: "shop.example.net" }),
      `the DNS record for ${HOST} was changed.`,
    ],
    [
      ({ application }) =>
        application?.policies.push({
          ...{ id: "guests", name: "Guests", decision: "allow" },
        }),
      "the setup's application has another policy.",
    ],
    [
      ({ routes }) =>
        routes?.splice(-1, 1, { service: "http://127.0.0.1:8080" }),
      "the setup's tunnel has a route for every other address.",
    ],
    [
      ({ record }) => {
        recordsOf().splice(recordsOf().indexOf(record as FakeRecord), 1);
        addRecord(HOST, "192.0.2.77", "A");
      },
      `the DNS record for ${HOST} was changed.`,
    ],
  ];
  for (const [what, why] of cases) {
    fake.reset();
    client = createCloudflareClient(fake.createToken(SCOPES));
    const built = await setUp();
    what(change(built));
    const now = everything();
    fake.state.changes.length = 0;
    expect(await refusalOf(remove(client, built.setup))).toStartWith(
      `invalid_input: Nothing was deleted, because ${why}`,
    );
    expect(everything()).toEqual(now);
    expect(fake.state.changes).toEqual([]);
  }
});

test("a sign-in that can't see the old things doesn't take them for gone", async () => {
  const { setup } = await setUp();
  const elsewhere = { ...setup, accountId: OTHER_ACCOUNT.id };
  expect(await refusalOf(remove(client, elsewhere))).toStartWith(
    "unauthorized:",
  );
  client = createCloudflareClient(fake.createToken(["zone.read", "dns.write"]));
  expect(await refusalOf(remove(client, setup))).toStartWith("unauthorized:");
  expect(recordsOf().some(({ name }) => name === HOST)).toBe(true);
});

test("what an older version made is found by its old name", async () => {
  const { setup } = await setUp({ tag: "0123456789abcdef" });
  expect(JSON.stringify(everything())).toContain(
    '"agent-tools-home-box-0123456789abcdef"',
  );
  // It died before it could note an ID.
  await remove(client, { ...setup, ids: {} });
  expect(everything()).toEqual(before);
});

test("the usual address is in the app's own domain, or in the only one", async () => {
  const pick = (near?: string) => pickHostname(client, near);
  expect(await pick("tools.example.org")).toBe("home-connection.example.org");
  expect(await pick("example.com")).toBe(HOST);
  // Not a zone that this sign-in reaches, and there are two others.
  for (const near of [
    "tools.elsewhere.com",
    "app.vercel.app",
    "notexample.com",
    undefined,
  ]) {
    const refusal = await refusalOf(pick(near));
    expect(refusal).toContain("more than one domain on Cloudflare");
    expect(refusal).toContain("example.com, example.org");
  }
  fake.state.zones.length = 1;
  expect(await pick("tools.example.org")).toBe(HOST);
  expect(await pick("app.vercel.app")).toBe(HOST);
  fake.state.zones.length = 0;
  expect(await refusalOf(pick("tools.example.com"))).toContain(
    "reaches no domain",
  );
  expect(fake.state.changes).toEqual([]);
});

test("an address that's taken, or that can't work, is refused before anything is made", async () => {
  addRecord("home-box-a.example.com", "192.0.2.1", "A");
  addRecord("home-box-t.example.com", '"text"', "TXT");
  addRecord("home-box-n.example.com", "ns1.example.net", "NS");
  const [wiki] = fake.state.applications;
  if (!wiki) throw new Error("No application.");
  const locked = { domain: "home-box-w.example.com/admin", id: "app-w" };
  fake.state.applications.push({ ...wiki, ...locked, destinations: [] });
  // A tunnel that somebody made by hand, without a DNS record so far.
  const route = { hostname: "Home-Box-R.example.com", service: "http://nas" };
  const [garage] = fake.state.tunnels;
  fake.state.routes.set(garage?.id ?? "", [route]);
  for (const [hostname, why] of [
    ["home-box-a.example.com", "already leads somewhere"],
    ["home-box-t.example.com", "already leads somewhere"],
    ["home-box-n.example.com", "already leads somewhere"],
    // The hosted app's own address.
    ["tools.example.com", "already leads somewhere"],
    // Everything in this zone leads somewhere, through a wildcard.
    ["home-box.example.org", "already leads somewhere"],
    ["home-box-w.example.com", "already an Access application"],
    ["wiki.example.com", "already an Access application"],
    ["home-box-r.example.com", "The tunnel garage already has a route"],
    ["home-box.example.net", "isn't directly under a zone"],
    ["a.home-box.example.com", "isn't directly under a zone"],
    ["example.com", "isn't directly under a zone"],
  ] as const) {
    const refusal = await refusalOf(findPlace(client, hostname));
    expect({ hostname, refusal }).toEqual({
      hostname,
      refusal: expect.stringContaining(why),
    });
  }

  const [zone, other] = fake.state.zones;
  if (!zone || !other) throw new Error("No zones.");
  zone.status = "pending";
  expect(await refusalOf(findPlace(client, HOST))).toContain("isn't active");
  // The same zone in two accounts: it doesn't pick one.
  Object.assign(other, { name: "example.com", account: OTHER_ACCOUNT });
  expect(await refusalOf(findPlace(client, HOST))).toContain(
    "More than one zone is called example.com",
  );
  expect(fake.state.changes).toEqual([]);
});
