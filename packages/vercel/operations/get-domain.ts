import { pathPart } from "@agent-tools/internal";
import { z } from "zod";
import type { VercelClient } from "../client";
import { eachProject } from "./list-projects";
import { MAX_PAGE_SIZE } from "./pages";
import { getProjectDomain } from "./project-domains";

/** Vercel's docs leave out the optional ones, so they may stop coming. */
const configSchema = z.object({
  configuredBy: z.string().nullish().default(null),
  misconfigured: z.boolean(),
  acceptedChallenges: z.array(z.string()).default([]),
  serviceType: z.string().nullish(),
  nameservers: z.array(z.string()).optional(),
  aValues: z.array(z.string()).optional(),
  cnames: z.array(z.string()).optional(),
});

/**
 * Vercel can't look up a domain's project. Each project does list what points
 * at its production deployment, so a domain on a preview branch isn't found.
 */
async function findOwner(client: VercelClient, name: string) {
  for await (const project of eachProject(client, String(MAX_PAGE_SIZE))) {
    const aliases = project.targets?.production?.alias ?? [];
    if (aliases.some((alias) => alias.toLowerCase() === name)) {
      return { projectId: project.id, projectName: project.name };
    }
  }
  return null;
}

export async function getDomain(client: VercelClient, name: string) {
  const path = `/v6/domains/${pathPart(name)}/config`;
  const config = await client.get(path, {}, configSchema);
  const project = await findOwner(client, name);
  const attachment =
    project && (await getProjectDomain(client, project.projectId, name));
  return { name, config, project, attachment };
}
