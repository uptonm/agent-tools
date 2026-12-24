import { afterAll, beforeEach, expect, test } from "bun:test";
import type { ToolContext } from "@agent-tools/internal";
import { unifi } from "@agent-tools/unifi";
import { startFakeUnifi, UNIFI_KEY } from "./fake-unifi";
import { HIDE_ME } from "./hide-me";
import { unifiCases } from "./unifi-cases";

const fake = startFakeUnifi();
beforeEach(() => fake.reset());
afterAll(() => fake.stop());

/** Set by the tests about the machine at home. */
let known: Pick<ToolContext, "ownAddresses" | "ownHosts">;
beforeEach(() => {
  known = { ownHosts: async () => ["tools.example.com"] };
});

const context = (fields: Record<string, string> = {}): ToolContext => ({
  ...known,
  userId: "user_owner",
  keys: {
    read: async () => ({ address: fake.address, apiKey: UNIFI_KEY, ...fields }),
  },
});

function call(name: string, input: object = {}, fields = {}) {
  const tool = unifi.tools.find((each) => each.name === `unifi_${name}`);
  if (!tool) throw new Error(`No tool ${name}.`);
  return tool.run(input, context(fields));
}

const refusalOf = (running: Promise<unknown>) =>
  running.then(
    () => "nothing",
    ({ code, message }) => `${code}: ${message}`,
  );

test("the cases cover every tool, and every change has its effect", () => {
  expect(unifiCases.map(({ tool }) => tool).sort()).toEqual(
    unifi.tools.map(({ name }) => name).sort(),
  );
  for (const { tool, change } of unifiCases) {
    const effect = unifi.tools.find(({ name }) => name === tool)?.effect;
    const expected = tool === "unifi_create_vouchers" ? "write" : "destructive";
    expect([tool, effect]).toEqual([tool, change ? expected : "read"]);
  }
});

test.each(unifiCases)("$tool", async ({ tool, input, output, change }) => {
  const name = tool.replace("unifi_", "");
  if (change) {
    expect(await refusalOf(call(name, input))).toStartWith(
      "confirmation_required",
    );
    expect(fake.changes).toEqual([]);
  }
  const result = await call(name, {
    ...input,
    ...(change && { confirm: true }),
  });
  expect(result).toMatchObject(output);
  expect(fake.changes).toEqual(
    change ? [{ method: "POST", body: null, ...change }] : [],
  );
});

test("no tool returns a secret, even in full", async () => {
  for (const { inputSchema, effect, name } of unifi.tools) {
    if (effect !== "read") continue;
    const { input } = unifiCases.find(({ tool }) => tool === name) ?? {};
    const full = "full" in (inputSchema.properties ?? {}) && { full: true };
    const result = await call(name.replace("unifi_", ""), {
      ...input,
      ...full,
    });
    expect(JSON.stringify(result)).not.toContain(HIDE_ME);
  }
  // The ones that have secrets under names of their own.
  for (const name of ["WAN", "Away"]) {
    const network = JSON.stringify(await call("get_network", { name }));
    expect(network).toContain("[hidden]");
    expect(network).not.toContain(HIDE_ME);
  }
});

test("a name that fits several things is refused, and so is one that fits none", async () => {
  expect(await refusalOf(call("get_port_forward", { name: "game" }))).toBe(
    'ambiguous: More than one port forward "game": Game server p1, Game voice p2.',
  );
  expect(
    await refusalOf(call("block_client", { client: "tablet", confirm: true })),
  ).toBe(
    'ambiguous: More than one connected client "tablet": Tablet aa:bb:cc:00:00:03, Tablet aa:bb:cc:00:00:04.',
  );
  expect(await refusalOf(call("get_reservation", { name: "Visitor" }))).toBe(
    'not_found: No reservation "Visitor".',
  );
  // A part of a name isn't enough to change something.
  expect(
    await refusalOf(call("restart_device", { device: "Hall", confirm: true })),
  ).toBe('not_found: No device "Hall".');
  expect(fake.changes).toEqual([]);
});

test("a port is power-cycled through the official API when the key can't use the other", async () => {
  const input = { device: "Rack Switch", port: 4, confirm: true };
  fake.controls.refuseCommands = true;
  await call("power_cycle_port", input);
  expect(fake.changes).toMatchObject([
    {
      path: "/proxy/network/integration/v1/sites/9a1b/devices/dev-switch/interfaces/ports/4/actions",
      body: { action: "POWER_CYCLE" },
    },
  ]);
  fake.reset();

  fake.controls.refuseQuietly = true;
  expect(await refusalOf(call("power_cycle_port", input))).toBe(
    "upstream: UniFi refused (api.err.InvalidPort).",
  );
  expect(await refusalOf(call("power_cycle_port", { ...input, port: 9 }))).toBe(
    "invalid_input: Rack Switch has no port 9, only 4.",
  );
  expect(await refusalOf(call("power_cycle_port", { ...input, port: 3 }))).toBe(
    "invalid_input: Port 3 of Rack Switch gives no power.",
  );
  expect(
    await refusalOf(call("power_cycle_port", { ...input, device: "Hall AP" })),
  ).toBe("invalid_input: Hall AP is not a switch.");
  expect(fake.changes).toEqual([]);
});

test.each([".", ".."])("%s as an ID reaches nothing", async (id) => {
  const input = { id, confirm: true };
  expect(await refusalOf(call("delete_voucher", input))).toBe(
    `invalid_input: "${id}" is not a valid ID.`,
  );
  expect(fake.changes).toEqual([]);
});

test("a wrong key, site or voucher is explained", async () => {
  expect(await refusalOf(call("list_devices", {}, { apiKey: "wrong" }))).toBe(
    "unauthorized: UniFi rejected the API key.",
  );
  expect(await refusalOf(call("get_site", {}, { site: "cabin" }))).toBe(
    'not_found: The controller has no site "cabin". Change it on the Connectors page.',
  );
  expect(await refusalOf(call("list_vouchers", {}, { site: "cabin" }))).toBe(
    'not_found: UniFi\'s official API has no site "cabin". Change it on the Connectors page.',
  );
  expect(await refusalOf(call("get_voucher", { id: "nope" }))).toStartWith(
    "not_found:",
  );
  expect(await unifi.status(context())).toEqual({
    site: "My home",
    connectedDevices: "121",
    networkVersion: "10.4.57",
  });
});
