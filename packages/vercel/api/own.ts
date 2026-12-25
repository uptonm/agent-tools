import { pathPart, type ToolContext } from "@agent-tools/internal";
import type { ApiRequest } from "@agent-tools/internal/api";
import { vercelAccess, vercelUrl } from "./access";

interface OwnProject {
  readonly id: string;
  readonly name: string;
}

const named = (value: string, own: OwnProject) => {
  const lower = value.toLowerCase();
  return lower === own.id.toLowerCase() || lower === own.name.toLowerCase();
};

function mentions(text: string, own: OwnProject, hosts: readonly string[]) {
  const lower = text.toLowerCase();
  if (named(text, own)) return true;
  if (text.split("/").some((part) => named(part, own))) return true;
  return hosts.some((host) => lower.includes(host));
}

function bodyMentions(
  body: string | undefined,
  own: OwnProject,
  hosts: readonly string[],
): boolean {
  if (!body) return false;
  try {
    const walk = (value: unknown): boolean => {
      if (typeof value === "string" || typeof value === "number")
        return mentions(String(value), own, hosts);
      if (Array.isArray(value)) return value.some(walk);
      if (value && typeof value === "object")
        return Object.values(value).some(walk);
      return false;
    };
    return walk(JSON.parse(body));
  } catch {
    return mentions(body, own, hosts);
  }
}

async function readJson(
  path: string,
  query: URLSearchParams,
  access: Awaited<ReturnType<typeof vercelAccess>>,
) {
  const response = await fetch(vercelUrl(path, query, access.team), {
    headers: { authorization: `Bearer ${access.token}` },
    redirect: "manual",
    signal: AbortSignal.timeout(15_000),
  });
  if (!response.ok) return undefined;
  return response.json() as Promise<unknown>;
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
      const listed = (await readJson(
        `/v1/domains/${pathPart(domain)}/project-domains`,
        new URLSearchParams({ limit: "100" }),
        access,
      )) as
        | { projectDomains?: { name: string; projectId: string }[] }
        | undefined;
      for (const attached of listed?.projectDomains ?? []) {
        if (attached.name.toLowerCase() !== host) continue;
        const project = (await readJson(
          `/v9/projects/${pathPart(attached.projectId)}`,
          new URLSearchParams(),
          access,
        )) as { id?: string; name?: string } | undefined;
        if (project?.id && project.name)
          found.set(project.id, { id: project.id, name: project.name });
      }
    }
  }
  if (found.size > 0) return [...found.values()];

  let from: string | undefined;
  for (let page = 0; page < 20; page++) {
    const query = new URLSearchParams({ limit: "100" });
    if (from) query.set("from", from);
    const listed = (await readJson("/v10/projects", query, access)) as
      | {
          projects?: { id: string; name: string }[];
          pagination?: { next?: string | number | null };
        }
      | undefined;
    for (const project of listed?.projects ?? []) {
      const domains = (await readJson(
        `/v9/projects/${pathPart(project.id)}/domains`,
        new URLSearchParams({ limit: "100" }),
        access,
      )) as { domains?: { name: string }[] } | undefined;
      if (
        domains?.domains?.some((domain) =>
          hosts.includes(domain.name.toLowerCase()),
        )
      )
        found.set(project.id, { id: project.id, name: project.name });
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
  if (!context.ownHosts) return false;
  const hosts = (await context.ownHosts()).map((host) => host.toLowerCase());
  if (hosts.length === 0) return true;
  const projects = await ownProjects(context, hosts);
  if (projects.length === 0)
    return hosts.some(
      (host) =>
        request.path.toLowerCase().includes(host) ||
        request.query.toString().toLowerCase().includes(host) ||
        (request.body ?? "").toLowerCase().includes(host),
    );
  const parts = [
    request.path,
    request.query.toString(),
    ...request.query.values(),
    request.body ?? "",
  ];
  return projects.some(
    (project) =>
      parts.some((part) => mentions(part, project, hosts)) ||
      bodyMentions(request.body, project, hosts),
  );
}
