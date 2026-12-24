import { describeChanges, type Plan, ToolError } from "@agent-tools/internal";
import { z } from "zod";
import { parseKuma } from "../client";
import { pickOne } from "./pick-one";
import type { KumaSession, WatchedMonitor } from "./session";

/** Kinds that this can make. Their address goes in `url` or in `hostname`. */
export const MONITOR_TYPES = ["http", "keyword", "ping", "port"] as const;
type MonitorType = (typeof MONITOR_TYPES)[number];

const hasUrl = (type: string) =>
  ["http", "keyword", "json-query"].includes(type);
const hasHost = (type: string) => ["ping", "port"].includes(type);

const find = ({ monitors }: KumaSession, ref: string) =>
  pickOne("monitor", monitors, ref);

const showAddress = ({ url, hostname, port, type }: Addressed) =>
  hasUrl(type)
    ? (url ?? "no address")
    : `${hostname ?? "no address"}${type === "port" ? `:${port}` : ""}`;
type Addressed = Pick<WatchedMonitor, "type" | "url" | "hostname" | "port">;

const describe = (monitor: WatchedMonitor) => {
  const { name, type, active } = monitor;
  const address =
    hasUrl(type) || hasHost(type) ? `, ${showAddress(monitor)}` : "";
  return `${name} (${type}${address})${active ? "" : ", which is paused"}`;
};

/** Refuses an address that the kind of monitor can't have. */
function addressFields(type: string, address: string) {
  if (hasUrl(type)) {
    const url = URL.parse(address);
    if (url && ["http:", "https:"].includes(url.protocol)) {
      if (!url.username && !url.password) return { url: address };
    }
    throw new ToolError(
      "invalid_input",
      "The address must be a link that starts with http:// or https://, without a password in it.",
    );
  }
  if (!hasHost(type)) {
    throw new ToolError(
      "invalid_input",
      `A ${type} monitor's address can only be changed in Uptime Kuma itself.`,
    );
  }
  if (/^[A-Za-z0-9.:_-]+$/.test(address)) return { hostname: address };
  throw new ToolError(
    "invalid_input",
    "The address must be a host name or an IP address, without http:// or a port.",
  );
}

/** The same as Kuma's own page starts with. */
const DEFAULTS = {
  parent: null,
  method: "GET",
  resendInterval: 0,
  ignoreTls: false,
  upsideDown: false,
  packetSize: 56,
  expiryNotification: false,
  maxredirects: 10,
  accepted_statuscodes: ["200-299"],
  dns_resolve_type: "A",
  dns_resolve_server: "1.1.1.1",
  proxyId: null,
  authMethod: null,
  oauth_auth_method: "client_secret_basic",
  httpBodyEncoding: "json",
  kafkaProducerBrokers: [],
  kafkaProducerSaslOptions: { mechanism: "None" },
  kafkaProducerSsl: false,
  kafkaProducerAllowAutoTopicCreation: false,
  gamedigGivenPortOnly: true,
};
/** Version 1.23 refuses a monitor that has these. */
const DEFAULTS_SINCE_2 = { conditions: [], rabbitmqNodes: [] };

/** Kuma gives up on a check after this part of the time until the next. */
const timeoutFor = (interval: number) => Math.floor(interval * 8) / 10;

const savedSchema = z.object({ monitorID: z.number() });

export interface NewMonitor {
  readonly name: string;
  readonly type: MonitorType;
  readonly address: string;
  readonly port?: number;
  readonly keyword?: string;
  readonly interval: number;
  readonly retries: number;
}

export async function planNewMonitor(
  session: KumaSession,
  input: NewMonitor,
): Promise<Plan> {
  const { name, type, port, keyword, interval, retries } = input;
  if ((type === "port") !== (port !== undefined)) {
    throw new ToolError(
      "invalid_input",
      "Send a port for a port monitor, and for no other.",
    );
  }
  if ((type === "keyword") !== (keyword !== undefined)) {
    throw new ToolError(
      "invalid_input",
      "Send a keyword for a keyword monitor, and for no other.",
    );
  }
  const taken = session.monitors.find(
    (monitor) => monitor.name.toLowerCase() === name.toLowerCase(),
  );
  if (taken) {
    throw new ToolError(
      "invalid_input",
      `Another monitor is called ${taken.name} (${taken.id}) already.`,
    );
  }
  const address = addressFields(type, input.address);
  const told = session.notifications.filter(
    ({ isDefault, active }) => isDefault && active,
  );
  const names = told.map((each) => each.name ?? `number ${each.id}`);
  const looksFor = keyword === undefined ? "" : ` for the text "${keyword}"`;
  const where = `${input.address}${port ? `:${port}` : ""}`;
  return {
    description: [
      `Would check ${where}${looksFor} every ${interval} seconds, with ${retries} retries before it counts as down.`,
      names.length > 0
        ? `When it goes down, it tells the notifications that are on by default: ${names.join(", ")}.`
        : "No notification is on by default, so it tells nobody when it goes down.",
    ].join("\n"),
    async apply() {
      const answer = await session.ask("add", {
        ...DEFAULTS,
        ...(!session.version.startsWith("1.") && DEFAULTS_SINCE_2),
        type,
        name,
        ...address,
        ...(port !== undefined && { port }),
        ...(keyword !== undefined && { keyword }),
        interval,
        retryInterval: interval,
        maxretries: retries,
        timeout: timeoutFor(interval),
        notificationIDList: Object.fromEntries(
          told.map(({ id }) => [id, true]),
        ),
      });
      const { monitorID } = parseKuma(savedSchema, answer);
      return { monitor: { id: String(monitorID), name, type }, tells: names };
    },
  };
}

