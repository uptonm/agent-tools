import { afterAll, beforeEach, expect, test } from "bun:test";
import { ToolError } from "@agent-tools/internal";
import { unifi } from "@agent-tools/unifi";
import {
  aMinuteLater,
  listsOf,
  OWN_IP,
  OWN_MAC,
  startFakeUnifi,
  UNIFI_KEY,
} from "./fake-unifi";
import { HIDE_ME } from "./hide-me";
import { unifiCases } from "./unifi-cases";

// What the tools that change something refuse, and what they show first.

const fake = startFakeUnifi();
/** As the machine at home would know itself. */
let ownAddresses: string[] | undefined;
let ownHosts: string[] | undefined;
beforeEach(() => {
  fake.reset();
  ownAddresses = [OWN_MAC.toUpperCase(), "fe80::1"];
  ownHosts = ["tools.example.com"];
});
afterAll(() => fake.stop());

const refusalOf = async (name: string, input: object, confirm = true) => {
  const tool = unifi.tools.find((each) => each.name === `unifi_${name}`);
  if (!tool) throw new Error(`No tool ${name}.`);
  const hosts = ownHosts;
  try {
    await tool.run(
      { ...input, confirm },
      {
        userId: "user_owner",
        keys: {
          read: async () => ({ address: fake.address, apiKey: UNIFI_KEY }),
        },
        ...(ownAddresses && { ownAddresses }),
        ...(hosts && { ownHosts: async () => hosts }),
      },
    );
  } catch (error) {
    if (error instanceof ToolError) return error;
    throw error;
  }
  throw new Error(`${name} wasn't refused.`);
};

const messageOf = async (name: string, input: object) =>
  (await refusalOf(name, input)).message;
/** What somebody sees before they confirm it. */
const previewOf = async (name: string, input: object) =>
  (await refusalOf(name, input, false)).preview;

const SWITCH = { device: "Rack Switch" };
const NEEDED =
  ", which Agent Tools itself needs. If you mean to, do it in UniFi.";
const CANT_TELL = "can't tell which of the clients is the machine at home";

const POLICY = { fromZone: "Devices", toZone: "External", action: "block" };

/** Each would take the machine at home offline, or open it to others. */
const CUTTING: [name: string, input: object, why: string][] = [
  ["block_client", { client: "nas" }, "nas is the machine at home"],
  ["block_client", { client: OWN_IP }, "nas is the machine at home"],
  ["reconnect_client", { client: OWN_MAC }, "nas is the machine at home"],
  ["end_guest_access", { client: "nas" }, "nas is the machine at home"],
  [
    "set_fixed_ip",
    { client: "nas", ip: "10.0.20.8" },
    "nas is the machine at home",
  ],
  ["remove_fixed_ip", { client: "nas" }, "nas is the machine at home"],
  [
    "set_fixed_ip",
    { client: "phone", ip: OWN_IP },
    `${OWN_IP} is the machine at home`,
  ],
  [
    "power_cycle_port",
    { ...SWITCH, port: 2 },
    "Port 2 of Rack Switch leads to the machine at home",
  ],
  [
    "set_port_power",
    { ...SWITCH, port: 2, power: "off" },
    "Port 2 of Rack Switch leads to the machine at home",
  ],
  [
    "set_port_profile",
    { ...SWITCH, port: 2, profile: "Cameras" },
    "Port 2 of Rack Switch leads to the machine at home",
  ],
  // The next device up, and the port that the switch itself goes out through.
  [
    "set_port_profile",
    { ...SWITCH, port: 1, profile: "Cameras" },
    "Port 1 of Rack Switch leads to the machine at home",
  ],
  [
    "set_port_profile",
    { device: "Console", port: 1, profile: "Cameras" },
    "Port 1 of Console leads to the machine at home",
  ],
  [
    "create_port_forward",
    { name: "Files", port: "445", to: OWN_IP },
    `${OWN_IP} is the machine at home`,
  ],
  [
    "update_port_forward",
    { forward: "Print", to: OWN_IP },
    `${OWN_IP} is the machine at home`,
  ],
  [
    "update_port_forward",
    { forward: "Game server", state: "off" },
    `${OWN_IP} is the machine at home`,
  ],
  [
    "delete_port_forward",
    { forward: "Game server" },
    `${OWN_IP} is the machine at home`,
  ],
  [
    "create_firewall_policy",
    { ...POLICY, name: "All" },
    "The rule All is about the machine at home",
  ],
  [
    "create_firewall_policy",
    { ...POLICY, name: "Net", from: "IoT" },
    "The rule Net is about the machine at home",
  ],
  [
    "create_firewall_policy",
    { ...POLICY, name: "Subnet", from: "10.0.20.0/29" },
    "The rule Subnet is about the machine at home",
  ],
  // Names it, even though it would only let something in.
  [
    "create_firewall_policy",
    {
      ...{ name: "In", action: "allow", fromZone: "External" },
      ...{ toZone: "Devices", to: OWN_IP },
    },
    "The rule In is about the machine at home",
  ],
  [
    "switch_firewall_policy",
    { policy: "fp-all", state: "on" },
    "The rule No internet for devices is about the machine at home",
  ],
  // It allows what the machine needs, so without it that could stop.
  [
    "switch_firewall_policy",
    { policy: "fp-dns", state: "off" },
    "The rule Devices to DNS is about the machine at home",
  ],
  [
    "delete_firewall_policy",
    { policy: "fp-dns" },
    "The rule Devices to DNS is about the machine at home",
  ],
];

