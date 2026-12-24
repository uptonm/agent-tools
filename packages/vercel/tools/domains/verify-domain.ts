import { z } from "zod";
import { planVerification } from "../../operations/changes/domains";
import { defineVercelChange } from "../../vercel-tool";
import { domain, projectRef } from "../inputs";

export const verifyDomainTool = defineVercelChange({
  name: "vercel_verify_domain",
  description:
    "Ask Vercel to check again whether a project may have a domain, once its DNS record is there. Needs confirm: true.",
  effect: "write",
  careful: "Changes a live address",
  input: z.strictObject({
    project: projectRef,
    domain: domain.describe("The domain, such as www.example.com."),
  }),
  action: ({ project, domain }) =>
    `check the domain ${domain} for the project ${project}`,
  plan: ({ project, domain }, context) =>
    planVerification(context, project, domain),
});
