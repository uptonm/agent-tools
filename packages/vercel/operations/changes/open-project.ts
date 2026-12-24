import { pathPart, ToolError } from "@agent-tools/internal";
import { z } from "zod";
import type { VercelContext } from "../../connect";
import { MAX_PAGE_SIZE } from "../pages";
import { projectSchema } from "../project";
import { eachProjectDomain, type ProjectDomain } from "../project-domains";
import { describeDeployment, listed } from "./describe";

export const refuse = (message: string) =>
  new ToolError("invalid_input", message);

const setting = z.string().nullish().default(null);

/** As in `projectSchema`, everything else that Vercel sends is dropped here. */
export const openedSchema = projectSchema.extend({
  framework: setting,
  buildCommand: setting,
  installCommand: setting,
  outputDirectory: setting,
  rootDirectory: setting,
  nodeVersion: setting,
  paused: z.boolean().optional(),
  /** False when a build for production doesn't go live by itself. */
  autoAssignCustomDomains: z.boolean().optional(),
});

/** Where visitors get what's in production. */
const isLive = ({ verified, redirect, gitBranch }: ProjectDomain) =>
  verified && !redirect && !gitBranch;

/**
 * The project that something is about to change in. Refuses the one that Agent
 * Tools itself runs in: a wrong build, variable or domain there would take
 * away the page where the owner says no.
 */
export async function openProject(
  { client, ownHosts }: VercelContext,
  idOrName: string,
) {
  const project = await client.get(
    `/v9/projects/${pathPart(idOrName)}`,
    {},
    openedSchema,
  );
  const domains = await Array.fromAsync(
    eachProjectDomain(client, project.id, String(MAX_PAGE_SIZE)),
  );
  const production = project.targets?.production;
  const hosts = [
    ...domains.map(({ name }) => name),
    ...(production?.alias ?? []),
  ];
  const own = await ownHosts();
  if (hosts.some((host) => own.includes(host.toLowerCase()))) {
    throw refuse(
      "Agent Tools itself runs in this project, so it changes nothing there. If you mean to, do it on Vercel.",
    );
  }
  return {
    project,
    domains,
    label: `the project ${project.name}`,
    /** For after "at". */
    addresses:
      listed(domains.filter(isLive).map(({ name }) => name)) ||
      "its vercel.app address",
    live: production?.id
      ? `Live now: ${describeDeployment({ ...production, id: production.id })}.`
      : "Nothing is live now.",
  };
}

export const projectPath = (version: string, id: string, rest = "") =>
  `/${version}/projects/${pathPart(id)}${rest}`;