test.each(CUTTING)("%s %j is refused", async (name, input, why) => {
  expect(await messageOf(name, input)).toBe(why + NEEDED);
  // Also before anybody confirms it, so an owner isn't asked for it.
  expect((await refusalOf(name, input, false)).message).toBe(why + NEEDED);
  expect(fake.changes).toEqual([]);
});

test("on Wi-Fi, the machine at home needs its Wi-Fi network and what's behind the access point", async () => {
  ownAddresses = ["10.0.20.9"];
  const wifi = `The machine at home is on the Wi-Fi network Home${NEEDED}`;
  const home = { wlan: "Home" };
  expect(await messageOf("switch_wlan", { ...home, state: "off" })).toBe(wifi);
  expect(
    await messageOf("change_wlan_password", {
      ...home,
      password: "new-pass-1",
    }),
  ).toBe(wifi);
  expect(
    await messageOf("set_port_power", { ...SWITCH, port: 4, power: "off" }),
  ).toBe(`Port 4 of Rack Switch leads to the machine at home${NEEDED}`);
  expect(await previewOf("restart_device", { device: "Hall AP" })).toContain(
    "The machine at home is connected through it",
  );
  expect(fake.changes).toEqual([]);
});

test("what doesn't touch the machine at home isn't held up by it", async () => {
  const inputs: [name: string, input: object][] = [
    ["block_client", { client: "phone" }],
    ["set_port_power", { ...SWITCH, port: 4, power: "off" }],
    ["switch_wlan", { wlan: "Home", state: "off" }],
    ["switch_firewall_policy", { policy: "fp-tv", state: "on" }],
    // It only stops others from starting something with it.
    ["switch_firewall_policy", { policy: "fp-in", state: "on" }],
    ["create_firewall_policy", { ...POLICY, name: "One", from: "10.0.20.40" }],
    ["create_port_forward", { name: "Web", port: "443", to: "10.0.20.30" }],
  ];
  for (const [name, input] of inputs) {
    const { code, preview } = await refusalOf(name, input, false);
    expect([name, code]).toEqual([name, "confirmation_required"]);
    expect(preview).not.toContain("machine at home");
  }
  expect(await previewOf("restart_device", { device: "Hall AP" })).toBe(
    `Now: Hall AP (78:8a:20:00:00:01)
Would change: restarts, and everything connected through it is offline for some minutes`,
  );
});

test("when nobody can tell which client is the machine at home, the preview says so", async () => {
  const unsure: [name: string, input: object][] = [
    ["block_client", { client: "nas" }],
    ["reconnect_client", { client: "nas" }],
    ["set_port_profile", { ...SWITCH, port: 2, profile: "Cameras" }],
    ["switch_wlan", { wlan: "Home", state: "off" }],
    ["create_port_forward", { name: "Web", port: "443", to: "10.0.20.30" }],
    ["switch_firewall_policy", { policy: "fp-all", state: "on" }],
  ];
  for (const own of [undefined, ["172.17.0.2", "02:42:ac:11:00:02"]]) {
    ownAddresses = own;
    for (const [name, input] of unsure) {
      expect(await previewOf(name, input)).toContain(CANT_TELL);
    }
  }
});

