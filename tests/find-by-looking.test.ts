import { afterAll, beforeAll, beforeEach, expect, test } from "bun:test";
import { cloudflare } from "@agent-tools/cloudflare";
import { attempt, type Tool, type ToolContext } from "@agent-tools/internal";
import { unifi } from "@agent-tools/unifi";
import { OPTIONAL_SCOPES, TOOL_SCOPES } from "../packages/cloudflare/scopes";
import { CLOUDFLARE_CASES } from "./cloudflare-cases";
import { rerouteCloudflare } from "./fake-cloudflare-api";
import { startFakeCloudflareApi } from "./fake-cloudflare-server";
import { OWN_MAC, startFakeUnifi, UNIFI_KEY } from "./fake-unifi";
import { callsOf } from "./tool-case";
import { unifiCases } from "./unifi-cases";

// An agent starts with no ID and no name. Whatever a tool wants to be told
// about a thing that's there has to come from a tool that looks.

const api = startFakeCloudflareApi();
const box = startFakeUnifi();
let undo: () => void;
beforeAll(() => {
  undo = rerouteCloudflare(api.url);
});
afterAll(async () => {
  undo();
  box.stop();
  await api.stop();
});

let context: ToolContext;
beforeEach(() => {
  api.reset();
  box.reset();
  const accessToken = api.createToken(
    Object.keys({ ...TOOL_SCOPES, ...OPTIONAL_SCOPES }),
  );
  context = {
    userId: "user_owner",
    // Each takes only what's its own.
    keys: {
      read: async (_user, service): Promise<Record<string, string>> =>
        service === "unifi"
          ? { address: box.address, apiKey: UNIFI_KEY }
          : { accessToken },
    },
    ownAddresses: [OWN_MAC],
    ownHosts: async () => ["tools.example.com", "box.lab.example.com"],
  };
});

type Input = Record<string, string | number | boolean>;
/** Where an input comes from: a tool that looks, the list in its answer, and the field there. */
type Source = [tool: string, list: string, field: string];

const tools: readonly Tool[] = [...cloudflare.tools, ...unifi.tools];
const toolNamed = (name: string) => {
  const tool = tools.find((each) => each.name === name);
  if (!tool) throw new Error(`No tool ${name}.`);
  return tool;
};

const DEVICE: Source = ["unifi_list_devices", "devices", "name"];
const CLIENT: Source = ["unifi_list_clients", "clients", "mac"];
const KNOWN: Source = ["unifi_list_known_clients", "clients", "mac"];
const FIREWALL = "unifi_list_firewall_policies";
const APPLICATIONS = "cloudflare_list_access_applications";
const POLICIES = "cloudflare_list_access_policies";
const TOKENS = "cloudflare_list_access_service_tokens";

/** By the name of the input, for every tool of the service that has no line below. */
const SOURCES: Record<string, Record<string, Source>> = {
  cloudflare: {
    zone: ["cloudflare_list_zones", "zones", "name"],
    record: ["cloudflare_list_dns_records", "records", "id"],
    redirect: ["cloudflare_list_redirects", "redirects", "id"],
    rule: ["cloudflare_list_firewall_rules", "rules", "id"],
    project: ["cloudflare_list_pages_projects", "projects", "name"],
    deployment: ["cloudflare_list_pages_deployments", "deployments", "id"],
    tunnel: ["cloudflare_list_tunnels", "tunnels", "name"],
    application: [APPLICATIONS, "applications", "id"],
    policy: [POLICIES, "policies", "id"],
    policies: [POLICIES, "policies", "id"],
    token: [TOKENS, "serviceTokens", "id"],
    serviceTokens: [TOKENS, "serviceTokens", "id"],
    forwardTo: ["cloudflare_list_email_addresses", "addresses", "email"],
  },
  unifi: {
    device: DEVICE,
    port: ["unifi_list_ports", "ports", "port"],
    client: CLIENT,
    policy: [FIREWALL, "policies", "id"],
    fromZone: [FIREWALL, "zones", "name"],
    toZone: [FIREWALL, "zones", "name"],
    forward: ["unifi_list_port_forwards", "portForwards", "name"],
    wlan: ["unifi_list_wlans", "wlans", "name"],
    profile: ["unifi_list_port_profiles", "portProfiles", "name"],
  },
};
/** Where the same word means something else. `null` is for what's new. */
const EXCEPT: Record<string, Record<string, Source | null>> = {
  cloudflare_change_tunnel_route: {
    address: ["cloudflare_get_tunnel", "routes", "hostname"],
  },
  cloudflare_remove_tunnel_route: {
    address: ["cloudflare_get_tunnel", "routes", "hostname"],
  },
  cloudflare_delete_email_address: {
    email: ["cloudflare_list_email_addresses", "addresses", "email"],
  },
  cloudflare_update_email_rule: {
    rule: ["cloudflare_list_email_rules", "rules", "id"],
  },
  cloudflare_delete_email_rule: {
    rule: ["cloudflare_list_email_rules", "rules", "id"],
  },
  unifi_create_port_forward: { port: null },
  unifi_update_port_forward: { port: null },
  unifi_delete_dns_name: { id: ["unifi_list_dns_names", "names", "id"] },
  unifi_get_voucher: { id: ["unifi_list_vouchers", "vouchers", "id"] },
  unifi_delete_voucher: { id: ["unifi_list_vouchers", "vouchers", "id"] },
  unifi_unblock_client: { client: KNOWN },
  unifi_get_client_dpi: { client: KNOWN },
  unifi_remove_fixed_ip: { client: KNOWN },
  unifi_get_client: { name: CLIENT },
  unifi_get_reservation: {
    name: ["unifi_list_reservations", "reservations", "name"],
  },
  unifi_get_settings: { name: ["unifi_list_settings", "settings", "key"] },
  unifi_get_device: { name: DEVICE },
};

