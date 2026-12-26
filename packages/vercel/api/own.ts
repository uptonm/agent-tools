import { pathPart, type ToolContext, ToolError } from "@agent-tools/internal";
import type { ApiRequest } from "@agent-tools/internal/api";
import { z } from "zod";
import { vercelAccess, vercelUrl } from "./access";

const project = z.object({ id: z.string().min(1), name: z.string().min(1) });
const projectDomains = z.object({
  projectDomains: z.array(
    z.object({ name: z.string(), projectId: z.string().min(1) }),
  ),
});
const teamProjects = z.object({
  projects: z.array(project),
  pagination: z
    .object({ next: z.union([z.string(), z.number()]).nullish() })
    .optional(),
});
const domainsOfProject = z.object({
  domains: z.array(z.object({ name: z.string() })),
});
type OwnProject = z.infer<typeof project>;

const named = (value: string, own: OwnProject) => {
  const lower = value.toLowerCase();
  return lower === own.id.toLowerCase() || lower === own.name.toLowerCase();
};

function mentions(text: string, own: OwnProject, hosts: readonly string[]) {
  const lower = text.toLowerCase();
  if (hosts.some((host) => lower.includes(host))) return true;
  // An operation on a parent DNS zone can change one of our hosts as well.
  return lower.split("/").some((part) => {
    if (named(part, own)) return true;
    return (
      /^[a-z0-9-]+(?:\.[a-z0-9-]+)+\.?$/.test(part) &&
      hosts.some((host) => host.endsWith(`.${part.replace(/\.$/, "")}`))
    );
  });
}

function bodyMentions(
  body: string | undefined,
  own: OwnProject,
  hosts: readonly string[],
): boolean {
  if (!body) return false;
  let parsed: unknown;
  try {
    parsed = JSON.parse(body);
  } catch {
    return mentions(body, own, hosts);
  }
  const pending = [parsed];
  while (pending.length) {
    const value = pending.pop();
    if (typeof value === "string" || typeof value === "number") {
      if (mentions(String(value), own, hosts)) return true;
    } else if (Array.isArray(value)) {
      pending.push(...value);
    } else if (value && typeof value === "object") {
      for (const [name, child] of Object.entries(value))
        pending.push(name, child);
    }
  }
  return false;
}

async function readJson<Schema extends z.ZodType>(
  path: string,
  query: URLSearchParams,
  access: Awaited<ReturnType<typeof vercelAccess>>,
  schema: Schema,
) {
  const response = await fetch(vercelUrl(path, query, access.team), {
    headers: { authorization: `Bearer ${access.token}` },
    redirect: "manual",
    signal: AbortSignal.timeout(15_000),
  });
  if (!response.ok) return undefined;
  return schema.safeParse(await response.json()).data;
}

async function ownProjects(
  context: ToolContext,
  hosts: readonly string[],
): Promise<OwnProject[]> {
  const access = await vercelAccess(context);
  const found = new Map<string, OwnProject>();
  for (const host of hosts) {
    const apex = host.split(".").slice(-2).join(".");
    for (const domain of new Set([host, apex])) {
      const listed = await readJson(
        `/v1/domains/${pathPart(domain)}/project-domains`,
        new URLSearchParams({ limit: "100" }),
        access,
        projectDomains,
      );
      for (const attached of listed?.projectDomains ?? []) {
        if (attached.name.toLowerCase() !== host) continue;
        const attachedProject = await readJson(
          `/v9/projects/${pathPart(attached.projectId)}`,
          new URLSearchParams(),
          access,
          project,
        );
        if (attachedProject?.id === attached.projectId)
          found.set(attachedProject.id, attachedProject);
      }
    }
  }
  if (found.size > 0) return [...found.values()];

  let from: string | undefined;
  for (let page = 0; page < 20; page++) {
    const query = new URLSearchParams({ limit: "100" });
    if (from) query.set("from", from);
    const listed = await readJson("/v10/projects", query, access, teamProjects);
    for (const listedProject of listed?.projects ?? []) {
      const domains = await readJson(
        `/v9/projects/${pathPart(listedProject.id)}/domains`,
        new URLSearchParams({ limit: "100" }),
        access,
        domainsOfProject,
      );
      if (
        domains?.domains?.some((domain) =>
          hosts.includes(domain.name.toLowerCase()),
        )
      )
        found.set(listedProject.id, listedProject);
    }
    const next = listed?.pagination?.next;
    if (next === undefined || next === null) break;
    from = String(next);
  }
  return [...found.values()];
}

/** Refuses the project Agent Tools runs in, by its ID and by its name. */
export async function own(
  request: ApiRequest,
  context: ToolContext,
): Promise<boolean> {
  const hosts =
    (await context.ownHosts?.())?.map((host) => host.toLowerCase()) ?? [];
  const [productionHost] = hosts;
  const projects = productionHost
    ? await ownProjects(context, [productionHost])
    : [];
  if (projects.length === 0) {
    throw new ToolError(
      "not_allowed",
      "Vercel could not identify the project that Agent Tools itself runs in.",
    );
  }
  const parts = [request.path, ...[...request.query].flat()];
  return projects.some(
    (project) =>
      parts.some((part) => bodyMentions(part, project, hosts)) ||
      bodyMentions(request.body, project, hosts),
  );
}
