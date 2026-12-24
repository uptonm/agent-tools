import { type Plan, ToolError, withWhatStays } from "@agent-tools/internal";
import { z } from "zod";
import { parseKuma } from "../client";
import type { KumaSession } from "./session";
import { type Incident, incidentSchema, readStatusPage } from "./status-page";
import { keepsIncidents } from "./version";

export const STYLES = [
  "info",
  "warning",
  "danger",
  "primary",
  "light",
  "dark",
] as const;

/** A page by the name in its address. Without one, the page on the Connectors page, or the only one there is. */
export function findPage({ pages, context }: KumaSession, slug?: string) {
  const saved = context.pageSettings();
  const wanted =
    slug ??
    (saved.mode === "status-page" ? saved.slug : undefined) ??
    (pages.length === 1 ? pages[0]?.slug : undefined);
  const page = pages.find((each) => each.slug === wanted);
  if (page) return page;
  const names = pages.map((each) => each.slug).join(", ") || "none";
  throw wanted === undefined
    ? new ToolError("invalid_input", `Say which status page: ${names}.`)
    : new ToolError(
        "not_found",
        `Uptime Kuma has no status page called "${wanted}". It has: ${names}.`,
      );
}

/** What the page shows now. Up to 2.0, only the public page itself says so, and that one is cached. */
async function incidentsOn(session: KumaSession, slug: string) {
  if (!keepsIncidents(session.version)) {
    const settings = session.context.pageSettings(slug);
    if (settings.mode !== "status-page") return [];
    return (await readStatusPage(settings)).incidents;
  }
  const { incidents } = parseKuma(
    z.object({
      incidents: z.array(
        z.object({ pin: z.boolean(), active: z.boolean() }).loose(),
      ),
    }),
    await session.ask("getIncidentHistory", slug, null),
  );
  const shown = incidents.filter(({ pin, active }) => pin && active);
  return parseKuma(z.array(incidentSchema), shown);
}

const quote = ({ title, content }: Incident) =>
  `"${title ?? "Without a title"}": ${content ?? "no text"}`;

export async function planIncident(
  session: KumaSession,
  input: {
    title: string;
    content: string;
    style: (typeof STYLES)[number];
    page?: string;
  },
): Promise<Plan> {
  const { title, content, style } = input;
  const { slug, title: pageTitle } = findPage(session, input.page);
  const now = await incidentsOn(session, slug);
  const stays = keepsIncidents(session.version);
  return {
    description: [
      `Everyone who can open the status page ${pageTitle ?? slug} (${slug}) would see this:`,
      title,
      content,
      ...now.map(
        (incident) =>
          `${stays ? "This one stays there too" : "It replaces this one"}: ${quote(incident)}`,
      ),
    ].join("\n"),
    async apply() {
      const { incident } = parseKuma(
        z.object({ incident: incidentSchema }),
        await session.ask("postIncident", slug, { title, content, style }),
      );
      return { page: slug, incident };
    },
  };
}

export async function planIncidentRemoval(
  session: KumaSession,
  input: { page?: string },
): Promise<Plan> {
  const { slug, title } = findPage(session, input.page);
  const now = await incidentsOn(session, slug);
  const isLive = keepsIncidents(session.version);
  if (isLive && now.length === 0) {
    throw new ToolError(
      "not_found",
      `The status page ${slug} shows no incident.`,
    );
  }
  return {
    description: [
      `Would take down what the status page ${title ?? slug} (${slug}) shows:`,
      ...(now.length > 0
        ? now.map(quote)
        : ["No incident, but it may be up to five minutes behind."]),
    ].join("\n"),
    async apply() {
      if (isLive) {
        for (const [index, { id }] of now.entries()) {
          await withWhatStays(
            index > 0 ? `${index} of ${now.length} are down already.` : "",
            () => session.ask("resolveIncident", slug, id),
          );
        }
      } else {
        await session.ask("unpinIncident", slug);
      }
      return { page: slug, removed: now };
    },
  };
}