/** UniFi's other ones to get one thing by its name each have a list. */
function listFor(tool: string): Source | undefined {
  const plural = `${tool.replace("_get_", "_list_").replace(/y$/, "ie")}s`;
  const list = tools.find(({ name }) => name === plural);
  const key = plural
    .replace("unifi_list_", "")
    .replace(/_(.)/g, (_, letter: string) => letter.toUpperCase());
  return tool.startsWith("unifi_get_") && list
    ? [list.name, key, "name"]
    : undefined;
}

function sourceOf(tool: string, input: string): Source | undefined {
  const except = EXCEPT[tool];
  if (except && input in except) return except[input] ?? undefined;
  const [service = ""] = tool.split("_");
  return (
    SOURCES[service]?.[input] ?? (input === "name" ? listFor(tool) : undefined)
  );
}

const requiredBy = ({ inputSchema }: Tool) =>
  (inputSchema.required ?? []).filter((name) => name !== "confirm");

/** Every way to fill the inputs that name something that's there, from nothing but what the tools say. */
async function waysToCall(tool: Tool, inputs: readonly string[]) {
  let ways: Input[] = [{}];
  for (const input of inputs) {
    const source = sourceOf(tool.name, input);
    if (!source) continue;
    const longer: Input[] = [];
    for (const way of ways) {
      for (const value of await look(source, way)) {
        longer.push({ ...way, [input]: value });
      }
    }
    ways = longer;
  }
  return ways;
}

/** What one list has, for a thing that's already picked, such as a zone. */
async function look([name, list, field]: Source, picked: Input) {
  const tool = toolNamed(name);
  expect({ name, effect: tool.effect }).toEqual({ name, effect: "read" });
  const taken = Object.keys(tool.inputSchema.properties ?? {});
  const input = Object.fromEntries(
    Object.entries(picked).filter(([key]) => taken.includes(key)),
  );
  expect(Object.keys(input)).toEqual(expect.arrayContaining(requiredBy(tool)));
  const answer = await attempt(() => tool.run(input, context), String);
  if (!answer.ok) {
    // An access point has no ports.
    if (answer.error.message.endsWith("is not a switch.")) return [];
    throw new Error(`${name}: ${answer.error.message}`);
  }
  const { [list]: items } = Object(answer.output);
  // Of a tunnel whose routes are in a file next to it.
  if (items === null) return [];
  expect({ name, isList: Array.isArray(items) }).toEqual({
    name,
    isList: true,
  });
  return (items as Record<string, Input[string] | null>[]).flatMap((item) => {
    const { [field]: value } = item;
    if (value === undefined) throw new Error(`${name} has no ${field}.`);
    // A tunnel's last route is for every other address, so it names none.
    return value ?? [];
  });
}

const CASES: Record<string, Input> = {
  ...callsOf([...CLOUDFLARE_CASES, ...unifiCases]),
  cloudflare_create_dns_record: {
    zone: "example.com",
    ...{ type: "TXT", name: "new.example.com", content: "hello" },
  },
  cloudflare_update_dns_record: {
    ...{ zone: "example.com", record: "", comment: "Ada's" },
  },
};
/** What a case has no use for, but the tool takes. It comes first, because the rest depends on it. */
const ALSO: Record<string, string[]> = {
  cloudflare_list_access_policies: ["application"],
  cloudflare_update_access_policy: ["application"],
  cloudflare_delete_access_policy: ["application"],
};
/** What only whoever asks can say. */
const NEW = new Set([
  ...["name", "address", "to", "from", "type", "content", "service"],
  ...["action", "decision", "setting", "value", "state", "email"],
  ...["leadsTo", "ip", "password", "power", "light", "port"],
]);

for (const tool of tools) {
  const required = requiredBy(tool);
  const { [tool.name]: call = {} } = CASES;
  const named = [
    ...new Set([...(ALSO[tool.name] ?? []), ...required, ...Object.keys(call)]),
  ].filter((input) => sourceOf(tool.name, input));
  const unknown = required.filter((input) => !named.includes(input));

  test(`${tool.name} asks for nothing that can't be found`, async () => {
    expect(unknown.filter((input) => !NEW.has(input))).toEqual([]);
    if (named.length === 0) return;
    const ways = await waysToCall(tool, named);
    expect(ways.length).toBeGreaterThan(0);
    const codes = new Set<string>();
    for (const way of ways) {
      const input = { ...call, ...way };
      const answer = await attempt(() => tool.run(input, context), String);
      const code = answer.ok ? "ok" : answer.error.code;
      if (code === "not_found" || code === "ambiguous") {
        throw new Error(`${JSON.stringify(input)}: ${JSON.stringify(answer)}`);
      }
      codes.add(code);
    }
    // One of them at least gets as far as the question.
    expect([...codes]).toContain(
      tool.effect === "read" ? "ok" : "confirmation_required",
    );
  });
}
