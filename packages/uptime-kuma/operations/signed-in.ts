import { ToolError } from "@agent-tools/internal";
import { z } from "zod";
import {
  collectSignedIn,
  type EventCollector,
  parseKuma,
  type SignedInSettings,
} from "../client";
import { type Beat, beatSchema } from "./beats";
import type { Board } from "./board";
import { type Certificate, certificateSchema } from "./certificate";
import { optionalText, toPercent } from "./fields";
import { type Maintenance, maintenanceSchema } from "./maintenance";

const TESTED_VERSION = "1.23";
const GROUP = "all";

const monitorListSchema = z.record(
  z.string(),
  z.object({
    name: z.string().min(1),
    type: optionalText,
    url: optionalText,
  }),
);

const monitorId = z.union([z.number(), z.string()]).transform(String);

/** The events that matter, from server.js and model/monitor.js in Kuma 1.23. */
const eventSchemas = {
  info: z.tuple([z.object({ version: optionalText })]).rest(z.unknown()),
  monitorList: z.tuple([monitorListSchema]).rest(z.unknown()),
  maintenanceList: z
    .tuple([z.record(z.string(), maintenanceSchema)])
    .rest(z.unknown()),
  heartbeatList: z
    .tuple([monitorId, z.array(beatSchema), z.boolean().optional()])
    .rest(z.unknown()),
  uptime: z
    .tuple([
      monitorId,
      z.union([z.number(), z.string()]),
      z.number().nullable(),
    ])
    .rest(z.unknown()),
  certInfo: z.tuple([monitorId, z.string()]).rest(z.unknown()),
};

class Snapshot implements EventCollector {
  version: string | null = null;
  monitors: z.output<typeof monitorListSchema> | undefined;
  maintenances: Maintenance[] = [];
  readonly beats = new Map<string, Beat[]>();
  readonly uptime = new Map<string, number>();
  readonly certificates: Certificate[] = [];
  /** Thrown later, because an event handler has nobody to throw to. */
  failure: unknown;

  receive(event: string, args: unknown[]): void {
    try {
      this.read(event, args);
    } catch (error) {
      this.failure ??= error;
    }
  }

  /** Every monitor gets an uptime, whatever else it has. */
  isComplete(): boolean {
    if (this.failure) return true;
    const ids = this.monitors && Object.keys(this.monitors);
    return ids?.every((id) => this.uptime.has(id)) ?? false;
  }

  private read(event: string, args: unknown[]): void {
    switch (event) {
      case "info": {
        // The one sent before the sign-in leaves the version out.
        const [{ version }] = parseKuma(eventSchemas.info, args);
        this.version = version ?? this.version;
        return;
      }
      case "monitorList":
        [this.monitors] = parseKuma(eventSchemas.monitorList, args);
        return;
      case "maintenanceList": {
        const [byId] = parseKuma(eventSchemas.maintenanceList, args);
        this.maintenances = Object.values(byId);
        return;
      }
      case "heartbeatList": {
        const [id, beats, replaces] = parseKuma(
          eventSchemas.heartbeatList,
          args,
        );
        // A later batch holds older beats, unless it says it replaces them.
        const newer = replaces ? [] : (this.beats.get(id) ?? []);
        this.beats.set(id, [...beats, ...newer]);
        return;
      }
      case "uptime": {
        const [id, hours, ratio] = parseKuma(eventSchemas.uptime, args);
        if (hours === 24) this.uptime.set(id, toPercent(ratio ?? 0));
        return;
      }
      case "certInfo": {
        const [id, json] = parseKuma(eventSchemas.certInfo, args);
        const certificate = certificateSchema.safeParse(parseJson(json));
        // One unreadable certificate shouldn't hide every monitor.
        if (certificate.success) {
          this.certificates.push({ monitorId: id, ...certificate.data });
        }
      }
    }
  }
}

function parseJson(text: string): unknown {
  try {
    return JSON.parse(text);
  } catch {
    return undefined;
  }
}

/** Reads every monitor, live. Shaped like a status page with one group. */
export async function readSignedIn(settings: SignedInSettings): Promise<Board> {
  const snapshot = new Snapshot();
  await collectSignedIn(settings, snapshot);
  if (snapshot.failure) throw snapshot.failure;

  const { version, monitors } = snapshot;
  const isTested = version?.startsWith(`${TESTED_VERSION}.`) ?? true;
  if (!isTested && !settings.allowUntestedVersion) {
    throw new ToolError(
      "upstream",
      `This is Uptime Kuma ${version}, but this was written for ${TESTED_VERSION}. To use it anyway, allow untested versions in its settings.`,
    );
  }
  if (!monitors) {
    throw new ToolError("upstream", "Uptime Kuma sent no list of monitors.");
  }

  const certificateOf = new Map(
    snapshot.certificates.map((each) => [each.monitorId, each]),
  );
  return {
    slug: null,
    title: "All monitors (signed in)",
    description: null,
    published: true,
    showCertificateExpiry: true,
    groups: [
      {
        id: null,
        name: GROUP,
        monitors: Object.entries(monitors).map(([id, monitor]) => ({
          id,
          ...monitor,
          group: GROUP,
          certExpiryDays: certificateOf.get(id)?.daysRemaining ?? null,
          validCert: certificateOf.get(id)?.valid ?? null,
        })),
      },
    ],
    incident: null,
    maintenances: snapshot.maintenances,
    beats: snapshot.beats,
    uptime: snapshot.uptime,
    certificates: snapshot.certificates,
    isCached: false,
    isPartial: !snapshot.isComplete(),
  };
}