export interface MonitorChanges {
  readonly monitor: string;
  readonly name?: string;
  readonly address?: string;
  readonly interval?: number;
  readonly retries?: number;
}

export async function planMonitorChange(
  session: KumaSession,
  { monitor: ref, name, address, interval, retries }: MonitorChanges,
): Promise<Plan> {
  const monitor = find(session, ref);
  const { id, type } = monitor;
  if (type === "manual") {
    throw new ToolError(
      "invalid_input",
      `${monitor.name} is a manual monitor. Changing it here would lose the state that somebody set, so change it in Uptime Kuma itself.`,
    );
  }
  const newAddress =
    address === undefined ? undefined : addressFields(type, address);
  const lines = describeChanges([
    { name: "Name", before: monitor.name, after: name },
    {
      name: "Address",
      before: showAddress(monitor),
      after: newAddress && showAddress({ ...monitor, ...newAddress }),
    },
    { name: "Seconds between", before: monitor.interval, after: interval },
    { name: "Retries", before: monitor.retries, after: retries },
  ]);
  return {
    description: [
      `${describe(monitor)}:`,
      ...(lines.length > 0 ? lines : ["Nothing would change."]),
    ].join("\n"),
    async apply() {
      // An edit replaces every field, so everything goes back as it came.
      // It has the monitor's passwords in it: never return or log it.
      const { monitor: whole } = parseKuma(
        z.object({
          monitor: z.looseObject({ timeout: z.number().nullish() }),
        }),
        await session.ask("getMonitor", Number(id)),
      );
      const isTooLong =
        interval !== undefined && (whole.timeout ?? 0) > interval;
      await session.ask("editMonitor", {
        ...whole,
        ...(name !== undefined && { name }),
        ...newAddress,
        ...(interval !== undefined && { interval }),
        ...(isTooLong && { timeout: timeoutFor(interval) }),
        ...(retries !== undefined && { maxretries: retries }),
      });
      return {
        monitor: {
          id,
          name: name ?? monitor.name,
          type,
          interval: interval ?? monitor.interval,
          retries: retries ?? monitor.retries,
        },
      };
    },
  };
}

export async function planPause(
  session: KumaSession,
  { monitor: ref }: { monitor: string },
): Promise<Plan> {
  const monitor = find(session, ref);
  const { id, name, active } = monitor;
  return {
    description: active
      ? `${describe(monitor)} would no longer be checked, and nobody hears about it when it goes down.`
      : `${name} is paused already.`,
    async apply() {
      if (active) await session.ask("pauseMonitor", Number(id));
      return { monitor: { id, name, paused: true } };
    },
  };
}

export async function planResume(
  session: KumaSession,
  { monitor: ref }: { monitor: string },
): Promise<Plan> {
  const monitor = find(session, ref);
  const { id, name, active } = monitor;
  return {
    description: active
      ? `${name} isn't paused.`
      : `${describe(monitor)}, would be checked again.`,
    async apply() {
      if (!active) await session.ask("resumeMonitor", Number(id));
      return { monitor: { id, name, paused: false } };
    },
  };
}

export async function planMonitorDeletion(
  session: KumaSession,
  { monitor: ref }: { monitor: string },
): Promise<Plan> {
  const monitor = find(session, ref);
  const { id, name, type } = monitor;
  const rest =
    type === "group" ? " The monitors in this group stay, without it." : "";
  return {
    description: `${describe(monitor)} would be deleted, with everything Uptime Kuma recorded about it. That can't be undone.${rest}`,
    async apply() {
      await session.ask("deleteMonitor", Number(id));
      return { deleted: { id, name } };
    },
  };
}
