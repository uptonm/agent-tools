import { pathPart, ToolError } from "@agent-tools/internal";
import { z } from "zod";
import { getPublic, type StatusPageSettings } from "../client";
import { beatSchema } from "./beats";
import type { Board } from "./board";
import {
  optionalDate,
  optionalNumber,
  optionalText,
  optionalUrl,
  toPercent,
} from "./fields";
import { maintenanceSchema } from "./maintenance";

export const incidentSchema = z
  .object({
    id: optionalNumber,
    style: optionalText,
    title: optionalText,
    content: optionalText,
    createdDate: optionalDate,
    lastUpdatedDate: optionalDate,
  })
  .transform(({ createdDate, lastUpdatedDate, ...incident }) => ({
    ...incident,
    createdAt: createdDate,
    lastUpdatedAt: lastUpdatedDate,
  }));

export type Incident = z.output<typeof incidentSchema>;

const groupSchema = z.object({
  id: optionalNumber,
  name: z.string().min(1),
  monitorList: z.array(
    z.object({
      id: z.number(),
      name: z.string().min(1),
      type: optionalText,
      url: optionalUrl,
      // Kuma sends "" when it has no valid certificate.
      certExpiryDaysRemaining: optionalNumber,
      validCert: z.boolean().nullable().catch(null),
    }),
  ),
});

const pageSchema = z.object({
  config: z.object({
    slug: optionalText,
    title: z.string().min(1),
    description: optionalText,
    published: z.boolean().catch(false),
    showCertificateExpiry: z.boolean().catch(false),
  }),
  incident: incidentSchema.nullish(),
  /** Since 2.1, instead of the one above. */
  incidents: z.array(incidentSchema).nullish(),
  publicGroupList: z.array(groupSchema),
  maintenanceList: z.array(maintenanceSchema),
});

const heartbeatsSchema = z.object({
  heartbeatList: z.record(z.string(), z.array(beatSchema)),
  uptimeList: z.record(z.string(), z.number()),
});

/** Reads a public status page, which shows only the monitors published on it. */
export async function readStatusPage(
  settings: StatusPageSettings,
): Promise<Board> {
  const { slug } = settings;
  const missing = new ToolError(
    "not_found",
    `Uptime Kuma has no status page called "${slug}".`,
  );
  const name = pathPart(slug);
  // The page's own route never answers for a page that doesn't exist. This one does.
  if (!(await getPublic(settings, `${name}/manifest.json`, z.unknown()))) {
    throw missing;
  }
  const [page, heartbeats] = await Promise.all([
    getPublic(settings, name, pageSchema),
    getPublic(settings, `heartbeat/${name}`, heartbeatsSchema),
  ]);
  if (!page) throw missing;
  const { config, incident, publicGroupList, maintenanceList } = page;
  const incidents = page.incidents ?? (incident ? [incident] : []);
  return {
    ...config,
    slug: config.slug ?? slug,
    groups: publicGroupList.map((group) => ({
      id: group.id,
      name: group.name,
      monitors: group.monitorList.map((monitor) => ({
        id: String(monitor.id),
        name: monitor.name,
        group: group.name,
        type: monitor.type,
        url: monitor.url,
        certExpiryDays: monitor.certExpiryDaysRemaining,
        validCert: monitor.validCert,
        paused: null,
      })),
    })),
    incidents,
    maintenances: maintenanceList,
    beats: new Map(Object.entries(heartbeats?.heartbeatList ?? {})),
    uptime: new Map(
      Object.entries(heartbeats?.uptimeList ?? {}).map(([key, ratio]) => [
        key.replace(/_24$/, ""),
        toPercent(ratio),
      ]),
    ),
    certificates: null,
    isCached: true,
    isPartial: false,
  };
}
