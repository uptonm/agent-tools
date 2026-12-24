import { z } from "zod";
import { metaSchema } from "./commit";
import { readyStateSchema } from "./deployment-state";
import { timestampSchema } from "./timestamp";

const gitLinkSchema = z.object({
  type: z.string().optional(),
  org: z.string().optional(),
  repo: z.string().optional(),
  projectNamespace: z.string().optional(),
  projectName: z.string().optional(),
  owner: z.string().optional(),
  slug: z.string().optional(),
  productionBranch: z.string().optional(),
});

const targetSchema = z
  .object({
    id: z.string().optional(),
    readyState: readyStateSchema,
    url: z.string().nullish(),
    alias: z.array(z.string()).optional(),
    createdAt: timestampSchema,
    meta: metaSchema,
  })
  .nullish();

/**
 * Only what the tools return. Vercel also sends the project's environment
 * variables, values included, and Zod drops them here.
 */
export const projectSchema = z.object({
  id: z.string(),
  name: z.string(),
  framework: z.string().nullish(),
  link: gitLinkSchema.nullish(),
  updatedAt: timestampSchema,
  targets: z
    .object({ production: targetSchema, preview: targetSchema })
    .nullish(),
});
type Project = z.output<typeof projectSchema>;

/** GitHub, GitLab and Bitbucket each name the owner and repo differently. */
function repoOf(link: Project["link"]): string | null {
  const owner = link?.org ?? link?.projectNamespace ?? link?.owner;
  const name = link?.repo ?? link?.projectName ?? link?.slug;
  if (!owner || !name) return null;
  return `${link?.type ?? "git"}:${owner}/${name}`;
}

export function summarizeProject(project: Project) {
  return {
    id: project.id,
    name: project.name,
    framework: project.framework ?? null,
    repo: repoOf(project.link),
    updatedAt: project.updatedAt,
  };
}

export function summarizeTarget(target: z.output<typeof targetSchema>) {
  if (!target) return null;
  return {
    deploymentId: target.id ?? null,
    state: target.readyState,
    url: target.url ?? null,
    createdAt: target.createdAt,
  };
}