test("no preview moves by itself, because an approval only counts for what the owner saw", async () => {
  const previews = async () => {
    const all: [name: string, preview: string | undefined][] = [];
    for (const { tool, input = {}, change } of unifiCases) {
      const name = tool.replace("unifi_", "");
      if (change) all.push([name, await previewOf(name, input)]);
    }
    return all;
  };
  const before = await previews();
  expect(before.length).toBeGreaterThan(25);
  fake.controls.lists = aMinuteLater();
  expect(await previews()).toEqual(before);

  // Nor when the client itself has left in the meantime.
  const phone = { client: "phone" };
  for (const [name, input] of [
    ["block_client", phone],
    ["set_fixed_ip", { ...phone, ip: "10.0.20.60" }],
    ["rename_client", { ...phone, name: "Ada's phone" }],
  ] as const) {
    fake.controls.lists = {};
    const here = await previewOf(name, input);
    fake.controls.lists = aMinuteLater({ phoneLeft: true });
    expect([name, await previewOf(name, input)]).toEqual([name, here]);
  }
  // An IP address can belong to another device by then, so what the owner sees is whose it is.
  const guest = { client: "10.0.20.9", minutes: 60 };
  fake.controls.lists = {};
  expect(await previewOf("authorize_guest", guest)).toStartWith("Now: phone (");
  fake.controls.lists = aMinuteLater();
  expect(await previewOf("authorize_guest", guest)).toBeUndefined();

  // That something is offline doesn't come and go, and it's worth knowing.
  expect(await previewOf("restart_device", SWITCH)).toStartWith(
    "Now: Rack Switch (78:8a:20:00:00:02), which is offline\n",
  );
});

test("a preview shows what is there now, and never a password", async () => {
  expect(await previewOf("block_client", { client: "phone" })).toBe(
    `Now: phone (aa:bb:cc:00:00:01)
Would change: blocked, so it can't get on the network until it's unblocked`,
  );
  expect(await previewOf("unblock_client", { client: "phone" })).toBe(
    `Now: phone (aa:bb:cc:00:00:01)
Would change: no longer blocked, so it can get on the network again`,
  );
  expect(
    await previewOf("authorize_guest", { client: "phone", minutes: 60 }),
  ).toBe(
    `Now: phone (aa:bb:cc:00:00:01)
Would change: on the guest network without a voucher or password, for 60 minutes`,
  );
  expect(
    await previewOf("update_port_forward", { forward: "Print", port: "6310" }),
  ).toBe(
    `Now: Print: TCP+UDP port 631 from the internet to 10.0.20.30:631, for anyone, on
Would become: Print: TCP+UDP port 6310 from the internet to 10.0.20.30:6310, for anyone, on`,
  );
  const password = "a-new-pass-42";
  const { message, preview } = await refusalOf(
    "change_wlan_password",
    { wlan: "Home", password },
    false,
  );
  expect(preview).toBe(
    `Now: Home is on
Would change: a new password of 13 characters. Everything on it loses its connection until it has the new one`,
  );
  expect(message + preview).not.toContain(password);
  expect(
    await previewOf("create_firewall_policy", {
      ...{ name: "Web in", action: "allow", ports: "443" },
      ...{ fromZone: "External", toZone: "Internal", to: "10.0.0.8" },
    }),
  ).toBe(
    `Would create: Web in: allow anything in External → 10.0.0.8 in Internal port 443, TCP+UDP, on
It comes after the site's other own policies, and the first one that fits decides.
This lets traffic from the internet in.`,
  );
  // Everything that changes a setting has one.
  const without = unifiCases
    .filter(({ change }) => change)
    .map(({ tool }) => unifi.tools.find(({ name }) => name === tool))
    .filter((tool) => !tool?.hasPreview)
    .map((tool) => tool?.name);
  expect(without).toEqual([
    "unifi_create_vouchers",
    "unifi_delete_voucher",
    "unifi_locate_device",
  ]);
});

test("a port forward to where none should lead can be turned off, and nothing else", async () => {
  const [, , rule] = listsOf("rest/portforward");
  const toGateway = { ...rule, fwd: "10.0.20.1" };
  fake.controls.lists = { "rest/portforward": [toGateway] };
  const print = { forward: "Print" };
  expect(
    await previewOf("update_port_forward", { ...print, state: "off" }),
  ).toEndWith("10.0.20.1:631, for anyone, off");
  expect(
    await messageOf("update_port_forward", {
      ...print,
      state: "off",
      port: "632",
    }),
  ).toContain("is UniFi's own equipment");
});

test("a Wi-Fi network whose password came back hidden isn't sent back", async () => {
  fake.controls.hidePasswords = true;
  const off = { wlan: "Home", state: "off" };
  expect(await messageOf("switch_wlan", off)).toContain(
    "without losing its password",
  );
  expect(
    await messageOf("change_wlan_password", {
      wlan: "Cafe",
      password: "12345678",
    }),
  ).toBe("Cafe has no password of its own to change.");
  expect(fake.changes).toEqual([]);
});

