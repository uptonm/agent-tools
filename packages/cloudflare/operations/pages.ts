import { pathPart, ToolError } from "@agent-tools/internal";
import { z } from "zod";
import { takeItems } from "../client";
import type { CloudflareContext } from "../connect";
import { pickOne } from "./pick-one";
import { lines, type Plan, refuse } from "./plan";

/**
 * Sites on Cloudflare Pages. Cloudflare sends a project's variables along with
 * everything here, so every field that goes out is named.
 */

const deploymentSchema = z.object({
  id: z.string(),
  url: z.string().nullish(),
  /** `production`, or `preview` for a try-out at an address of its own. */
  environment: z.string().nullish(),
  created_on: z.string().nullish(),
  latest_stage: z
    .object({ name: z.string().nullish(), status: z.string().nullish() })
    .nullish(),
  deployment_trigger: z
    .object({
      metadata: z
        .object({
          branch: z.string().nullish(),
          commit_hash: z.string().nullish(),
          commit_message: z.string().nullish(),
        })
        .nullish(),
    })
    .nullish(),
});
type Deployment = z.output<typeof deploymentSchema>;

const projectSchema = z.object({
  id: z.string(),
  name: z.string(),
  domains: z.array(z.string()).nullish(),
  production_branch: z.string().nullish(),
  source: z
    .object({
      type: z.string().nullish(),
      config: z
        .object({
          owner: z.string().nullish(),
          repo_name: z.string().nullish(),
        })
        .nullish(),
    })
    .nullish(),
  /** What visitors see now. */
  canonical_deployment: deploymentSchema.nullish(),
});
type Project = z.output<typeof projectSchema>;

const PRODUCTION = "production";

const showDeployment = (each: Deployment) => ({
  id: each.id,
  environment: each.environment ?? null,
  status: each.latest_stage?.status ?? null,
  stage: each.latest_stage?.name ?? null,
  branch: each.deployment_trigger?.metadata?.branch ?? null,
  commit: each.deployment_trigger?.metadata?.commit_hash ?? null,
  message: each.deployment_trigger?.metadata?.commit_message ?? null,
  url: each.url ?? null,
  createdAt: each.created_on ?? null,
});

const showProject = (each: Project) => ({
  name: each.name,
  addresses: each.domains ?? [],
  productionBranch: each.production_branch ?? null,
  repository: each.source?.config?.repo_name
    ? `${each.source.config.owner ?? ""}/${each.source.config.repo_name}`
    : null,
  live: each.canonical_deployment
    ? showDeployment(each.canonical_deployment)
    : null,
});

const describe = (deployment: Deployment | null | undefined) => {
  if (!deployment) return "nothing yet";
  const { id, branch, commit, message, createdAt } = showDeployment(deployment);
  return [
    `${id}, from ${createdAt?.slice(0, 10) ?? "an unknown day"}`,
    branch && `branch ${branch}`,
    commit && `commit ${commit.slice(0, 7)}`,
    message && `"${message.split("\n")[0]}"`,
  ]
    .filter(Boolean)
    .join(", ");
};

async function projectsPath({ account }: CloudflareContext) {
  return `/accounts/${pathPart((await account()).id)}/pages/projects`;
}

/** Ten at a time is as many as Cloudflare gives. */
const eachProject = ({ client }: CloudflareContext, path: string) =>
  client.needing("page.read").each(path, {}, projectSchema, 10);

export async function listProjects(context: CloudflareContext, limit: number) {
  const { items, hasMore } = await takeItems(
    eachProject(context, await projectsPath(context)),
    limit,
  );
  return { projects: items.map(showProject), hasMore };
}

async function findProject(context: CloudflareContext, ref: string) {
  const path = await projectsPath(context);
  const projects = await Array.fromAsync(eachProject(context, path));
  const project = pickOne("Pages project", ref, projects);
  return {
    project,
    path: `${path}/${pathPart(project.name)}/deployments`,
  };
}

export async function listDeployments(
  context: CloudflareContext,
  ref: string,
  limit: number,
) {
  const { project, path } = await findProject(context, ref);
  const { items, hasMore } = await takeItems(
    context.client.needing("page.read").each(path, {}, deploymentSchema, 25),
    limit,
  );
  const live = project.canonical_deployment?.id;
  const deployments = items.map((each) => ({
    ...showDeployment(each),
    isLive: each.id === live,
  }));
  return { project: project.name, deployments, hasMore };
}

const logSchema = z.object({
  data: z.array(z.object({ line: z.string(), ts: z.string().nullish() })),
});

/** The end of the log, because that's where a build says what went wrong. */
export async function getBuildLog(
  context: CloudflareContext,
  { project: ref, deployment }: { project: string; deployment: string },
  limit: number,
) {
  const { project, path } = await findProject(context, ref);
  const { data } = await context.client
    .needing("page.read")
    .get(`${path}/${pathPart(deployment)}/history/logs`, logSchema);
  return {
    project: project.name,
    deployment,
    lines: data.slice(-limit).map(({ line }) => line),
    hasMore: data.length > limit,
  };
}

export async function planDeployment(
  context: CloudflareContext,
  ref: string,
  branch: string | undefined,
): Promise<Plan> {
  const { project, path } = await findProject(context, ref);
  if (!project.source) {
    throw refuse(
      `${project.name} isn't connected to a repository, so Cloudflare has nothing to build it from.`,
    );
  }
  const chosen = branch ?? project.production_branch;
  if (!chosen) throw refuse(`Say which branch of ${project.name} to build.`);
  const isLive = chosen === project.production_branch;
  return {
    description: lines(
      `Would build the newest commit of ${chosen}, for ${project.name}.`,
      isLive
        ? `When that works, it takes the place of what visitors of ${(project.domains ?? []).join(", ")} see now: ${describe(project.canonical_deployment)}`
        : "It gets an address of its own that anybody can open who knows it. What's live stays as it is.",
    ),
    async apply() {
      // Cloudflare only takes this one as a form.
      const form = new FormData();
      form.set("branch", chosen);
      const deployment = await context.client
        .needing("page.write")
        .change("POST", path, form, deploymentSchema);
      return { project: project.name, deployment: showDeployment(deployment) };
    },
  };
}

export async function planRollback(
  context: CloudflareContext,
  ref: string,
  id: string,
): Promise<Plan> {
  const { client } = context;
  const { project, path } = await findProject(context, ref);
  const live = project.canonical_deployment;
  if (live?.id === id) throw refuse("That deployment is live already.");
  const target = `${path}/${pathPart(id)}`;
  const deployment = await client
    .needing("page.read")
    .get(target, deploymentSchema);
  if (deployment.id !== id) {
    throw new ToolError("upstream", "Cloudflare sent another deployment.");
  }
  if (
    deployment.environment !== PRODUCTION ||
    deployment.latest_stage?.status !== "success"
  ) {
    throw refuse(
      "Only a deployment that was live before can be live again: one for production whose build worked.",
    );
  }
  return {
    description: lines(
      `Now live at ${(project.domains ?? []).join(", ")}: ${describe(live)}`,
      `Then: ${describe(deployment)}`,
    ),
    async apply() {
      const after = await client
        .needing("page.write")
        .change("POST", `${target}/rollback`, {}, deploymentSchema);
      return {
        project: project.name,
        before: live ? showDeployment(live) : null,
        after: showDeployment(after),
      };
    },
  };
}
