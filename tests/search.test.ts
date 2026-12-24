import { afterAll, beforeAll, expect, test } from "bun:test";
import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { homeBoxConnectors } from "@agent-tools/catalog/home-box";
import type { DeviceSearch, HomeBoxConnector } from "@agent-tools/internal";
import { addressesIn, neighboursOf } from "../apps/cli/serve/own-network";
import { createSearch, lookAt } from "../apps/cli/serve/search";
import { startFakeBeszel } from "./fake-beszel";
import { createCertificate } from "./fake-clerk";
import { startFakeHomeAssistant } from "./fake-home-assistant";
import { startFakeKuma } from "./fake-kuma";
import { startFakeProtect } from "./fake-protect";
import { startFakeUnifi } from "./fake-unifi";

// Everything here runs against fakes on this machine. No test looks at a real network.

const SECRET = "fake-secret-for-the-search";
/** Good enough for every connector to try to sign in. */
const saved = (address: string) => ({
  ...{ address, email: "me@example.com", username: "me" },
  ...{ password: SECRET, apiKey: SECRET, token: SECRET },
});
const statusAt = (connector: HomeBoxConnector, address: string) =>
  connector.status({
    userId: "user",
    keys: { read: async () => saved(address) },
  });

/** Something at an address that writes down all it's asked. */
function startStranger(answer: (path: string) => Response) {
  const seen: string[] = [];
  const server = Bun.serve({
    port: 0,
    hostname: "127.0.0.1",
    async fetch(request) {
      const { pathname } = new URL(request.url);
      const headers = JSON.stringify([...request.headers]);
      seen.push(`${request.method} ${pathname} ${headers}`);
      const body = await request.text();
      if (body) seen.push(body);
      return answer(pathname);
    },
  });
  const { origin: address } = server.url;
  return { address, seen, stop: () => server.stop(true) };
}

let folder: string;
let fakes: Record<string, { address: string; stop(): unknown }>;
const findable = homeBoxConnectors.filter(({ find }) => find);

beforeAll(async () => {
  folder = await mkdtemp(join(tmpdir(), "agent-tools-search-"));
  fakes = {
    assistant: startFakeHomeAssistant(),
    beszel: startFakeBeszel(),
    "uptime-kuma": await startFakeKuma(),
    unifi: startFakeUnifi(),
    protect: startFakeProtect(),
  };
});
afterAll(async () => {
  await Promise.all(Object.values(fakes).map((fake) => fake.stop()));
  await rm(folder, { recursive: true });
});

const addressOf = (service: string) => fakes[service]?.address ?? "";

/** Looks at whole addresses, in place of hosts. */
const at = ({ find }: HomeBoxConnector): DeviceSearch => {
  if (!find) throw new Error("It can't be found.");
  return { ...find, addressOn: (host) => host };
};

test("every service but Sonos can be found", () => {
  expect(findable.map(({ service }) => String(service)).toSorted()).toEqual(
    Object.keys(fakes).toSorted(),
  );
});

test.each(findable)(
  "a search tells $service from the others",
  async (connector) => {
    const all = Object.values(fakes).map(({ address }) => address);
    const search = createSearch(async () => [...all, "http://127.0.0.1:1"]);
    expect(await search(at(connector))).toEqual([
      { address: addressOf(connector.service), isTrusted: true },
    ]);
  },
);

test.each(findable)(
  "$service gets no key or password at another service's address",
  async (connector) => {
    const page = "<html><title>A router</title></html>";
    for (const answer of [
      () => new Response(page, { headers: { "content-type": "text/html" } }),
      () => new Response("Not Found", { status: 404 }),
      () => Response.redirect("/login"),
      () => Response.json({ name: "Printer" }),
      // Asks for a login everywhere, and says that it's something else.
      (path: string) =>
        path === "/api/system"
          ? Response.json({ name: "Printer" })
          : new Response("", { status: 401 }),
    ]) {
      const stranger = startStranger(answer);
      await expect(statusAt(connector, stranger.address)).rejects.toMatchObject(
        {
          code: "upstream",
          message: `What answers at the ${connector.label} address isn't ${connector.label}, or it's still starting. Nothing was sent. Check the address on the Connectors page.`,
        },
      );
      expect(stranger.seen.length).toBeGreaterThan(0);
      const seen = stranger.seen.join("\n");
      expect(seen).not.toContain(SECRET);
      expect(seen).not.toMatch(/POST|authorization|cookie|x-api-key/i);
      await stranger.stop();
    }
  },
);

