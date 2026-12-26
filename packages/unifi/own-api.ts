import { sendApiAtHome, ToolError } from "@agent-tools/internal";
import { isNetwork } from "./client";
import { isSameMac } from "./operations/find-one";

interface Ask {
  readonly method: string;
  readonly path: string;
  readonly query: string;
  readonly body?: string;
}

const isOwn = (ownAddresses: readonly string[], value: string | undefined) =>
  !!value && ownAddresses.some((own) => own === value || isSameMac(own, value));

async function readJson(
  saved: Record<string, string>,
  path: string,
): Promise<unknown> {
  const apiKey = saved.apiKey;
  if (!apiKey) {
    throw new ToolError(
      "missing_key",
      "No unifi API key yet. Add it on the Connectors page.",
    );
  }
  const answer = await sendApiAtHome(
    {
      label: "UniFi",
      address: saved.address ?? "",
      acceptSelfSigned: saved.acceptSelfSigned,
    },
    isNetwork,
    { method: "GET", path, query: "offset=0&limit=200", effect: "read" },
    `/proxy/network/integration${path}`,
    { "x-api-key": apiKey },
  );
  const text = Buffer.from(answer.body, "base64").toString();
  try {
    return JSON.parse(text);
  } catch {
    return undefined;
  }
}

const rowsOf = (body: unknown): Record<string, unknown>[] => {
  if (Array.isArray(body)) return body as Record<string, unknown>[];
  const data = (body as { data?: unknown })?.data;
  return Array.isArray(data) ? (data as Record<string, unknown>[]) : [];
};

const text = (row: Record<string, unknown> | undefined, key: string) =>
  typeof row?.[key] === "string" ? (row[key] as string) : undefined;

/**
 * Refuses a write that could cut off the machine at home: its client, its
 * network, its port, its device, or a firewall rule about it.
 */
export async function cutsOffHome(
  request: Ask,
  saved: Record<string, string>,
  ownAddresses: readonly string[],
): Promise<boolean> {
  if (request.method === "GET" || request.method === "HEAD") return false;
  const site = /^\/v1\/sites\/([^/]+)\//.exec(request.path)?.[1];
  if (!site) {
    return /\/(devices|networks|wifi|firewall|acl-rules)\b/.test(request.path);
  }
  if (ownAddresses.length === 0) return true;

  const prefix = `/v1/sites/${site}`;
  const clients = rowsOf(await readJson(saved, `${prefix}/clients`));
  const ownClients = clients.filter(
    (client) =>
      isOwn(ownAddresses, text(client, "macAddress")) ||
      isOwn(ownAddresses, text(client, "ipAddress")),
  );

  const clientId = /\/clients\/([^/]+)/.exec(request.path)?.[1];
  if (clientId) {
    const client =
      clients.find((each) => each.id === clientId) ??
      ((await readJson(saved, `${prefix}/clients/${clientId}`)) as Record<
        string,
        unknown
      >);
    if (
      isOwn(ownAddresses, text(client, "macAddress")) ||
      isOwn(ownAddresses, text(client, "ipAddress"))
    )
      return true;
    if (ownClients.length === 0) return true;
  }

  const networkId = /\/networks\/([^/]+)/.exec(request.path)?.[1];
  if (networkId && request.method !== "POST") {
    if (ownClients.length === 0) return true;
    const network = (await readJson(
      saved,
      `${prefix}/networks/${networkId}`,
    )) as Record<string, unknown>;
    const name = text(network, "name");
    if (
      ownClients.some(
        (client) =>
          text(client, "networkId") === networkId ||
          (name && text(client, "network") === name),
      )
    )
      return true;
  }

  const wifiId = /\/wifi\/broadcasts\/([^/]+)/.exec(request.path)?.[1];
  if (wifiId) {
    if (ownClients.length === 0) return true;
    const wifi = (await readJson(
      saved,
      `${prefix}/wifi/broadcasts/${wifiId}`,
    )) as Record<string, unknown>;
    const name = text(wifi, "name");
    if (name && ownClients.some((client) => text(client, "ssid") === name))
      return true;
  }

  const deviceId = /\/devices\/([^/]+)/.exec(request.path)?.[1];
  if (deviceId) {
    const devices = rowsOf(await readJson(saved, `${prefix}/devices`));
    const device = devices.find((each) => each.id === deviceId);
    if (
      isOwn(ownAddresses, text(device, "macAddress")) ||
      isOwn(ownAddresses, text(device, "ipAddress"))
    )
      return true;
    if (
      ownClients.some((client) => text(client, "uplinkDeviceId") === deviceId)
    )
      return true;
    if (ownClients.length === 0) return true;
    const port = /\/ports\/([^/]+)/.exec(request.path)?.[1];
    if (port && ownClients.length === 0) return true;
  }

  if (/\/firewall\/policies/.test(request.path) && request.method !== "GET") {
    if (ownClients.length === 0) return true;
    const body = request.body ? safeJson(request.body) : undefined;
    const policyId = /\/firewall\/policies\/([^/]+)/.exec(request.path)?.[1];
    const policy =
      body ??
      (policyId
        ? ((await readJson(
            saved,
            `${prefix}/firewall/policies/${policyId}`,
          )) as Record<string, unknown>)
        : undefined);
    if (policy && policyTouchesOwn(policy, ownClients, ownAddresses))
      return true;
  }

  return false;
}

function safeJson(text: string): Record<string, unknown> | undefined {
  try {
    const value = JSON.parse(text);
    return value && typeof value === "object"
      ? (value as Record<string, unknown>)
      : undefined;
  } catch {
    return undefined;
  }
}

function policyTouchesOwn(
  policy: Record<string, unknown>,
  ownClients: Record<string, unknown>[],
  ownAddresses: readonly string[],
): boolean {
  const blob = JSON.stringify(policy).toLowerCase();
  if (ownAddresses.some((own) => blob.includes(own.toLowerCase()))) return true;
  return ownClients.some((client) => {
    const mac = text(client, "macAddress")?.toLowerCase();
    const ip = text(client, "ipAddress");
    return (mac && blob.includes(mac)) || (ip && blob.includes(ip));
  });
}