test("a name that Agent Tools looks up at home can't be changed there", async () => {
  const create = (name: string) => ({ name, leadsTo: "10.0.20.30" });
  for (const name of ["Tools.example.com.", "region1.v2.argotunnel.com"]) {
    expect(await messageOf("create_dns_name", create(name))).toStartWith(
      "Agent Tools itself needs ",
    );
  }
  // It answers for everything under example.com.
  expect(await messageOf("delete_dns_name", { id: "dns-own" })).toStartWith(
    "Agent Tools itself needs tools.example.com",
  );
  for (const leadsTo of ["10.0.20.300", "10.0.20", "a b", "nas/x"]) {
    const input = { name: "new.home.arpa", leadsTo };
    expect(await messageOf("create_dns_name", input)).toContain(
      "Must be an IP address, or a name",
    );
  }
  expect(await messageOf("create_dns_name", create("nas.home.arpa"))).toBe(
    "That name leads somewhere already: A nas.home.arpa → 10.0.20.4. Delete that one first.",
  );
  ownHosts = undefined;
  for (const [name, input] of [
    ["create_dns_name", create("printer.home.arpa")],
    ["delete_dns_name", { id: "dns-nas" }],
  ] as const) {
    expect(await messageOf(name, input)).toContain("couldn't work out");
  }
  expect(fake.changes).toEqual([]);
});

test.each<[name: string, input: object, message: string]>([
  [
    "set_fixed_ip",
    { client: "phone", ip: "10.0.20.30" },
    "10.0.20.30 already belongs to Printer.",
  ],
  [
    "set_fixed_ip",
    { client: "phone", ip: "10.0.20.10" },
    "10.0.20.10 already belongs to Tablet.",
  ],
  [
    "set_fixed_ip",
    { client: "phone", ip: "10.0.20.1" },
    "10.0.20.1 is the gateway's own address.",
  ],
  [
    "set_fixed_ip",
    { client: "phone", ip: "10.0.20.255" },
    "10.0.20.255 isn't an address that a device can have.",
  ],
  [
    "set_fixed_ip",
    { client: "phone", ip: "10.9.9.9" },
    "10.9.9.9 isn't in one of the networks: IoT 10.0.20.1/24, Default 10.0.0.1/24.",
  ],
  ["remove_fixed_ip", { client: "phone" }, "phone has no fixed address."],
  [
    "set_port_power",
    { ...SWITCH, port: 3, power: "off" },
    "It's already like that. Nothing was changed.",
  ],
  [
    "update_device",
    { device: "Rack Switch" },
    "UniFi has no update for Rack Switch.",
  ],
  [
    "create_port_forward",
    { name: "Admin", port: "443", to: "10.0.20.1" },
    "10.0.20.1 is UniFi's own equipment, which nobody should reach from the internet.",
  ],
  [
    "create_port_forward",
    { name: "Other", port: "600-700", to: "10.0.20.30" },
    "Another port forward takes that port already: Print: TCP+UDP port 631 from the internet to 10.0.20.30:631, for anyone, on.",
  ],
  [
    "create_firewall_policy",
    { ...POLICY, name: "Mix", from: "IoT, 10.0.20.40" },
    "One side takes names of networks or addresses, and not both. Make two policies.",
  ],
  [
    "create_firewall_policy",
    { ...POLICY, name: "No net", from: "Default" },
    'No network in the zone Devices "Default".',
  ],
  [
    "switch_firewall_policy",
    { policy: "Old rule", state: "off" },
    "UniFi made Old rule from an older rule and gives it no ID, so it can't be changed from here. Make it again in UniFi's policies first.",
  ],
  [
    "delete_firewall_policy",
    { policy: "fp-system" },
    "Allow Return Traffic is one that UniFi keeps itself, so it can't be changed from here.",
  ],
  // A part of a name isn't enough to change something.
  [
    "set_port_profile",
    { ...SWITCH, port: 4, profile: "Cam" },
    'No port profile "Cam".',
  ],
  ["delete_port_forward", { forward: "Pri" }, 'No port forward "Pri".'],
])("%s %j says why not", async (name, input, message) => {
  expect(await messageOf(name, input)).toBe(message);
  expect(fake.changes).toEqual([]);
});

test("a key that may only look still looks, and a change says so", async () => {
  fake.controls.isReadOnly = true;
  const changes = unifiCases.filter(({ change }) => change);
  ownAddresses = undefined;
  for (const { tool, input = {} } of changes) {
    const { code, message } = await refusalOf(
      tool.replace("unifi_", ""),
      input,
    );
    expect({ tool, code }).toEqual({ tool, code: "unauthorized" });
    expect(message).toContain("The other tools keep working.");
    expect(message).not.toContain(HIDE_ME);
  }
  expect(fake.changes).toEqual([]);
});