test("a console that doesn't describe itself still gets the key, but isn't found", async () => {
  const [unifi] = findable.filter(({ service }) => service === "unifi");
  if (!unifi) throw new Error("No UniFi.");
  const stranger = startStranger((path) =>
    path === "/api/system"
      ? new Response("<html></html>")
      : new Response("", { status: 401 }),
  );
  await expect(statusAt(unifi, stranger.address)).rejects.toMatchObject({
    code: "unauthorized",
  });
  expect(stranger.seen.join("\n")).toContain(SECRET);
  const search = createSearch(async () => [stranger.address]);
  expect(await search(at(unifi))).toEqual([]);
  await stranger.stop();
});

test("a search only gets public pages, and follows no redirect", async () => {
  const other = startStranger(() => new Response(""));
  const stranger = startStranger(() => Response.redirect(other.address));
  for (const connector of findable) {
    const search = createSearch(async () => [stranger.address]);
    expect(await search(at(connector))).toEqual([]);
  }
  expect(other.seen).toEqual([]);
  // One page for each service, and two for each app on a console.
  expect(stranger.seen).toHaveLength(7);
  for (const request of stranger.seen) {
    expect(request).toStartWith("GET ");
    expect(request).not.toMatch(/authorization|cookie|x-api-key/i);
  }
  await Promise.all([other.stop(), stranger.stop()]);
});

test("a look at a typed address says what answers there", async () => {
  const unifi = findable.find(({ service }) => service === "unifi");
  if (!unifi) throw new Error("No UniFi.");
  const { key, cert } = createCertificate(folder);
  const tls = { key: Bun.file(key), cert: Bun.file(cert) };
  const console = startFakeUnifi({ tls });
  const other = startFakeBeszel();
  const look = (address: string) => lookAt(address, at(unifi));
  expect(await look(console.address)).toEqual({ is: "it", isTrusted: false });
  expect((await look(other.address)).is).toBe("something-else");
  await Promise.all([console.stop(), other.stop()]);
  expect((await look(console.address)).is).toBe("nothing");
});

test("a search says when nobody signed the certificate", async () => {
  const secure = startFakeHomeAssistant(createCertificate(folder));
  const [assistant] = findable;
  if (!assistant) throw new Error("No Home Assistant.");
  const search = createSearch(async () => [secure.address]);
  expect(await search(at(assistant))).toEqual([
    { address: secure.address, isTrusted: false },
  ]);
  await secure.stop();
});

const everywhere: DeviceSearch = {
  addressOn: (host) => `http://${host}`,
  isAt: async () => true,
};
const hosts = Array.from({ length: 254 }, (_, index) => `127.0.0.${index + 1}`);

test("a search stops after 10 results, and never asks more than 64 at once", async () => {
  let atOnce = 0;
  let most = 0;
  let asked = 0;
  const counting = (isIt: boolean): DeviceSearch => ({
    ...everywhere,
    async isAt() {
      asked += 1;
      most = Math.max(most, ++atOnce);
      await Bun.sleep(2);
      atOnce -= 1;
      return isIt;
    },
  });
  const search = createSearch(async () => hosts);
  expect(await search(counting(false))).toEqual([]);
  expect(asked).toBe(254);
  expect(most).toBe(64);
  asked = 0;
  expect(await search(counting(true))).toHaveLength(10);
  // Those that were already on their way, and not the rest.
  expect(asked).toBeLessThan(80);
});

test("a search gives up on silent addresses, and on time", async () => {
  /** Never answers. Ends only when it's told to. */
  const silent: DeviceSearch = {
    ...everywhere,
    isAt: ({ address }, signal) =>
      address.endsWith(".1")
        ? Promise.resolve(true)
        : new Promise((_, reject) =>
            signal.addEventListener("abort", () => reject(signal.reason)),
          ),
  };
  const limits = { atOnce: 64, addressMs: 20, searchMs: 1_000 };
  const quick = createSearch(async () => hosts, limits);
  expect(await quick(silent)).toHaveLength(1);

  // What it found until then still counts.
  const startedAt = performance.now();
  const late = { atOnce: 64, addressMs: 60_000, searchMs: 100 };
  const search = createSearch(async () => hosts, late);
  expect(await search(silent)).toHaveLength(1);
  expect(performance.now() - startedAt).toBeLessThan(1_000);
});

