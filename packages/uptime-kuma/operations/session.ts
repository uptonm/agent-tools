import { ToolError } from "@agent-tools/internal";
import { z } from "zod";
import {
  type Ask,
  type EventCollector,
  parseKuma,
  runSignedIn,
} from "../client";
import type { KumaContext } from "../connect";
import { needsSignIn } from "./checks";
import { optionalNumber, optionalText, optionalUrl } from "./fields";
import { maintenanceSchema } from "./maintenance";
import { refuseUnsupported } from "./version";

/**
 * What Kuma sends after a sign-in, as far as a change needs it. The rest is
 * dropped here: monitors and notifications come with their passwords.
 */
const monitorSchema = z
  .object({
    id: z.number(),
    name: z.string().min(1),
    type: z.string().min(1),
    active: z.coerce.boolean(),
    url: optionalUrl,
    hostname: optionalText,
    port: optionalNumber,
    interval: z.number(),
    maxretries: z.number(),
  })
  .transform(({ id, maxretries, ...monitor }) => ({
    id: String(id),
    retries: maxretries,
    ...monitor,
  }));
export type WatchedMonitor = z.output<typeof monitorSchema>;

const listOf = <Item extends z.ZodType>(item: Item) =>
  z.record(z.string(), item).transform((byId) => Object.values(byId));

const schemas = {
  info: z.object({ version: z.string().min(1) }),
  monitorList: listOf(monitorSchema),
  maintenanceList: listOf(maintenanceSchema),
  notificationList: z.array(
    z.object({
      id: z.number(),
      name: optionalText,
      isDefault: z.coerce.boolean(),
      active: z.coerce.boolean(),
    }),
  ),
  statusPageList: listOf(
    z.object({
      id: z.number(),
      slug: z.string().min(1),
      title: optionalText,
      published: z.coerce.boolean(),
    }),
  ),
};
type EventName = keyof typeof schemas;
const EVENTS = Object.keys(schemas) as EventName[];

/** Keeps the newest of each event. */
class Latest implements EventCollector {
  readonly values = new Map<string, unknown>();

  receive(event: string, [value]: unknown[]): void {
    // The info that's sent before the sign-in leaves the version out.
    if (event === "info" && !schemas.info.safeParse(value).success) return;
    this.values.set(event, value);
  }

  isComplete(): boolean {
    return EVENTS.every((event) => this.values.has(event));
  }

  get<Name extends EventName>(event: Name): z.output<(typeof schemas)[Name]> {
    if (!this.values.has(event)) {
      throw new ToolError(
        "upstream",
        `Uptime Kuma was too slow to send its ${event}. Nothing was changed. Try again.`,
      );
    }
    return parseKuma(schemas[event], this.values.get(event)) as z.output<
      (typeof schemas)[Name]
    >;
  }
}

export interface KumaSession {
  readonly version: string;
  readonly monitors: readonly WatchedMonitor[];
  readonly maintenances: z.output<typeof schemas.maintenanceList>;
  readonly notifications: z.output<typeof schemas.notificationList>;
  readonly pages: z.output<typeof schemas.statusPageList>;
  /** Asks for something by the name of Kuma's event, and gives the whole answer. */
  readonly ask: Ask;
  readonly context: KumaContext;
}

/** Signs in, and keeps the socket open for as long as `run` takes. */
export function withSession<Result>(
  context: KumaContext,
  run: (session: KumaSession) => Promise<Result>,
): Promise<Result> {
  const { settings } = context;
  if (settings.mode !== "signed-in") throw needsSignIn();
  const latest = new Latest();
  return runSignedIn(settings, latest, async (ask) => {
    const { version } = latest.get("info");
    // Also when an untested version may be read: a wrong change is worse than a wrong answer.
    refuseUnsupported(version);
    return run({
      version,
      monitors: latest.get("monitorList"),
      maintenances: latest.get("maintenanceList"),
      notifications: latest.get("notificationList"),
      pages: latest.get("statusPageList"),
      ask,
      context,
    });
  });
}
