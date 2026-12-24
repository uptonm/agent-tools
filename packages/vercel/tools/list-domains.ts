import { z } from "zod";
import { listTeamDomains } from "../operations/list-team-domains";
import { listProjectDomains } from "../operations/project-domains";
import { defineVercelTool } from "../vercel-tool";
import { limit, projectRef } from "./inputs";

export const listDomainsTool = defineVercelTool({
  name: "vercel_list_domains",
  description:
    "List the domains registered with the Vercel team, or those attached to one project, and whether each is verified.",
  effect: "read",
  input: z.strictObject({
    project: projectRef.optional(),
    limit: limit(50),
  }),
  run: ({ project, ...input }, { client }) =>
    project
      ? listProjectDomains(client, project, input.limit)
      : listTeamDomains(client, input.limit),
});