test("one search at a time, and the next one works after it ended or failed", async () => {
  let finish = () => {};
  let isBroken = false;
  const search = createSearch(async () => {
    if (isBroken) throw new Error("No network.");
    await new Promise<void>((resolve) => {
      finish = resolve;
    });
    return ["127.0.0.1"];
  });
  const first = search(everywhere);
  await expect(search(everywhere)).rejects.toMatchObject({
    code: "rate_limited",
  });
  finish();
  expect(await first).toHaveLength(1);

  isBroken = true;
  await expect(search(everywhere)).rejects.toThrow("No network.");
  isBroken = false;
  const next = search(everywhere);
  finish();
  expect(await next).toHaveLength(1);
});

test("a search only covers the box's own network at home", () => {
  const network = (address: string, prefix: number, name = "eth0") =>
    neighboursOf(address, {
      lo: [entry("127.0.0.1", 8)],
      [name]: [entry(address, prefix)],
    });
  const around = network("192.168.1.20", 24);
  expect(around).toHaveLength(254);
  expect(around?.[0]).toBe("192.168.1.1");
  expect(around?.at(-1)).toBe("192.168.1.254");
  // Never more than that, and never past a smaller network.
  expect(network("10.1.2.3", 8)).toHaveLength(254);
  expect(network("10.1.2.3", 8)?.[0]).toBe("10.1.2.1");
  expect(network("172.31.0.77", 28)).toHaveLength(14);
  expect(network("172.31.0.77", 28)?.[0]).toBe("172.31.0.65");
  expect(network("172.16.0.5", 24, "br0")).toHaveLength(254);

  for (const [address, prefix, name] of [
    ["127.0.0.1", 8, "lo"],
    ["169.254.3.4", 16, "eth0"],
    // Tailscale, and other networks of providers.
    ["100.64.0.9", 10, "eth0"],
    ["8.8.8.8", 24, "eth0"],
    ["172.32.0.1", 24, "eth0"],
    ["192.169.0.1", 24, "eth0"],
    ["10.8.0.2", 24, "wg0"],
    ["10.8.0.2", 24, "tun0"],
    ["172.17.0.1", 16, "docker0"],
    ["172.18.0.1", 16, "br-5f2a"],
    // Between two machines.
    ["10.8.0.2", 32, "eth0"],
    ["10.8.0.2", 31, "eth0"],
  ] as const) {
    expect(network(address, prefix, name)).toBeUndefined();
  }
  // An address that isn't this machine's.
  expect(neighboursOf("192.168.1.20", {})).toBeUndefined();
  expect(neighboursOf("fe80::1", {})).toBeUndefined();
});

function entry(address: string, prefix: number) {
  return {
    ...{ address, cidr: `${address}/${prefix}`, family: "IPv4" as const },
    ...{ netmask: "", mac: "", internal: false },
  };
}

test("the machine at home knows itself by its own addresses, and not by those of a VPN or a container", () => {
  const cable = { ...entry("192.168.1.20", 24), mac: "AA:BB:CC:00:00:01" };
  const wifi = { ...entry("192.168.1.21", 24), mac: "AA:BB:CC:00:00:02" };
  const noMac = "00:00:00:00:00:00";
  expect(
    addressesIn({
      lo: [{ ...entry("127.0.0.1", 8), internal: true, mac: noMac }],
      eth0: [cable, { ...cable, address: "192.168.1.9" }],
      wlan0: [wifi],
      docker0: [{ ...entry("172.17.0.1", 16), mac: "02:42:00:00:00:01" }],
      tailscale0: [{ ...entry("100.64.0.9", 10), mac: noMac }],
      eth1: [{ ...entry("192.168.2.1", 24), mac: noMac }],
    }),
  ).toEqual([
    cable.mac,
    "192.168.1.20",
    "192.168.1.9",
    wifi.mac,
    "192.168.1.21",
    "192.168.2.1",
  ]);
});
