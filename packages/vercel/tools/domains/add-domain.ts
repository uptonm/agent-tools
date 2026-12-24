import { z } from "zod";
import { planDomain } from "../../operations/changes/domains";
import { defineVercelChange } from "../../vercel-tool";
import { domain, projectRef, text } from "../inputs";

export const addDomainTool = defineVercelChange({
  name: "vercel_add_domain",
  description:
    "Add a domain to a Vercel project. If the answer says that it isn't verified, add the DNS record from the answer, then use vercel_verify_domain. vercel_get_domain says whether its DNS is right. Needs confirm: true.",
  effect: "write",
  alwaysAsks: true,
  input: z.strictObject({
    project: projectRef,
    domain: domain.describe("The domain, such as www.example.com."),
    redirectTo: domain
      .optional()
      .describe("Send visitors on to this domain of the same project."),
    branch: text()
      .max(250)
      .optional()
      .describe("Show this Git branch there instead of what's in production."),
  }),
  action: ({ project, domain }) =>
    `add the domain ${domain} to the project ${project}`,
  plan: ({ project, ...added }, context) => planDomain(context, project, added),
});
