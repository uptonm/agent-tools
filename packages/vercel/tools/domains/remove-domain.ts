import { z } from "zod";
import { planDomainRemoval } from "../../operations/changes/domains";
import { defineVercelChange } from "../../vercel-tool";
import { domain, projectRef } from "../inputs";

export const removeDomainTool = defineVercelChange({
  name: "vercel_remove_domain",
  description:
    "Take a domain away from a Vercel project. Its DNS records stay. Without confirm: true, it shows what the domain does now.",
  effect: "destructive",
  careful: "Takes an address offline",
  input: z.strictObject({
    project: projectRef,
    domain: domain.describe("The domain, such as www.example.com."),
  }),
  action: ({ project, domain }) =>
    `take the domain ${domain} away from the project ${project}`,
  plan: ({ project, domain }, context) =>
    planDomainRemoval(context, project, domain),
});
